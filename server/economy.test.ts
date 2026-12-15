// Тесты экономики (итерация 4): журнал искр с источником, магазин, Stars-платежи.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer, openChest, manifestCard, dailySeal } from "./game-worker";
import { creditSparks, ledgerView } from "./economy";
import { battleAction, setTeam, startBattleApi } from "./battle-worker";
import { questEvent, claimQuest } from "./quests";
import { achievementEvent, claimAchievement } from "./achievements";
import { shopView, buySparkItem, buyArchiveItem } from "./shop";
import { dailyShopCards, BUNDLES, ARCHIVE_ITEMS } from "../content/shop";
import { SHOP_CARD_PRICES, ECHO_PER_SEAL } from "../content/balance";
import { CARD_BY_ID } from "./content";
import { addEcho, getEcho } from "./economy";

async function fail(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
    return { status: 0, message: "no error" };
  } catch (e) {
    return { status: (e as { status?: number }).status ?? 0, message: (e as Error).message };
  }
}

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

async function sparksOf(store: D1Store, id: string): Promise<number> {
  return (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", id))!.sparks;
}

async function playWin(store: D1Store, playerId: string, stageId: string, difficulty = "normal") {
  const started = await startBattleApi(store, playerId, stageId, difficulty);
  let s = started.state;
  let res: Awaited<ReturnType<typeof battleAction>> | null = null;
  for (let steps = 0; steps < 500; steps++) {
    const actor = s.units.find((u) => u.uid === s.order[s.cursor])!;
    let targetIdx = s.cursor;
    let type: "basic" | "ability" = "basic";
    if (actor.side === "team") {
      targetIdx = s.order.findIndex((uid) => {
        const x = s.units.find((u) => u.uid === uid)!;
        return x.side === "enemy" && x.alive;
      });
      const active = s.specs[actor.uid].active;
      if (active.kind === "damage" && actor.energy >= active.cost) type = "ability";
    }
    res = await battleAction(store, playerId, started.battleId, { type, unitIdx: s.cursor, targetIdx });
    s = res.state;
    if (res.status !== "active") break;
  }
  return res!;
}

describe("журнал искр с источником (4.1)", () => {
  test("старт игрока пишет запись +600 и баланс 600", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1", { name: "Тест" });
    const { entries } = await ledgerView(store, "p1");
    expect(entries.length).toBe(1);
    expect(entries[0]).toMatchObject({ delta: 600, source: "start", balanceAfter: 600 });
    expect(entries[0].sourceTitle).toBe("стартовый капитал");
  });

  test("каждая мутация баланса оставляет запись с источником", async () => {
    const store = makeStore();
    const player = await ensurePlayer(store, "p1", { name: "Тест" });
    const teamCards = ["raiden-1", "ganyu-1", "dehya-1"];
    for (let i = 0; i < teamCards.length; i++) {
      await store.run(
        "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, 'p1', ?2, 0, 1, 'test')",
        `i${i + 1}`,
        teamCards[i],
      );
    }
    await setTeam(store, "p1", ["i1", "i2", "i3"]);

    await openChest(store, player, "spark", "dev"); // -200
    const fresh = (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = 'p1'"))!;
    // проявка копии из шкатулки: берём offer, выбираем карту, проявляем
    const offer = await store.get<{ id: string; cards: string }>(
      "SELECT id, cards FROM offers WHERE player_id = 'p1' ORDER BY created_at DESC LIMIT 1",
    );
    const cardId = (JSON.parse(offer!.cards) as string[])[0];
    const p2 = { ...fresh, id: "p1" } as typeof player;
    // pickFromOffer через game-worker
    const { pickFromOffer } = await import("./game-worker");
    const picked = await pickFromOffer(store, { ...p2, sparks: fresh.sparks } as never, offer!.id, cardId);
    if (picked.instanceId) {
      const afterPick = (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = 'p1'"))!;
      await manifestCard(store, { ...p2, sparks: afterPick.sparks } as never, picked.instanceId);
    }
    const afterSeal = await dailySeal(store, { ...p2, lastSeal: null } as never);
    expect(afterSeal.gained).toBe(40);

    await questEvent(store, "p1", "chest");
    await claimQuest(store, "p1", "chest");
    await achievementEvent(store, "p1", "win");
    await claimAchievement(store, "p1", "first-win");

    // победа на этапе и повтор
    const first = await playWin(store, "p1", "ch1-1");
    expect(first.status).toBe("win");
    const second = await playWin(store, "p1", "ch1-1");

    const { entries } = await ledgerView(store, "p1", 100);
    const sources = entries.map((e) => e.source);
    expect(sources).toContain("chest");
    expect(sources).toContain("seal");
    expect(sources).toContain("quest");
    expect(sources).toContain("achievement");
    expect(sources).toContain("stage");
    expect(sources).toContain("farm");
    // Честность журнала: сумма всех дельт равна балансу, остаток в записи — реальный.
    const total = entries.reduce((s, e) => s + e.delta, 0);
    const balance = await sparksOf(store, "p1");
    expect(total).toBe(balance);
    expect(second.status).toBe("win");
    const newest = entries[0];
    expect(newest.balanceAfter).toBe(balance);

    // ручное начисление тоже пишется
    await creditSparks(store, "p1", 7, "admin", "тест");
    const after = await ledgerView(store, "p1", 1);
    expect(after.entries[0]).toMatchObject({ delta: 7, source: "admin", balanceAfter: balance + 7 });
  });

  test("ledgerView: новые сверху и лимит", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    for (let i = 0; i < 5; i++) await creditSparks(store, "p1", i + 1, "admin", `n${i}`);
    const { entries } = await ledgerView(store, "p1", 3);
    expect(entries.length).toBe(3);
    expect(entries.map((e) => e.delta)).toEqual([5, 4, 3]);
  });
});

describe("магазин v2: витрина искр, наборы, архив за эхо (4.2)", () => {
  test("витрина дня детерминирована, цены по редкости, без мифических", () => {
    const a = dailyShopCards(20700);
    const b = dailyShopCards(20700);
    expect(a.map((x) => x.cardId)).toEqual(b.map((x) => x.cardId));
    expect(a.length).toBe(3);
    expect(new Set(a.map((x) => x.cardId)).size).toBe(3);
    for (const o of a) {
      const card = CARD_BY_ID.get(o.cardId)!;
      expect(card).toBeDefined();
      expect(card.rarity).not.toBe("mythic");
      expect(card.rarity).not.toBe("common");
      expect(o.price).toBe(SHOP_CARD_PRICES[card.rarity]);
    }
    const days = [20700, 20701, 20702, 20703, 20704].map((d) => dailyShopCards(d).map((x) => x.cardId).join(","));
    expect(new Set(days).size).toBeGreaterThan(1);
  });

  test("shopView отдаёт витрину, наборы, архив; набор дешевле суммы карточек", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const view = await shopView(store, "p1", "2026-12-15");
    expect(view.day).toBe("2026-12-15");
    expect(view.sparks).toBe(600);
    expect(view.echo).toBe(0);
    expect(view.cards.length).toBe(3);
    expect(view.cards.every((c) => c.bought === false && c.card.lines.length === 2)).toBe(true);
    expect(view.bundles.length).toBe(BUNDLES.length);
    for (const b of view.bundles) {
      expect(b.price).toBeLessThan(b.sumPrice);
      expect(b.cards.length).toBe(3);
      expect(b.bought).toBe(false);
    }
    expect(view.archive.length).toBe(ARCHIVE_ITEMS.length);
    expect(view.archive.every((a) => a.bought === false && a.card)).toBe(true);
  });

  test("покупка карточки дня: искры списаны, карточка и запись журнала есть; повтор → 409", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const day = "2026-12-15";
    const offer = (await shopView(store, "p1", day)).cards[0];
    await creditSparks(store, "p1", 3000, "admin", "тест");
    const before = await sparksOf(store, "p1");
    const res = await buySparkItem(store, "p1", "card", offer.cardId, day);
    expect(res.sparks).toBe(before - offer.price);
    expect(res.cards.length).toBe(1);
    expect(res.cards[0].instanceId).toBeTruthy();
    expect(await sparksOf(store, "p1")).toBe(before - offer.price);
    const inst = await store.get<{ card_id: string; source: string }>("SELECT card_id, source FROM instances WHERE id = ?1", res.cards[0].instanceId!);
    expect(inst).toMatchObject({ card_id: offer.cardId, source: "shop" });
    const album = await store.get("SELECT 1 AS x FROM album WHERE player_id = 'p1' AND card_id = ?1", offer.cardId);
    expect(album).toBeTruthy();
    const ledger = await ledgerView(store, "p1", 1);
    expect(ledger.entries[0]).toMatchObject({ source: "shop", delta: -offer.price, balanceAfter: before - offer.price, ref: `card:${offer.cardId}` });
    const view = await shopView(store, "p1", day);
    expect(view.cards.find((c) => c.cardId === offer.cardId)!.bought).toBe(true);
    const again = await fail(buySparkItem(store, "p1", "card", offer.cardId, day));
    expect(again.status).toBe(409);
    expect(await sparksOf(store, "p1")).toBe(before - offer.price);
  });

  test("набор выдаёт все карточки; не хватает искр → 402", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const bundle = BUNDLES[0];
    const broke = await fail(buySparkItem(store, "p1", "bundle", bundle.id, "2026-12-15"));
    expect(broke.status).toBe(402);
    await creditSparks(store, "p1", bundle.price, "admin", "тест");
    const before = await sparksOf(store, "p1");
    const res = await buySparkItem(store, "p1", "bundle", bundle.id, "2026-12-15");
    expect(res.cards.length).toBe(3);
    expect(res.sparks).toBe(before - bundle.price);
    for (const cardId of bundle.cards) {
      const row = await store.get("SELECT 1 AS x FROM instances WHERE player_id = 'p1' AND card_id = ?1", cardId);
      expect(row).toBeTruthy();
    }
    const again = await fail(buySparkItem(store, "p1", "bundle", bundle.id, "2026-12-15"));
    expect(again.status).toBe(409);
  });

  test("эхо: печать даёт +1, архив списывает эхо и выдаёт карточку; без эхо → 402", async () => {
    const store = makeStore();
    const player = await ensurePlayer(store, "p1");
    const sealed = await dailySeal(store, player);
    expect(sealed.echo).toBe(ECHO_PER_SEAL);
    expect(await getEcho(store, "p1")).toBe(ECHO_PER_SEAL);
    const item = ARCHIVE_ITEMS[0];
    const poor = await fail(buyArchiveItem(store, "p1", item.id, "2026-12-15"));
    expect(poor.status).toBe(402);
    await addEcho(store, "p1", item.price - ECHO_PER_SEAL);
    const res = await buyArchiveItem(store, "p1", item.id, "2026-12-15");
    expect(res.echo).toBe(0);
    expect(res.card.instanceId).toBeTruthy();
    const inst = await store.get<{ card_id: string; source: string }>("SELECT card_id, source FROM instances WHERE id = ?1", res.card.instanceId!);
    expect(inst).toMatchObject({ card_id: item.cardId, source: "archive" });
    const again = await fail(buyArchiveItem(store, "p1", item.id, "2026-12-15"));
    expect(again.status).toBe(409);
    // новый день — снова можно (если есть эхо)
    await addEcho(store, "p1", item.price);
    const nextDay = await buyArchiveItem(store, "p1", item.id, "2026-12-16");
    expect(nextDay.echo).toBe(0);
  });
});
