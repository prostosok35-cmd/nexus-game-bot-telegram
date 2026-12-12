import { describe, expect, test } from "bun:test";
import { CHAPTERS, getStage } from "./chapters";
import { ENEMY_DEFS } from "./enemies";

describe("глава 1", () => {
  test("ровно 6 этапов, ids уникальны", () => {
    const ch1 = CHAPTERS[0];
    expect(ch1.stages.length).toBe(6);
    expect(new Set(ch1.stages.map((s) => s.id)).size).toBe(6);
  });

  test("getStage находит этап и не находит чужое", () => {
    expect(getStage("ch1-1")?.chapter).toBe(1);
    expect(getStage("nope")).toBeUndefined();
  });

  test("все enemyIds существуют", () => {
    for (const stage of CHAPTERS[0].stages) {
      for (const eid of stage.enemyIds) {
        expect(ENEMY_DEFS[eid]).toBeDefined();
      }
    }
  });

  test("этап 6 — босс с active2", () => {
    const bossIds = CHAPTERS[0].stages[5].enemyIds.filter((id) => ENEMY_DEFS[id].kind === "boss");
    expect(bossIds.length).toBe(1);
    expect(ENEMY_DEFS[bossIds[0]].active2).toBeDefined();
  });

  test("награды: 40 + 10×i для этапов 1–5, 150 у босса", () => {
    const stages = CHAPTERS[0].stages;
    for (let i = 0; i < 5; i++) expect(stages[i].reward).toBe(40 + 10 * (i + 1));
    expect(stages[5].reward).toBe(150);
  });

  test("враги покрывают 4 типа: normal, guard, support, elite", () => {
    const kinds = new Set(Object.values(ENEMY_DEFS).map((e) => e.kind));
    for (const k of ["normal", "guard", "support", "elite"]) expect(kinds.has(k as never)).toBe(true);
  });
});
