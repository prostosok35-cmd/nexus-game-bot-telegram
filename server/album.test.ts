// Тесты альбома v2 (задача 2.4): статусы unknown/known/owned/registered,
// источник копий, ранг и уровень во вьюхе.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer, albumView } from "./game-worker";
import { CARD_BY_ID } from "./content";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

function seedInstance(store: D1Store, id: string, playerId: string, cardId: string, source: string, manifested = 0) {
  return store.run(
    "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    id,
    playerId,
    cardId,
    manifested,
    Date.now(),
    source,
  );
}

describe("альбом v2", () => {
  test("unknown → known → owned → registered; источник и статус по копиям", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    // Известная без копий (source night), копия из шкатулки, проявленная «ночная».
    const ids = [...CARD_BY_ID.keys()];
    const knownCard = CARD_BY_ID.get(ids[0])!;
    const ownedCard = CARD_BY_ID.get(ids[1])!;
    const nightCard = CARD_BY_ID.get(ids[2])!;
    await store.run("INSERT OR IGNORE INTO album (player_id, card_id, first_at, source) VALUES (?1, ?2, ?3, ?4)", "p1", knownCard.id, Date.now(), "night");
    await seedInstance(store, "inst-x", "p1", ownedCard.id, "chest");
    await seedInstance(store, "inst-y", "p1", nightCard.id, "night", 1);
    await store.run("INSERT OR IGNORE INTO album (player_id, card_id, first_at) VALUES (?1, ?2, ?3)", "p1", nightCard.id, Date.now());

    const v = await albumView(store, "p1");
    const byId = new Map(v.cards.map((c) => [c.id, c]));
    expect(byId.get(knownCard.id)!.status).toBe("known");
    expect(byId.get(knownCard.id)!.sources).toEqual(["ночь"]);
    expect(byId.get(ownedCard.id)!.status).toBe("owned");
    expect(byId.get(ownedCard.id)!.sources).toEqual(["шкатулка"]);
    expect(byId.get(nightCard.id)!.status).toBe("registered");
    const stranger = byId.get(ids[10])!;
    if (!["known", "owned", "registered"].includes(stranger.status)) {
      expect(stranger.status).toBe("unknown");
      expect(stranger.sources).toEqual([]);
    }
    // Ничейная карточка: силуэт без имени.
    const unknown = v.cards.find((c) => c.status === "unknown")!;
    expect(unknown.name).toBe("???");
    expect(unknown.series).toBeNull();
  });

  test("уровень и ранг попадают в альбом", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const ids = [...CARD_BY_ID.keys()];
    const card = CARD_BY_ID.get(ids[3])!;
    await seedInstance(store, "inst-l", "p1", card.id, "chest");
    await store.run("INSERT INTO card_progress (player_id, instance_id, card_id, level, xp) VALUES ('p1', 'inst-l', ?1, 3, 5)", card.id);
    await store.run("INSERT INTO card_ranks (player_id, card_id, rank) VALUES ('p1', ?1, 2)", card.id);
    const v = await albumView(store, "p1");
    const entry = v.cards.find((c) => c.id === card.id)!;
    expect(entry.status).toBe("owned");
    expect(entry.level).toBe(3);
    expect(entry.rank).toBe(2);
  });
});
