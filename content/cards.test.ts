import { describe, expect, test } from "bun:test";
import { CARDS } from "../server/content";
import { CARD_DEFS, ROLES, getCardDef } from "./cards";

describe("карточки v2", () => {
  test("у каждой карточки из CARDS есть ровно один CardDef", () => {
    expect(CARD_DEFS.length).toBe(CARDS.length);
    for (const card of CARDS) {
      const defs = CARD_DEFS.filter((d) => d.cardId === card.id);
      expect(defs.length).toBe(1);
    }
  });

  test("id уникальны", () => {
    expect(new Set(CARD_DEFS.map((d) => d.id)).size).toBe(CARD_DEFS.length);
  });

  test("getCardDef находит по cardId и не находит чужое", () => {
    expect(getCardDef(CARDS[0].id)?.cardId).toBe(CARDS[0].id);
    expect(getCardDef("no-such-card")).toBeUndefined();
  });

  test("роли из шести допустимых", () => {
    expect(ROLES.length).toBe(6);
    for (const d of CARD_DEFS) expect(ROLES).toContain(d.role);
  });

  test("статы в пределах редкости", () => {
    for (const d of CARD_DEFS) {
      expect(d.stats.hp).toBeGreaterThanOrEqual(800);
      expect(d.stats.hp).toBeLessThanOrEqual(2200);
      expect(d.stats.atk).toBeGreaterThanOrEqual(60);
      expect(d.stats.atk).toBeLessThanOrEqual(210);
      expect(d.stats.def).toBeGreaterThanOrEqual(40);
      expect(d.stats.def).toBeLessThanOrEqual(120);
      expect(d.stats.spd).toBeGreaterThanOrEqual(80);
      expect(d.stats.spd).toBeLessThanOrEqual(130);
      expect(d.stats.crit).toBeGreaterThanOrEqual(5);
      expect(d.stats.crit).toBeLessThanOrEqual(25);
      expect(d.stats.res).toBeGreaterThanOrEqual(5);
      expect(d.stats.res).toBeLessThanOrEqual(15);
    }
  });

  test("эпический снайпер: crit 20 (10×2), hp 1093 (1150×0.95)", () => {
    const epic = CARDS.find((c) => c.rarity === "epic" && getCardDef(c.id)?.role === "sniper");
    expect(epic).toBeDefined();
    const stats = getCardDef(epic!.id)!.stats;
    expect(stats.crit).toBe(20);
    expect(stats.hp).toBe(Math.round(1150 * 0.95));
  });
});
