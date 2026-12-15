// Тесты контента PvE (итерация 3): главы 2–4, враги, скиллы, масштабирование статов.
import { describe, expect, test } from "bun:test";
import { CHAPTERS, enemySpecsFor, enemySpecsFromIds, getStage } from "../content/chapters";
import { ENEMY_DEFS } from "../content/enemies";
import { DIFFICULTIES, CHAPTER_REWARDS, DAILY_FARM_LIMIT } from "../content/balance";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer } from "./game-worker";
import { battleAction, chaptersView, setTeam, startBattleApi, towerView } from "./battle-worker";
import { getTowerStage, towerEnemySpecs, towerFloors } from "../content/tower";
import { towerFloorReward } from "../content/balance";
import { TRIALS, getTrial } from "../content/trials";
import { claimTrial, trialsView } from "./trials";
import { HEROINES } from "./content";

describe("контент PvE: главы 2–4", () => {
  test("4 главы по 6 этапов, id этапов уникальны, награды растут с главой", () => {
    expect(CHAPTERS.length).toBe(4);
    const ids = new Set<string>();
    for (const ch of CHAPTERS) {
      expect(ch.stages.length).toBe(6);
      for (const s of ch.stages) {
        expect(ids.has(s.id)).toBe(false);
        ids.add(s.id);
        expect(s.reward).toBeGreaterThanOrEqual(50);
      }
    }
    expect(ids.size).toBe(24);
    expect(getStage("ch2-1")?.title).toBe("Огни на воде");
    expect(getStage("ch4-6")?.enemyIds).toEqual(["e-makima"]);
  });

  test("каждый враг этапа существует; у врагов есть basic и active, у элит и боссов глав 2–4 — active2", () => {
    for (const ch of CHAPTERS) {
      for (const s of ch.stages) {
        for (const id of s.enemyIds) {
          const def = ENEMY_DEFS[id];
          expect(def).toBeDefined();
          expect(def.basic.kind).toBe("damage");
          expect(def.active).toBeDefined();
          if (ch.id !== "ch1" && (def.kind === "elite" || def.kind === "boss")) {
            expect(def.active2).toBeDefined();
          }
        }
      }
    }
  });

  test("у боссов глав 2–4 уникальные механики, финальный — 3 фазы", () => {
    const bosses = ["e-priestess", "e-caesar", "e-makima"] as const;
    const signatures = bosses.map((b) => `${ENEMY_DEFS[b].active.kind}:${ENEMY_DEFS[b].active3?.kind ?? ""}:${ENEMY_DEFS[b].phase3At ?? ""}`);
    expect(new Set(signatures).size).toBe(3);
    expect(ENEMY_DEFS["e-priestess"].active.kind).toBe("charm");
    expect(ENEMY_DEFS["e-caesar"].active.kind).toBe("damageAll");
    expect(ENEMY_DEFS["e-makima"].active3?.kind).toBe("damageAll");
    expect(ENEMY_DEFS["e-makima"].phase3At).toBe(0.25);
  });

  test("награды глав 2–4 идут из balance.ts; сложностей 4; лимит фарма задан", () => {
    expect(CHAPTER_REWARDS[2]).toEqual([70, 80, 90, 100, 110, 200]);
    expect(CHAPTER_REWARDS[3]).toEqual([90, 100, 110, 120, 130, 250]);
    expect(CHAPTER_REWARDS[4]).toEqual([110, 120, 130, 140, 150, 300]);
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(["normal", "hard", "expert", "master"]);
    expect(DAILY_FARM_LIMIT).toBe(5);
  });

  test("масштабирование статов множит только hp/atk/def", () => {
    const base = enemySpecsFromIds(["e-shinobi"])[0];
    const strong = enemySpecsFromIds(["e-shinobi"], 2)[0];
    expect(strong.stats.hp).toBe(base.stats.hp * 2);
    expect(strong.stats.atk).toBe(base.stats.atk * 2);
    expect(strong.stats.def).toBe(base.stats.def * 2);
    expect(strong.stats.spd).toBe(base.stats.spd);
    expect(strong.stats.crit).toBe(base.stats.crit);
    expect(strong.stats.res).toBe(base.stats.res);
    // Спецификация этапа несёт механики босса (active3/phase3At).
    const makima = enemySpecsFor(getStage("ch4-6")!)[0];
    expect(makima.active3?.kind).toBe("damageAll");
    expect(makima.phase3At).toBe(0.25);
  });
});

/* ── хелперы боевого API ─────────────────────────────────── */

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
  await setTeam(store, id, cards.map((_, i) => `inst-${id}-${i}`));
}

// Автопилот базовыми атаками: доводит бой до конца.
async function playWin(store: D1Store, playerId: string, stageId: string, difficulty = "normal") {
  const started = await startBattleApi(store, playerId, stageId, difficulty);
  let res: Awaited<ReturnType<typeof battleAction>> | null = null;
  let s = started.state;
  let steps = 0;
  while (steps < 500) {
    const actor = s.units.find((u) => u.uid === s.order[s.cursor])!;
    let targetIdx = s.cursor;
    let type: "basic" | "ability" = "basic";
    if (actor.side === "team") {
      targetIdx = s.order.findIndex((uid) => {
        const x = s.units.find((u) => u.uid === uid)!;
        return x.side === "enemy" && x.alive;
      });
      const active = s.specs[actor.uid].active;
      // Автопилот бьёт активной способностью, если она боевая и хватает энергии.
      if (active.kind === "damage" && actor.energy >= active.cost) type = "ability";
    }
    res = await battleAction(store, playerId, started.battleId, { type, unitIdx: s.cursor, targetIdx });
    s = res.state;
    steps++;
    if (res.status !== "active") break;
  }
  return { res: res!, started };
}

async function sparksOf(store: D1Store, playerId: string): Promise<number> {
  return (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId))!.sparks;
}

// Прокачка отряда до 10 уровня и ★5 (для поздних этажей в тестах).
async function boostTeam(store: D1Store, playerId: string): Promise<void> {
  const cards = ["raiden-1", "ganyu-1", "dehya-1"];
  for (let i = 0; i < cards.length; i++) {
    await store.run(
      `INSERT INTO card_progress (instance_id, player_id, card_id, level, xp) VALUES (?1, ?2, ?3, 10, 0)
       ON CONFLICT(instance_id) DO UPDATE SET level = 10, xp = 0`,
      `inst-${playerId}-${i}`,
      playerId,
      cards[i],
    );
    await store.run(
      `INSERT INTO card_ranks (player_id, card_id, rank) VALUES (?1, ?2, 5)
       ON CONFLICT(player_id, card_id) DO UPDATE SET rank = 5`,
      playerId,
      cards[i],
    );
  }
}

describe("сложности и лимит фарма", () => {
  test("сложность открывается после победы на предыдущей; враги сильнее; награда растёт", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await expect(startBattleApi(store, "p1", "ch1-1", "hard")).rejects.toThrow("Сначала пройди сложность");
    const first = await playWin(store, "p1", "ch1-1", "normal");
    expect(first.res.status).toBe("win");
    expect(first.res.rewards).toEqual({ sparks: 50, firstClear: true });
    // hard: враги ×1.35 — hp тени 700 × 1.35 = 945.
    const hard = await startBattleApi(store, "p1", "ch1-1", "hard");
    const shadow = hard.state.units.find((u) => u.uid === "e-shadow")!;
    expect(shadow.maxHp).toBe(Math.round(700 * 1.35));
    const hardWin = await playWin(store, "p1", "ch1-1", "hard");
    expect(hardWin.res.status).toBe("win");
    expect(hardWin.res.rewards).toEqual({ sparks: Math.round(50 * 1.3), firstClear: true });
    // После hard открыт expert, master — ещё нет.
    await expect(startBattleApi(store, "p1", "ch1-1", "master")).rejects.toThrow("Сначала пройди сложность");
    const view = await chaptersView(store, "p1");
    const st = view.chapters[0].stages[0];
    expect(st.cleared).toBe(true);
    expect(st.difficulties.map((d) => [d.id, d.unlocked, d.cleared])).toEqual([
      ["normal", true, true],
      ["hard", true, true],
      ["expert", true, false],
      ["master", false, false],
    ]);
  });

  test("повтор этапа платит 5 раз в день, 6-й — 0; чужой день не мешает", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await playWin(store, "p1", "ch1-1", "normal"); // первое прохождение
    // Фарм за другую дату не влияет на сегодняшний лимит.
    await store.run(
      "INSERT INTO pve_farm (player_id, day, stage_id, difficulty, count) VALUES (?1, ?2, ?3, ?4, ?5)",
      "p1",
      "1999-01-01",
      "ch1-1",
      "normal",
      5,
    );
    const before = await sparksOf(store, "p1");
    const repeat = Math.max(10, Math.round(50 * 0.3));
    for (let i = 0; i < 5; i++) {
      const r = await playWin(store, "p1", "ch1-1", "normal");
      expect(r.res.rewards).toEqual({ sparks: repeat, repeat: true });
    }
    const after5 = await sparksOf(store, "p1");
    expect(after5 - before).toBe(repeat * 5);
    const sixth = await playWin(store, "p1", "ch1-1", "normal");
    expect(sixth.res.rewards).toEqual({ sparks: 0, farmLimit: true });
    expect(await sparksOf(store, "p1")).toBe(after5);
    const view = await chaptersView(store, "p1");
    expect(view.chapters[0].stages[0].difficulties[0].repeatLeft).toBe(0);
  });
});

describe("башня испытаний", () => {
  test("50 этажей: элиты на 5/15/…, боссы на 10/20/…, финальный — Макима с 3 фазами", () => {
    const floors = towerFloors();
    expect(floors.length).toBe(50);
    for (const f of floors) expect(f.enemyIds.length).toBeGreaterThan(0);
    for (const fl of [5, 15, 25, 35, 45]) {
      expect(floors[fl - 1].enemyIds.some((id) => ENEMY_DEFS[id].kind === "elite")).toBe(true);
    }
    for (const fl of [10, 20, 30, 40, 50]) {
      expect(ENEMY_DEFS[floors[fl - 1].enemyIds[0]].kind).toBe("boss");
    }
    expect(floors[49].enemyIds).toEqual(["e-makima"]);
    expect(towerEnemySpecs(floors[49])[0].active3?.kind).toBe("damageAll");
    expect(floors[49].statMul).toBeGreaterThan(floors[0].statMul);
    expect(floors[9].checkpointBonus).toBe(100);
    expect(floors[49].checkpointBonus).toBe(500);
    expect(getStage("tower-7")?.id).toBe("tower-7");
    expect(getTowerStage("tower-51")).toBeUndefined();
  });

  test("API: доступен только следующий этаж; победа двигает прогресс, повтор не платит", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await expect(startBattleApi(store, "p1", "tower-2")).rejects.toThrow("Этаж башни ещё закрыт");
    await expect(startBattleApi(store, "p1", "tower-1", "hard")).rejects.toThrow("В башне одна сложность");
    const before = await sparksOf(store, "p1");
    const win1 = await playWin(store, "p1", "tower-1");
    expect(win1.res.status).toBe("win");
    expect(win1.res.rewards?.sparks).toBe(towerFloorReward(1)); // 22
    expect((await sparksOf(store, "p1")) - before).toBe(22);
    const view = await towerView(store, "p1");
    expect(view.cleared).toBe(1);
    expect(view.nextFloor).toBe(2);
    expect(view.floors[0].cleared).toBe(true);
    expect(view.floors[1].unlocked).toBe(true);
    expect(view.floors[2].unlocked).toBe(false);
    // Повтор пройденного этажа искр не даёт.
    const again = await playWin(store, "p1", "tower-1");
    expect(again.res.rewards).toEqual({ sparks: 0 });
    expect((await sparksOf(store, "p1")) - before).toBe(22);
  });

  test("чекпоинт на 10 этаже: бонус 100 искр один раз, этаж 10 — босс", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await boostTeam(store, "p1");
    await store.run(
      "INSERT INTO tower_progress (player_id, floor, updated_at) VALUES (?1, 9, ?2)",
      "p1",
      Date.now(),
    );
    const before = await sparksOf(store, "p1");
    const win = await playWin(store, "p1", "tower-10");
    expect(win.res.status).toBe("win");
    expect(win.res.rewards).toEqual({ sparks: 40 + 100, firstClear: true, checkpointBonus: 100 });
    expect((await sparksOf(store, "p1")) - before).toBe(140);
    const view = await towerView(store, "p1");
    expect(view.cleared).toBe(10);
    // Повтор 10 этажа бонус не дублирует.
    const again = await playWin(store, "p1", "tower-10");
    expect(again.res.rewards).toEqual({ sparks: 0 });
    expect((await sparksOf(store, "p1")) - before).toBe(140);
  });
});

describe("испытания персонажей", () => {
  test("12 ключевых героинь, у каждой 5 шагов с растущей наградой", () => {
    expect(TRIALS.length).toBe(12);
    for (const t of TRIALS) {
      expect(t.steps.length).toBe(5);
      expect(HEROINES.some((h) => h.id === t.heroineId)).toBe(true);
      expect(t.steps.map((s) => s.sparks)).toEqual([50, 75, 100, 150, 250]);
      expect(["Память", "Логика", "Реакция", "Поиск"]).toContain(t.theme);
    }
    expect(getTrial("nobody")).toBeUndefined();
  });

  test("цепочка raiden: победа → шаг 1, без потерь → шаг 2, босс → шаг 3, сложный → шаг 4, башня → шаг 5", async () => {
    const store = makeStore();
    await seedPlayer(store);
    // Шаг 1: любая победа с Райдэн в отряде.
    await playWin(store, "p1", "ch1-1");
    let view = await trialsView(store, "p1");
    let raiden = view.trials.find((t) => t.heroineId === "raiden")!;
    expect(raiden.steps[0].progress).toBe(1);
    expect(raiden.steps[0].unlocked).toBe(true);
    expect(raiden.steps[1].unlocked).toBe(false);
    // Вторая героиня из того же отряда (ganyu) тоже получила шаг 1.
    expect(view.trials.find((t) => t.heroineId === "ganyu")!.steps[0].progress).toBe(1);

    // Нельзя забрать шаг 2, пока не закрыт шаг 1.
    await expect(claimTrial(store, "p1", "raiden", 2)).rejects.toThrow("Сначала закрой предыдущий шаг");
    const before = await sparksOf(store, "p1");
    const c1 = await claimTrial(store, "p1", "raiden", 1);
    expect(c1.sparks).toBe(50);
    expect((await sparksOf(store, "p1")) - before).toBe(50);
    await expect(claimTrial(store, "p1", "raiden", 1)).rejects.toThrow("Награда уже забрана");
    await expect(claimTrial(store, "p1", "nobody", 1)).rejects.toThrow("Испытание не найдено");

    // Шаг 2: победа без потерь (все три героини живы).
    await playWin(store, "p1", "ch1-1");
    view = await trialsView(store, "p1");
    raiden = view.trials.find((t) => t.heroineId === "raiden")!;
    expect(raiden.steps[1].progress).toBe(1);
    expect(raiden.steps[1].unlocked).toBe(true);
    await claimTrial(store, "p1", "raiden", 2);

    // Дальше — прокачанным отрядом.
    await boostTeam(store, "p1");
    // Шаг 3: победа над боссом (ch1-6, Гость без лица).
    const bossWin = await playWin(store, "p1", "ch1-6");
    expect(bossWin.res.status).toBe("win");
    await claimTrial(store, "p1", "raiden", 3);

    // Шаг 4: победа на сложном уровне (ch1-1 hard).
    const hardWin = await playWin(store, "p1", "ch1-1", "hard");
    expect(hardWin.res.status).toBe("win");
    await claimTrial(store, "p1", "raiden", 4);

    // Шаг 5: 3 этажа башни с Райдэн.
    for (const f of [1, 2, 3]) {
      const w = await playWin(store, "p1", `tower-${f}`);
      expect(w.res.status).toBe("win");
    }
    view = await trialsView(store, "p1");
    raiden = view.trials.find((t) => t.heroineId === "raiden")!;
    expect(raiden.steps[4].progress).toBe(3);
    const c5 = await claimTrial(store, "p1", "raiden", 5);
    expect(c5.sparks).toBe(250);
    view = await trialsView(store, "p1");
    expect(view.trials.find((t) => t.heroineId === "raiden")!.done).toBe(true);
  });
});
