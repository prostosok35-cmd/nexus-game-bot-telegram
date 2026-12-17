// Тесты Stars-платежей (итерация 4, задача 4.3): инвойсы, идемпотентность вебхука,
// выдача товаров, пропуск, возвраты и история.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer } from "./game-worker";
import { ledgerView } from "./economy";
import {
  createStarsInvoice,
  createDevInvoice,
  handleSuccessfulPayment,
  devPay,
  refundPayment,
  claimPassDaily,
  starsView,
  starsPaymentsView,
} from "./stars";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

async function sparksOf(store: D1Store, id: string): Promise<number> {
  return (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", id))!.sparks;
}

async function fail(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
    return { status: 0, message: "no error" };
  } catch (e) {
    return { status: (e as { status?: number }).status ?? 0, message: (e as Error).message };
  }
}

describe("Stars-платежи (4.3)", () => {
  test("инвойс уходит в Telegram с XTR и ценой; без токена или неверной редкости — отказ", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const calls: Array<{ method: string; body: any }> = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      const url = String(input);
      const method = url.split("/bot")[1]?.split("/")[1] ?? "";
      calls.push({ method, body: init?.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ ok: true, result: "https://t.me/invoice/abc" }), { status: 200 });
    }) as typeof fetch;
    try {
      const inv = await createStarsInvoice(store, "p1", "pass", "", "123:tok");
      expect(inv.url).toBe("https://t.me/invoice/abc");
      expect(inv.stars).toBe(250);
      expect(inv.title).toBe("Лунный пропуск");
      const call = calls.find((c) => c.method === "createInvoiceLink")!;
      expect(call.body.currency).toBe("XTR");
      expect(call.body.prices[0].amount).toBe(250);
      expect(call.body.payload).toBe(`noyume-pay:${inv.invoiceId}`);
      const row = await store.get<{ status: string; stars: number }>(
        "SELECT status, stars FROM stars_invoices WHERE id = ?1",
        inv.invoiceId,
      );
      expect(row).toMatchObject({ status: "pending", stars: 250 });

      expect((await fail(createStarsInvoice(store, "p1", "pass", "", ""))).status).toBe(400);
      expect((await fail(createStarsInvoice(store, "p1", "portrait-mythic", "raiden-1", "123:tok"))).status).toBe(400);
      expect((await fail(createStarsInvoice(store, "p1", "portrait-epic", "", "123:tok"))).status).toBe(400);
      const epic = await createStarsInvoice(store, "p1", "portrait-epic", "raiden-1", "123:tok");
      expect(epic.title).toBe("Портрет: Райдэн");
      expect(epic.stars).toBe(150);
      expect((await fail(createStarsInvoice(store, "p1", "nope", "", "123:tok"))).status).toBe(404);
    } finally {
      globalThis.fetch = real;
    }
  });

  test("повторный вебхук не зачисляет дважды; сумма и валюта проверяются", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    await ensurePlayer(store, "p2");
    const inv = await createDevInvoice(store, "p1", "pass", "");
    const pay = {
      currency: "XTR",
      total_amount: 250,
      invoice_payload: `noyume-pay:${inv.invoiceId}`,
      telegram_payment_charge_id: "ch-1",
    };
    const first = await handleSuccessfulPayment(store, pay);
    expect(first).toEqual({ ok: true, duplicate: false });
    const pass1 = await store.get<{ until: number }>("SELECT until FROM player_passes WHERE player_id = 'p1'");
    expect(pass1!.until).toBeGreaterThan(Date.now() + 27 * 86_400_000);
    expect(pass1!.until).toBeLessThanOrEqual(Date.now() + 28 * 86_400_000 + 1000);

    const second = await handleSuccessfulPayment(store, pay);
    expect(second).toEqual({ ok: true, duplicate: true });
    const pass2 = await store.get<{ until: number }>("SELECT until FROM player_passes WHERE player_id = 'p1'");
    expect(pass2!.until).toBe(pass1!.until);
    const count = await store.get<{ n: number }>("SELECT COUNT(*) AS n FROM stars_payments WHERE player_id = 'p1'");
    expect(count!.n).toBe(1);

    // другая сумма и не та валюта — не зачисляем
    const inv2 = await createDevInvoice(store, "p2", "hall-light", "");
    const bad = await handleSuccessfulPayment(store, {
      currency: "XTR",
      total_amount: 49,
      invoice_payload: `noyume-pay:${inv2.invoiceId}`,
      telegram_payment_charge_id: "ch-2",
    });
    expect(bad.ok).toBe(false);
    const badCur = await handleSuccessfulPayment(store, {
      currency: "USD",
      total_amount: 50,
      invoice_payload: `noyume-pay:${inv2.invoiceId}`,
      telegram_payment_charge_id: "ch-3",
    });
    expect(badCur.ok).toBe(false);
    expect(await store.get("SELECT 1 AS x FROM stars_payments WHERE player_id = 'p2'")).toBeNull();
    expect(await store.get("SELECT 1 AS x FROM player_cosmetics WHERE player_id = 'p2'")).toBeNull();

    const good = await handleSuccessfulPayment(store, {
      currency: "XTR",
      total_amount: 50,
      invoice_payload: `noyume-pay:${inv2.invoiceId}`,
      telegram_payment_charge_id: "ch-4",
    });
    expect(good).toEqual({ ok: true, duplicate: false });
    expect(
      await store.get("SELECT 1 AS x FROM player_cosmetics WHERE player_id = 'p2' AND item_id = 'hall-light'"),
    ).toBeTruthy();
  });

  test("портрет: карточка и запись о покупке; повторно тот же портрет нельзя", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const inv = await createDevInvoice(store, "p1", "portrait-epic", "raiden-1");
    const res = await devPay(store, "p1", inv.invoiceId);
    expect(res).toEqual({ ok: true, duplicate: false });
    const inst = await store.get<{ card_id: string; source: string }>(
      "SELECT card_id, source FROM instances WHERE player_id = 'p1' AND source = 'stars'",
    );
    expect(inst).toMatchObject({ card_id: "raiden-1", source: "stars" });
    expect(
      await store.get("SELECT 1 AS x FROM player_portraits WHERE player_id = 'p1' AND card_id = 'raiden-1'"),
    ).toBeTruthy();
    const again = await fail(createDevInvoice(store, "p1", "portrait-epic", "raiden-1"));
    expect(again.status).toBe(409);
    await ensurePlayer(store, "p2");
    expect((await fail(devPay(store, "p2", inv.invoiceId))).status).toBe(404);
  });

  test("пропуск: ежедневная награда +40 искр и +1 эхо раз в день; без пропуска — 400", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    expect((await fail(claimPassDaily(store, "p1", "2026-12-15"))).status).toBe(400);
    const inv = await createDevInvoice(store, "p1", "pass", "");
    await devPay(store, "p1", inv.invoiceId);
    const before = await sparksOf(store, "p1");
    const claim = await claimPassDaily(store, "p1", "2026-12-15");
    expect(claim.gained).toBe(40);
    expect(claim.sparks).toBe(before + 40);
    expect(claim.echo).toBe(1);
    const ledger = await ledgerView(store, "p1", 1);
    expect(ledger.entries[0]).toMatchObject({ source: "pass", delta: 40, balanceAfter: before + 40 });
    const again = await fail(claimPassDaily(store, "p1", "2026-12-15"));
    expect(again.status).toBe(409);
    const next = await claimPassDaily(store, "p1", "2026-12-16");
    expect(next.sparks).toBe(before + 80);
  });

  test("возврат: статус refunded, товар отозван, повтор — no-op; история покупок и возвратов", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const invPass = await createDevInvoice(store, "p1", "pass", "");
    await devPay(store, "p1", invPass.invoiceId);
    const invCard = await createDevInvoice(store, "p1", "portrait-epic", "ganyu-1");
    await devPay(store, "p1", invCard.invoiceId);
    const invCos = await createDevInvoice(store, "p1", "hall-frame", "");
    await devPay(store, "p1", invCos.invoiceId);

    const r1 = await refundPayment(store, `dev-${invPass.invoiceId}`, "");
    expect(r1).toEqual({ ok: true, already: false });
    const pass = await store.get<{ until: number }>("SELECT until FROM player_passes WHERE player_id = 'p1'");
    expect(pass!.until).toBeLessThanOrEqual(Date.now());
    expect((await fail(claimPassDaily(store, "p1", "2026-12-15"))).status).toBe(400);
    expect(await refundPayment(store, `dev-${invPass.invoiceId}`, "")).toEqual({ ok: true, already: true });

    await refundPayment(store, `dev-${invCard.invoiceId}`, "");
    expect(await store.get("SELECT 1 AS x FROM player_portraits WHERE player_id = 'p1'")).toBeNull();
    expect(await store.get("SELECT 1 AS x FROM instances WHERE player_id = 'p1' AND source = 'stars'")).toBeNull();

    await refundPayment(store, `dev-${invCos.invoiceId}`, "");
    expect(await store.get("SELECT 1 AS x FROM player_cosmetics WHERE player_id = 'p1'")).toBeNull();
    expect((await fail(refundPayment(store, "nope", ""))).status).toBe(404);

    const history = await starsPaymentsView(store, "p1");
    expect(history.length).toBe(3);
    expect(history.every((p) => p.status === "refunded" && p.refundedAt !== null)).toBe(true);
    expect(history.map((p) => p.title).sort()).toEqual(["Лунный пропуск", "Портрет: Гань Юй", "Рамка ночи"].sort());

    const view = await starsView(store, "p1");
    expect(view.pass.active).toBe(false);
    expect(view.products.length).toBe(6);
    expect(view.products.some((p) => p.id === "chest-stars")).toBe(false);
    const epic = view.products.find((p) => p.id === "portrait-epic") as any;
    expect(epic.cards.every((c: any) => c.rarity === "epic")).toBe(true);
    expect(view.payments.length).toBe(3);
  });

  test("возврат реального платежа: refundStarPayment получает числовой user_id из tg:<id>", async () => {
    const store = makeStore();
    await ensurePlayer(store, "tg:555");
    const calls: Array<{ url: string; body: any }> = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(init.body) : null;
      calls.push({ url, body });
      if (url.includes("createInvoiceLink")) {
        return new Response(JSON.stringify({ ok: true, result: "https://t.me/$invoice" }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
    }) as typeof fetch;
    try {
      const inv = await createStarsInvoice(store, "tg:555", "pass", "", "123:tok");
      await handleSuccessfulPayment(store, {
        currency: "XTR",
        total_amount: inv.stars,
        invoice_payload: `noyume-pay:${inv.invoiceId}`,
        telegram_payment_charge_id: "real-charge-1",
      });
      const res = await refundPayment(store, "real-charge-1", "123:tok");
      expect(res).toEqual({ ok: true, already: false });
      const refundCall = calls.find((c) => c.url.includes("refundStarPayment"));
      expect(refundCall?.body).toEqual({ user_id: 555, telegram_payment_charge_id: "real-charge-1" });
    } finally {
      globalThis.fetch = real;
    }
  });

  test("акции Stars: скидка дня и наборы выдают известные карточки и не покупаются дважды", async () => {
    const { STARTER_PACK } = await import("../content/shop");
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const view = await starsView(store, "p1");
    expect(view.products.length).toBe(6);
    const daily = view.offers.daily;
    expect(daily.price).toBeLessThan(daily.basePrice);
    expect(daily.bought).toBe(false);
    expect(view.offers.packs.length).toBe(4);
    expect(view.offers.packs.some((p) => p.id === "offer:starter")).toBe(true);
    for (const p of view.offers.packs) expect(p.price).toBeLessThan(p.comparePrice);

    // Скидка дня: чужую карточку не принять, повторно не купить.
    expect((await fail(createDevInvoice(store, "p1", "offer-daily", "nope-1"))).status).toBe(400);
    const invDaily = await createDevInvoice(store, "p1", "offer-daily", daily.cardId);
    expect(invDaily.stars).toBe(daily.price);
    await devPay(store, "p1", invDaily.invoiceId);
    expect(
      await store.get("SELECT 1 AS x FROM instances WHERE player_id = 'p1' AND card_id = ?1 AND source = 'stars'", daily.cardId),
    ).toBeTruthy();
    expect((await fail(createDevInvoice(store, "p1", "offer-daily", daily.cardId))).status).toBe(409);
    expect((await starsView(store, "p1")).offers.daily.bought).toBe(true);

    // Стартовый набор: три карточки, второй раз — 409.
    const invStarter = await createDevInvoice(store, "p1", "offer:starter", "");
    expect(invStarter.stars).toBe(199);
    await devPay(store, "p1", invStarter.invoiceId);
    for (const cid of STARTER_PACK.cards) {
      expect(
        await store.get("SELECT 1 AS x FROM instances WHERE player_id = 'p1' AND card_id = ?1 AND source = 'stars'", cid),
      ).toBeTruthy();
    }
    expect((await fail(createDevInvoice(store, "p1", "offer:starter", ""))).status).toBe(409);

    // Возврат набора отзывает по одной копии каждой карточки.
    await refundPayment(store, `dev-${invStarter.invoiceId}`, "");
    for (const cid of STARTER_PACK.cards) {
      expect(
        await store.get("SELECT 1 AS x FROM instances WHERE player_id = 'p1' AND card_id = ?1 AND source = 'stars'", cid),
      ).toBeNull();
    }
  });
});
