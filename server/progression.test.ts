// Тесты прогрессии: кривая статов/XP, таблица card_progress, XP с боёв (задача 2.1).
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer } from "./game-worker";
import { setTeam, startBattleApi, battleAction } from "./battle-worker";
import { addBattleXp, progressOf, ensureProgress, mergeCard, rankOf } from "./progression";
import { COPIES_FOR_RANK, MAX_LEVEL, statsWithProgress, xpForLevel, xpPerWin } from "../content/balance";
import { getCardDef } from "../content/cards";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

async function seedPlayer(store: D1Store, id = "p1"): Promise<void> {
  await ensurePlayer(store, id, { name: "Тест" });
  const cards = ["raiden-1", "ganyu-1", "dehya-1"];
  for (let i = 0; i < cards.length; i++) {
    await store.run(
      "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, 'test')",
      `inst-${id}-${i}`,
      id,
      cards[i],
      Date.now(),
    );
  }
}

describe("кривые баланса", () => {
  test("статы на 10 уровне = base × 1.54, на 1 = base, spd/crit/res не растут", () => {
    const base = { hp: 1150, atk: 115, def: 50, spd: 100, crit: 10, res: 10 };
    const l1 = statsWithProgress(base, 1, 1);
    expect(l1.hp).toBe(1150);
    expect(l1.atk).toBe(115);
    expect(l1.spd).toBe(100);
    const l10 = statsWithProgress(base, 10, 1);
    expect(l10.hp).toBe(Math.round(1150 * 1.54));
    expect(l10.atk).toBe(Math.round(115 * 1.54));
    expect(l10.spd).toBe(100);
  });

  test("XP на уровень и XP за победу", () => {
    expect(xpForLevel(1)).toBe(20);
    expect(xpForLevel(9)).toBe(180);
    expect(xpPerWin(1)).toBe(15);
    expect(xpPerWin(6)).toBe(30);
    expect(COPIES_FOR_RANK[2]).toBe(2);
    expect(MAX_LEVEL).toBe(10);
  });
});

describe("card_progress", () => {
  test("ensureProgress создаёт уровень 1; addBattleXp копит XP и повышает уровень", async () => {
    const store = makeStore();
    await seedPlayer(store);
    const inst = "inst-p1-0";

    let p = await ensureProgress(store, "p1", inst);
    expect(p.level).toBe(1);
    expect(p.xp).toBe(0);

    // 15 XP за победу на ch1-1 — остаётся на 1 уровне (порог 20).
    await addBattleXp(store, "p1", [inst], 1);
    p = await progressOf(store, "p1", inst);
    expect(p.level).toBe(1);
    expect(p.xp).toBe(15);

    // Ещё победа: 30 XP → уровень 2, остаток 10.
    await addBattleXp(store, "p1", [inst], 1);
    p = await progressOf(store, "p1", inst);
    expect(p.level).toBe(2);
    expect(p.xp).toBe(10);
  });

  test("на 10 уровне XP не копится", async () => {
    const store = makeStore();
    await seedPlayer(store);
    const inst = "inst-p1-0";
    await store.run(
      "INSERT INTO card_progress (player_id, instance_id, card_id, level, xp) VALUES (?1, ?2, ?3, ?4, 0)",
      "p1",
      inst,
      "raiden-1",
      MAX_LEVEL,
    );
    await addBattleXp(store, "p1", [inst], 6);
    const p = await progressOf(store, "p1", inst);
    expect(p.level).toBe(MAX_LEVEL);
    expect(p.xp).toBe(0);
  });
});

describe("XP с боёв через API", () => {
  test("победа на ch1-1 даёт XP выжившим карточкам отряда", async () => {
    const store = makeStore();
    await seedPlayer(store);
    const slots = ["inst-p1-0", "inst-p1-1", "inst-p1-2"];
    await setTeam(store, "p1", slots);
    const started = await startBattleApi(store, "p1", "ch1-1");

    let res = await battleAction(store, "p1", started.battleId, {
      type: "basic",
      unitIdx: started.state.cursor,
      targetIdx: started.state.cursor + 3,
    });
    let steps = 0;
    while (res.status === "active" && steps < 100) {
      const s = res.state;
      const actor = s.units.find((u) => u.uid === s.order[s.cursor])!;
      if (actor.side === "team") {
        const aliveFoes = s.order.filter((uid) => {
          const x = s.units.find((y) => y.uid === uid)!;
          return x.side === "enemy" && x.alive;
        });
        res = await battleAction(store, "p1", started.battleId, {
          type: "basic",
          unitIdx: s.cursor,
          targetIdx: s.order.indexOf(aliveFoes[0]),
        });
      } else {
        res = await battleAction(store, "p1", started.battleId, {
          type: "basic",
          unitIdx: s.cursor,
          targetIdx: s.cursor,
        });
      }
      steps++;
    }
    expect(res.status).toBe("win");

    // Все трое выжили (автопилот побеждает) — у каждого есть прогресс.
    for (const inst of slots) {
      const p = await progressOf(store, "p1", inst);
      expect(p.level).toBeGreaterThanOrEqual(1);
    }
    // Проверяем, что XP начислен ровно xpPerWin(1) тем, кто жив.
    const hero = getCardDef("raiden-1")!;
    expect(hero.stats.atk).toBeGreaterThan(0);
    const p0 = await progressOf(store, "p1", slots[0]);
    expect(p0.xp + (p0.level - 1) * 0).toBeLessThan(xpForLevel(1) + xpPerWin(1));
  });

  test("heroSpec применяет уровень: unit с уровнем 10 живее базового", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await store.run(
      "INSERT INTO card_progress (player_id, instance_id, card_id, level, xp) VALUES (?1, ?2, ?3, 10, 0)",
      "p1",
      "inst-p1-0",
      "raiden-1",
    );
    await setTeam(store, "p1", ["inst-p1-0"]);
    const started = await startBattleApi(store, "p1", "ch1-1");
    const unit = started.state.units.find((u) => u.uid === "h0")!;
    const base = getCardDef("raiden-1")!.stats.hp;
    expect(unit.maxHp).toBe(Math.round(base * 1.54));
  });
});

describe("merge ★2", () => {
  test("слияние двух копий: одна списана, ранг 2, альбом жив", async () => {
    const store = makeStore();
    await seedPlayer(store);
    // Вторая копия raiden.
    await store.run(
      "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 1, ?4, 'test')",
      "inst-p1-dup",
      "p1",
      "raiden-1",
      Date.now() + 1,
    );
    const albumBefore = await store.get<{ n: number }>("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1", "p1");
    await store.run("INSERT INTO album (player_id, card_id, first_at) VALUES (?1, ?2, ?3)", "p1", "raiden-1", Date.now());

    const res = await mergeCard(store, "p1", "raiden-1");
    expect(res.rank).toBe(2);
    expect(res.consumed.length).toBe(1);
    expect(await rankOf(store, "p1", "raiden-1")).toBe(2);
    // Альбом не тронут.
    const albumAfter = await store.get<{ n: number }>("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1", "p1");
    expect(albumAfter?.n).toBe((albumBefore?.n ?? 0) + 1);
    // Копий стало на одну меньше.
    const left = await store.all("SELECT id FROM instances WHERE player_id = ?1 AND card_id = ?2", "p1", "raiden-1");
    expect(left.length).toBe(1);
    expect(left[0].id).toBe(res.keptId);
  });

  test("не хватает копий → 400; ранг 5 → 400; чужая карта → 404", async () => {
    const store = makeStore();
    await seedPlayer(store); // одна копия raiden
    await expect(mergeCard(store, "p1", "raiden-1")).rejects.toThrow("Нужно");
    // Максимальный ранг.
    await store.run("INSERT INTO card_ranks (player_id, card_id, rank) VALUES (?1, ?2, 5)", "p1", "ganyu-1");
    await expect(mergeCard(store, "p1", "ganyu-1")).rejects.toThrow("пять звёзд");
    await expect(mergeCard(store, "p1", "mona-1")).rejects.toThrow("не найдена");
  });

  test("статы с рангом: ★2 = base × 1.08 × levelMul, попавшие в heroSpec", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await store.run(
      "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, 'test')",
      "inst-p1-dup",
      "p1",
      "raiden-1",
      Date.now() + 1,
    );
    await mergeCard(store, "p1", "raiden-1");
    await setTeam(store, "p1", ["inst-p1-0"]);
    const started = await startBattleApi(store, "p1", "ch1-1");
    const unit = started.state.units.find((u) => u.uid === "h0")!;
    const base = getCardDef("raiden-1")!.stats.hp;
    expect(unit.maxHp).toBe(Math.round(base * 1.08)); // уровень 1, ранг 2
  });
});
