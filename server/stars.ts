// Stars-платежи (итерация 4, задача 4.3): реальные счета Telegram Bot API (валюта XTR),
// идемпотентность по charge_id, выдача товаров известного состава, возвраты и история.
import { CARD_BY_ID } from "./content";
import { cardData, ApiError } from "./game-worker";
import { creditSparks, addEcho } from "./economy";
import { grantCard } from "./shop";
import { STARS_PRODUCTS, getStarsProduct, starsTitleFor, starsDescriptionFor, type StarsProduct } from "../content/shop";
import { PASS_DURATION_DAYS, PASS_DAILY_SPARKS, PASS_DAILY_ECHO } from "../content/balance";
import { dayKey } from "./content";
import type { D1Store } from "./d1-store";

const DAY_MS = 86_400_000;
export const STARS_PAYLOAD_PREFIX = "noyume-pay:";

interface TgResp {
  ok: boolean;
  description?: string;
  result?: unknown;
}

async function tgApi(botToken: string, method: string, payload: unknown): Promise<TgResp> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    return (await res.json().catch(() => ({ ok: false, description: "bad json" }))) as TgResp;
  } catch (e) {
    return { ok: false, description: (e as Error).message };
  }
}

interface InvoiceRow {
  id: string;
  player_id: string;
  product_id: string;
  card_id: string | null;
  stars: number;
  status: string;
  created_at: number;
}

interface PaymentRow {
  charge_id: string;
  invoice_id: string;
  player_id: string;
  product_id: string;
  card_id: string | null;
  title: string;
  stars: number;
  status: string;
  at: number;
  refunded_at: number | null;
}

// Проверяет товар, карточку (для портрета) и что товар ещё не куплен навсегда.
async function preparePurchase(
  store: D1Store,
  playerId: string,
  productId: string,
  cardId: string,
): Promise<{ product: StarsProduct; card: ReturnType<typeof CARD_BY_ID.get>; title: string; description: string }> {
  const product = getStarsProduct(productId);
  if (!product) throw new ApiError(404, "Товар не найден");
  let card: ReturnType<typeof CARD_BY_ID.get> = undefined;
  if (product.kind === "portrait") {
    if (!cardId) throw new ApiError(400, "Выбери карточку для портрета");
    card = CARD_BY_ID.get(cardId);
    if (!card) throw new ApiError(404, "Карточка не найдена");
    if (card.rarity !== product.rarity) throw new ApiError(400, "Эта карточка другой редкости");
    const owned = await store.get("SELECT 1 AS x FROM player_portraits WHERE player_id = ?1 AND card_id = ?2", playerId, cardId);
    if (owned) throw new ApiError(409, "Этот портрет уже куплен");
  } else if (product.kind === "cosmetic") {
    const owned = await store.get("SELECT 1 AS x FROM player_cosmetics WHERE player_id = ?1 AND item_id = ?2", playerId, product.id);
    if (owned) throw new ApiError(409, "Этот предмет уже куплен");
  }
  const title = starsTitleFor(product, card).slice(0, 32);
  const description = starsDescriptionFor(product, card).slice(0, 255);
  return { product, card, title, description };
}

// Счёт Stars для Telegram Mini App: createInvoiceLink → ссылка для openInvoice.
export async function createStarsInvoice(
  store: D1Store,
  playerId: string,
  productId: string,
  cardId: string,
  botToken: string,
) {
  const { product, card, title, description } = await preparePurchase(store, playerId, productId, cardId);
  if (!botToken) throw new ApiError(400, "Оплата Stars доступна только в Telegram");
  const id = crypto.randomUUID();
  const payload = `${STARS_PAYLOAD_PREFIX}${id}`;
  const resp = await tgApi(botToken, "createInvoiceLink", {
    title,
    description,
    payload,
    currency: "XTR",
    prices: [{ label: title, amount: product.price }],
  });
  if (!resp.ok || typeof resp.result !== "string") {
    throw new ApiError(502, `Telegram не выдал счёт: ${resp.description ?? "ошибка"}`);
  }
  await store.run(
    "INSERT INTO stars_invoices (id, player_id, product_id, card_id, stars, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6)",
    id,
    playerId,
    product.id,
    card?.id ?? null,
    product.price,
    Date.now(),
  );
  return {
    dev: false,
    invoiceId: id,
    url: resp.result,
    productId: product.id,
    title,
    stars: product.price,
    cardId: card?.id ?? null,
  };
}

// Локальный режим (без токена бота): счёт создаётся в базе, оплата — dev-pay.
export async function createDevInvoice(store: D1Store, playerId: string, productId: string, cardId: string) {
  const { product, card, title } = await preparePurchase(store, playerId, productId, cardId);
  const id = crypto.randomUUID();
  await store.run(
    "INSERT INTO stars_invoices (id, player_id, product_id, card_id, stars, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6)",
    id,
    playerId,
    product.id,
    card?.id ?? null,
    product.price,
    Date.now(),
  );
  return { dev: true, invoiceId: id, productId: product.id, title, stars: product.price, cardId: card?.id ?? null };
}

interface PayInput {
  payload: string;
  chargeId: string;
  stars: number;
  currency: string;
}

// Зачисление оплаты: одна запись на charge_id (PK), повторный вебхук ничего не делает.
export async function applyPayment(store: D1Store, pay: PayInput): Promise<{ ok: boolean; duplicate?: boolean; reason?: string }> {
  if (!pay.payload?.startsWith(STARS_PAYLOAD_PREFIX) || !pay.chargeId) return { ok: false, reason: "bad_payload" };
  const invoiceId = pay.payload.slice(STARS_PAYLOAD_PREFIX.length);
  const invoice = await store.get<InvoiceRow>("SELECT * FROM stars_invoices WHERE id = ?1", invoiceId);
  if (!invoice) return { ok: false, reason: "unknown_invoice" };
  if (invoice.status === "paid") return { ok: true, duplicate: true };
  if (pay.currency !== "XTR" || pay.stars !== invoice.stars) return { ok: false, reason: "amount_mismatch" };

  const product = getStarsProduct(invoice.product_id);
  if (!product) return { ok: false, reason: "unknown_product" };
  const card = invoice.card_id ? CARD_BY_ID.get(invoice.card_id) : null;
  const title = starsTitleFor(product, card).slice(0, 64);

  const changed = await store.runChanges(
    `INSERT OR IGNORE INTO stars_payments (charge_id, invoice_id, player_id, product_id, card_id, title, stars, status, at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'paid', ?8)`,
    pay.chargeId,
    invoice.id,
    invoice.player_id,
    product.id,
    invoice.card_id,
    title,
    invoice.stars,
    Date.now(),
  );
  if (!changed) return { ok: true, duplicate: true };

  await store.run("UPDATE stars_invoices SET status = 'paid' WHERE id = ?1", invoice.id);
  await deliverProduct(store, invoice.player_id, product, invoice.card_id);
  return { ok: true, duplicate: false };
}

async function deliverProduct(store: D1Store, playerId: string, product: StarsProduct, cardId: string | null): Promise<void> {
  const now = Date.now();
  if (product.kind === "pass") {
    const row = await store.get<{ until: number }>("SELECT until FROM player_passes WHERE player_id = ?1", playerId);
    const base = row && row.until > now ? row.until : now;
    const until = base + PASS_DURATION_DAYS * DAY_MS;
    await store.run(
      `INSERT INTO player_passes (player_id, until, bought_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(player_id) DO UPDATE SET until = ?2, bought_at = ?3`,
      playerId,
      until,
      now,
    );
  } else if (product.kind === "cosmetic") {
    await store.run(
      "INSERT OR IGNORE INTO player_cosmetics (player_id, item_id, at) VALUES (?1, ?2, ?3)",
      playerId,
      product.id,
      now,
    );
  } else if (product.kind === "portrait" && cardId) {
    await store.run(
      "INSERT OR IGNORE INTO player_portraits (player_id, card_id, at) VALUES (?1, ?2, ?3)",
      playerId,
      cardId,
      now,
    );
    await grantCard(store, playerId, cardId, "stars");
  }
}

// Обработчик successful_payment из вебхука Telegram.
export async function handleSuccessfulPayment(
  store: D1Store,
  sp: { currency: string; total_amount: number; invoice_payload: string; telegram_payment_charge_id: string },
) {
  return applyPayment(store, {
    payload: sp.invoice_payload,
    chargeId: sp.telegram_payment_charge_id,
    stars: sp.total_amount,
    currency: sp.currency,
  });
}

// Локальная тестовая оплата (только dev-режим): тот же путь, что и вебхук.
export async function devPay(store: D1Store, playerId: string, invoiceId: string) {
  const invoice = await store.get<InvoiceRow>("SELECT * FROM stars_invoices WHERE id = ?1", invoiceId);
  if (!invoice || invoice.player_id !== playerId) throw new ApiError(404, "Счёт не найден");
  if (invoice.status === "paid") return { ok: true, duplicate: true };
  return applyPayment(store, {
    payload: `${STARS_PAYLOAD_PREFIX}${invoice.id}`,
    chargeId: `dev-${invoice.id}`,
    stars: invoice.stars,
    currency: "XTR",
  });
}

// Возврат: Bot API refundStarPayment + отзыв товара + статус refunded. Повтор — no-op.
export async function refundPayment(store: D1Store, chargeId: string, botToken: string) {
  const pay = await store.get<PaymentRow>("SELECT * FROM stars_payments WHERE charge_id = ?1", chargeId);
  if (!pay) throw new ApiError(404, "Платёж не найден");
  if (pay.status === "refunded") return { ok: true, already: true };
  // Игрок хранится как `tg:<id>`; Telegram refundStarPayment ждёт числовой id.
  const rawId = pay.player_id.startsWith("tg:") ? pay.player_id.slice(3) : pay.player_id;
  const userId = Number(rawId);
  if (botToken && Number.isFinite(userId) && !chargeId.startsWith("dev-")) {
    const resp = await tgApi(botToken, "refundStarPayment", {
      user_id: userId,
      telegram_payment_charge_id: chargeId,
    });
    if (!resp.ok) throw new ApiError(502, `Telegram не принял возврат: ${resp.description ?? "ошибка"}`);
  }
  await markRefunded(store, pay);
  return { ok: true, already: false };
}

// Пометить платёж возвращённым и отозвать товар. Общая часть для refundPayment и вебхука.
async function markRefunded(store: D1Store, pay: PaymentRow): Promise<void> {
  const now = Date.now();
  await store.run("UPDATE stars_payments SET status = 'refunded', refunded_at = ?1 WHERE charge_id = ?2", now, pay.charge_id);
  const product = getStarsProduct(pay.product_id);
  if (product?.kind === "pass") {
    await store.run("UPDATE player_passes SET until = MIN(until, ?1) WHERE player_id = ?2", now, pay.player_id);
  } else if (product?.kind === "cosmetic") {
    await store.run("DELETE FROM player_cosmetics WHERE player_id = ?1 AND item_id = ?2", pay.player_id, product.id);
  } else if (product?.kind === "portrait" && pay.card_id) {
    await store.run("DELETE FROM player_portraits WHERE player_id = ?1 AND card_id = ?2", pay.player_id, pay.card_id);
    const inst = await store.get<{ id: string }>(
      "SELECT id FROM instances WHERE player_id = ?1 AND card_id = ?2 AND source = 'stars' ORDER BY acquired_at DESC LIMIT 1",
      pay.player_id,
      pay.card_id,
    );
    if (inst) await store.run("DELETE FROM instances WHERE id = ?1", inst.id);
  }
}

// Вебхук refunded_payment: возврат уже сделал Telegram (или разработчик), отзываем товар один раз.
export async function handleRefundedPayment(
  store: D1Store,
  rp: { telegram_payment_charge_id: string },
): Promise<{ ok: boolean; already?: boolean; reason?: string }> {
  const pay = await store.get<PaymentRow>("SELECT * FROM stars_payments WHERE charge_id = ?1", rp.telegram_payment_charge_id);
  if (!pay) return { ok: false, reason: "unknown_payment" };
  if (pay.status === "refunded") return { ok: true, already: true };
  await markRefunded(store, pay);
  return { ok: true, already: false };
}

// Ежедневная награда пропуска: +40 искр и +1 эхо, один раз в день.
export async function claimPassDaily(store: D1Store, playerId: string, day = dayKey()) {
  const row = await store.get<{ until: number }>("SELECT until FROM player_passes WHERE player_id = ?1", playerId);
  if (!row || row.until <= Date.now()) throw new ApiError(400, "Лунный пропуск не активен");
  const changed = await store.runChanges(
    "INSERT OR IGNORE INTO pass_days (player_id, day) VALUES (?1, ?2)",
    playerId,
    day,
  );
  if (!changed) throw new ApiError(409, "Сегодняшняя награда пропуска уже получена");
  const totalSparks = await creditSparks(store, playerId, PASS_DAILY_SPARKS, "pass", day);
  const echo = await addEcho(store, playerId, PASS_DAILY_ECHO);
  return { day, gained: PASS_DAILY_SPARKS, sparks: totalSparks, echo, echoGained: PASS_DAILY_ECHO };
}

// Список покупок Stars и возвратов (новые сверху).
export async function starsPaymentsView(store: D1Store, playerId: string, limit = 50) {
  const rows = await store.all<PaymentRow>(
    "SELECT * FROM stars_payments WHERE player_id = ?1 ORDER BY at DESC LIMIT ?2",
    playerId,
    Math.max(1, Math.min(200, limit)),
  );
  return rows.map((r) => ({
    chargeId: r.charge_id,
    productId: r.product_id,
    cardId: r.card_id,
    title: r.title,
    stars: r.stars,
    status: r.status,
    at: r.at,
    refundedAt: r.refunded_at,
  }));
}

// Вид магазина Stars: товары, статус пропуска, что уже куплено, история покупок.
export async function starsView(store: D1Store, playerId: string) {
  const pass = await store.get<{ until: number }>("SELECT until FROM player_passes WHERE player_id = ?1", playerId);
  const now = Date.now();
  const active = !!pass && pass.until > now;
  const daysLeft = active ? Math.ceil((pass!.until - now) / DAY_MS) : 0;
  const claimedToday = await store.get("SELECT 1 AS x FROM pass_days WHERE player_id = ?1 AND day = ?2", playerId, dayKey());
  const cosmetics = await store.all<{ item_id: string }>("SELECT item_id FROM player_cosmetics WHERE player_id = ?1", playerId);
  const portraits = await store.all<{ card_id: string }>("SELECT card_id FROM player_portraits WHERE player_id = ?1", playerId);
  const ownedCosmetics = new Set(cosmetics.map((c) => c.item_id));
  const ownedPortraits = new Set(portraits.map((p) => p.card_id));

  const products = STARS_PRODUCTS.map((p) => {
    if (p.kind === "cosmetic") {
      return { ...p, owned: ownedCosmetics.has(p.id) };
    }
    if (p.kind === "portrait") {
      const cards = [...CARD_BY_ID.values()]
        .filter((c) => c.rarity === p.rarity)
        .map((c) => ({ ...cardData(c, true), bought: ownedPortraits.has(c.id) }));
      return { ...p, owned: false, cards };
    }
    return { ...p, owned: false };
  });

  return {
    pass: { active, until: active ? pass!.until : 0, daysLeft, claimedToday: !!claimedToday, dailySparks: PASS_DAILY_SPARKS, dailyEcho: PASS_DAILY_ECHO },
    products,
    payments: await starsPaymentsView(store, playerId),
  };
}
