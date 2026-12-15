// Магазин (итерация 4, задача 4.2): витрина искр, тематические наборы, архив за эхо.
// Вся логика цен, лимитов и выдачи — на сервере; клиент только показывает.
import { CARD_BY_ID, dayKey, dayNumber } from "./content";
import { cardData, ApiError } from "./game-worker";
import { addEcho, creditSparks, getEcho } from "./economy";
import { ARCHIVE_ITEMS, BUNDLES, dailyShopCards } from "../content/shop";
import { SHOP_DAILY_LIMIT } from "../content/balance";
import type { D1Store } from "./d1-store";

// Выдаёт игроку одну карточку с указанным источником (экземпляр + запись альбома).
export async function grantCard(
  store: D1Store,
  playerId: string,
  cardId: string,
  source: string,
): Promise<string | null> {
  const card = CARD_BY_ID.get(cardId);
  if (!card) return null;
  const instanceId = crypto.randomUUID();
  const now = Date.now();
  await store.run(
    "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, ?5)",
    instanceId,
    playerId,
    cardId,
    now,
    source,
  );
  await store.run(
    "INSERT OR IGNORE INTO album (player_id, card_id, first_at, source) VALUES (?1, ?2, ?3, ?4)",
    playerId,
    cardId,
    now,
    source,
  );
  return instanceId;
}

async function purchasedToday(store: D1Store, playerId: string, day: string): Promise<Set<string>> {
  const rows = await store.all<{ item_kind: string; item_id: string }>(
    "SELECT item_kind, item_id FROM shop_purchases WHERE player_id = ?1 AND day = ?2",
    playerId,
    day,
  );
  return new Set(rows.map((r) => `${r.item_kind}:${r.item_id}`));
}

async function isPurchased(store: D1Store, playerId: string, kind: string, itemId: string, day: string): Promise<boolean> {
  const row = await store.get(
    "SELECT 1 AS x FROM shop_purchases WHERE player_id = ?1 AND item_kind = ?2 AND item_id = ?3 AND day = ?4",
    playerId,
    kind,
    itemId,
    day,
  );
  return !!row;
}

// Отмечает покупку дня; 0 изменённых строк — уже куплено (уникальный индекс).
async function claimPurchase(
  store: D1Store,
  playerId: string,
  kind: string,
  itemId: string,
  day: string,
  price: number,
  currency: string,
): Promise<void> {
  const changed = await store.runChanges(
    "INSERT OR IGNORE INTO shop_purchases (player_id, item_kind, item_id, day, price, currency, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    playerId,
    kind,
    itemId,
    day,
    price,
    currency,
    Date.now(),
  );
  if (!changed) throw new ApiError(409, "Сегодня это уже куплено");
}

export async function shopView(store: D1Store, playerId: string, day = dayKey()) {
  const dn = dayNumber(new Date(`${day}T12:00:00`));
  const bought = await purchasedToday(store, playerId, day);
  const sparks = (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId))?.sparks ?? 0;
  const echo = await getEcho(store, playerId);

  const cards = dailyShopCards(dn).map((offer) => {
    const card = CARD_BY_ID.get(offer.cardId)!;
    return {
      cardId: offer.cardId,
      price: offer.price,
      card: cardData(card, true),
      bought: bought.has(`card:${offer.cardId}`),
    };
  });

  const bundles = BUNDLES.map((b) => ({
    id: b.id,
    title: b.title,
    subtitle: b.subtitle,
    line: b.line,
    price: b.price,
    sumPrice: b.sumPrice,
    cards: b.cards.map((cid) => cardData(CARD_BY_ID.get(cid)!, true)),
    bought: bought.has(`bundle:${b.id}`),
  }));

  const archive = ARCHIVE_ITEMS.map((a) => ({
    id: a.id,
    price: a.price,
    line: a.line,
    card: cardData(CARD_BY_ID.get(a.cardId)!, true),
    bought: bought.has(`archive:${a.id}`),
  }));

  return { day, sparks, echo, dailyLimit: SHOP_DAILY_LIMIT, cards, bundles, archive };
}

export type SparkItemKind = "card" | "bundle";

export async function buySparkItem(
  store: D1Store,
  playerId: string,
  kind: string,
  itemId: string,
  day = dayKey(),
) {
  if (kind !== "card" && kind !== "bundle") throw new ApiError(400, "Неизвестный товар");
  if (!itemId || typeof itemId !== "string") throw new ApiError(400, "Нужен itemId");

  let price: number;
  let cardIds: string[];
  if (kind === "card") {
    const dn = dayNumber(new Date(`${day}T12:00:00`));
    const offer = dailyShopCards(dn).find((o) => o.cardId === itemId);
    if (!offer) throw new ApiError(404, "Этой карточки нет в витрине дня");
    price = offer.price;
    cardIds = [itemId];
  } else {
    const bundle = BUNDLES.find((b) => b.id === itemId);
    if (!bundle) throw new ApiError(404, "Набор не найден");
    price = bundle.price;
    cardIds = bundle.cards;
  }

  if (await isPurchased(store, playerId, kind, itemId, day)) {
    throw new ApiError(409, "Сегодня это уже куплено");
  }
  const row = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  const sparks = row?.sparks ?? 0;
  if (sparks < price) throw new ApiError(402, `Не хватает искр: нужно ${price}`);

  await claimPurchase(store, playerId, kind, itemId, day, price, "sparks");
  const totalSparks = await creditSparks(store, playerId, -price, "shop", `${kind}:${itemId}`);
  const cards = [];
  for (const cid of cardIds) {
    const instanceId = await grantCard(store, playerId, cid, "shop");
    if (instanceId) cards.push({ ...cardData(CARD_BY_ID.get(cid)!, true), instanceId });
  }
  return { kind, itemId, price, cards, sparks: totalSparks };
}

export async function buyArchiveItem(store: D1Store, playerId: string, itemId: string, day = dayKey()) {
  const item = ARCHIVE_ITEMS.find((a) => a.id === itemId);
  if (!item) throw new ApiError(404, "Товар архива не найден");
  if (await isPurchased(store, playerId, "archive", item.id, day)) {
    throw new ApiError(409, "Сегодня это уже куплено");
  }
  const echo = await getEcho(store, playerId);
  if (echo < item.price) throw new ApiError(402, `Не хватает эха: нужно ${item.price}`);

  await claimPurchase(store, playerId, "archive", item.id, day, item.price, "echo");
  const totalEcho = await addEcho(store, playerId, -item.price);
  const instanceId = await grantCard(store, playerId, item.cardId, "archive");
  const card = CARD_BY_ID.get(item.cardId)!;
  return {
    itemId: item.id,
    price: item.price,
    card: { ...cardData(card, true), instanceId },
    echo: totalEcho,
  };
}
