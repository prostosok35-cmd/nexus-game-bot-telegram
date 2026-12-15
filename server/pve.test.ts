// Тесты контента PvE (итерация 3): главы 2–4, враги, скиллы, масштабирование статов.
import { describe, expect, test } from "bun:test";
import { CHAPTERS, enemySpecsFor, enemySpecsFromIds, getStage } from "../content/chapters";
import { ENEMY_DEFS } from "../content/enemies";
import { DIFFICULTIES, CHAPTER_REWARDS, DAILY_FARM_LIMIT } from "../content/balance";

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
