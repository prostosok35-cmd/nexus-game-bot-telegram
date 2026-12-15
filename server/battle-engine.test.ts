import { describe, expect, test } from "bun:test";
import {
  applyAction,
  startBattle,
  BattleRuleError,
  synergyStatsMul,
  type EngineState,
  type SkillDef,
  type UnitSpec,
} from "./battle-engine";

function skill(kind: SkillDef["kind"], power = 1, cost = 0): SkillDef {
  return { id: `s-${kind}-${power}-${cost}`, name: kind, kind, power, cost };
}

function hero(uid: string, over: Partial<UnitSpec["stats"]> = {}): UnitSpec {
  return {
    uid,
    name: uid,
    side: "team",
    kind: "hero",
    stats: { hp: 1200, atk: 130, def: 50, spd: 100, crit: 0, res: 10, ...over },
    basic: skill("damage", 1),
    active: skill("damage", 1.8, 50),
  };
}

function enemy(uid: string, over: Partial<UnitSpec["stats"]> = {}, kind: UnitSpec["kind"] = "normal"): UnitSpec {
  return {
    uid,
    name: uid,
    side: "enemy",
    kind,
    stats: { hp: 700, atk: 85, def: 50, spd: 100, crit: 0, res: 10, ...over },
    basic: skill("damage", 1),
    active: skill("damage", 1.5, 50),
    ...(kind === "boss" ? { active2: skill("damage", 2.4, 50) } : {}),
  };
}

function u(state: EngineState, uid: string) {
  return state.units.find((x) => x.uid === uid)!;
}

/** Автопилот: враг ходит сам (unitIdx/targetIdx игнорируются), команда бьёт первого живого врага активкой при энергии. */
function autoStep(s: EngineState) {
  const actor = u(s, s.order[s.cursor]);
  if (actor.side === "enemy") {
    return applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor });
  }
  const foeIdx = s.order.findIndex((uid) => {
    const x = u(s, uid);
    return x.side === "enemy" && x.alive;
  });
  return applyAction(s, { type: actor.energy >= 50 ? "ability" : "basic", unitIdx: s.cursor, targetIdx: foeIdx });
}

function autoPlay(s: EngineState, maxSteps: number): EngineState {
  for (let i = 0; i < maxSteps && s.status === "active"; i++) {
    s = autoStep(s).state;
  }
  return s;
}

describe("боевой движок", () => {
  test("детерминизм: одинаковый seed → одинаковый лог, состояние JSON-сериализуемо", () => {
    const cfg = {
      seed: 42,
      team: [hero("a"), hero("b", { spd: 95 }), hero("c", { spd: 90 })],
      enemies: [enemy("e1"), enemy("e2", { spd: 95 }), enemy("e3", { spd: 90 })],
    };
    let s1 = startBattle(cfg);
    let s2 = startBattle(cfg);
    const log1: string[] = [];
    const log2: string[] = [];
    for (let i = 0; i < 60 && s1.status === "active"; i++) {
      s1 = autoStep(s1).state;
      s2 = autoStep(s2).state;
      log1.push(JSON.stringify(s1));
      log2.push(JSON.stringify(s2));
    }
    expect(log1).toEqual(log2);
    expect(log1.length).toBeGreaterThan(0);
    // Состояние без потерь переживает JSON (хранение в D1).
    expect(JSON.parse(JSON.stringify(s1))).toEqual(s1);
  });

  test("сильная команда побивает одного врага → win", () => {
    const s = autoPlay(
      startBattle({
        seed: 7,
        team: [hero("a", { atk: 300 }), hero("b", { spd: 99 }), hero("c", { spd: 98 })],
        enemies: [enemy("e1")],
      }),
      30,
    );
    expect(s.status).toBe("win");
    expect(u(s, "e1").hp).toBe(0);
    expect(u(s, "e1").alive).toBe(false);
  });

  test("слабая команда против босса → lose", () => {
    const s = autoPlay(
      startBattle({
        seed: 7,
        team: [hero("a", { hp: 900, atk: 60 }), hero("b", { hp: 900, atk: 60, spd: 99 }), hero("c", { hp: 900, atk: 60, spd: 98 })],
        enemies: [enemy("boss", { hp: 3200, atk: 150 }, "boss")],
      }),
      200,
    );
    expect(s.status).toBe("lose");
    expect(u(s, "boss").alive).toBe(true);
  });

  test("способность при энергии ниже цены → BattleRuleError", () => {
    let s = startBattle({ seed: 1, team: [hero("a")], enemies: [enemy("e1")] });
    s = applyAction(s, { type: "ability", unitIdx: 0, targetIdx: 1 }).state; // энергия 50 → 0, затем +25
    s = applyAction(s, { type: "basic", unitIdx: 0, targetIdx: 0 }).state; // ход врага (автомат)
    expect(u(s, "a").energy).toBeLessThan(50);
    expect(() => applyAction(s, { type: "ability", unitIdx: 0, targetIdx: 1 })).toThrow(BattleRuleError);
  });

  test("unitIdx чужого юнита → BattleRuleError", () => {
    const s = startBattle({ seed: 1, team: [hero("a")], enemies: [enemy("e1")] });
    const enemyOrderIdx = s.order.findIndex((uid) => u(s, uid).side === "enemy");
    expect(() => applyAction(s, { type: "basic", unitIdx: enemyOrderIdx, targetIdx: 1 })).toThrow(BattleRuleError);
  });

  test("атака мёртвой цели → BattleRuleError", () => {
    let s = startBattle({
      seed: 3,
      team: [hero("a", { atk: 500 }), hero("b", { spd: 99 })],
      enemies: [enemy("e1"), enemy("e2", { spd: 60 })],
    });
    for (let i = 0; i < 20 && u(s, "e1").alive && s.status === "active"; i++) {
      const actor = u(s, s.order[s.cursor]);
      if (actor.side === "team") {
        s = applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.order.indexOf("e1") }).state;
      } else {
        s = applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor }).state;
      }
    }
    expect(u(s, "e1").alive).toBe(false);
    const bIdx = s.order.indexOf("b");
    expect(() => applyAction(s, { type: "basic", unitIdx: bIdx, targetIdx: s.order.indexOf("e1") })).toThrow(BattleRuleError);
  });

  test("провокация: враг бьёт провоцирующего, а не минимального по hp", () => {
    const tauntHero: UnitSpec = { ...hero("g", { hp: 2000, atk: 90 }), active: skill("taunt", 0, 50) };
    let s = startBattle({ seed: 5, team: [tauntHero, hero("a", { hp: 100, spd: 40 })], enemies: [enemy("e1", { spd: 200 })] });
    s = applyAction(s, { type: "basic", unitIdx: 0, targetIdx: 0 }).state; // ход e1 (автомат, до провокации)
    s = applyAction(s, { type: "ability", unitIdx: s.order.indexOf("g"), targetIdx: s.order.indexOf("e1") }).state; // g ставит провокацию
    s = applyAction(s, { type: "basic", unitIdx: s.order.indexOf("a"), targetIdx: s.order.indexOf("e1") }).state; // ход a
    s = applyAction(s, { type: "basic", unitIdx: 0, targetIdx: 0 }).state; // ход e1 (автомат)
    expect(u(s, "g").hp).toBeLessThan(2000);
  });

  test("босс при hp ≤ 50%: событие phase и дальше active2", () => {
    let s = startBattle({
      seed: 11,
      team: [hero("a", { atk: 300, spd: 200 })],
      enemies: [enemy("boss", { hp: 1000, atk: 100 }, "boss")],
    });
    // Удары героя по 200 (atk 300, def 50); фаза на третьем ударе (hp 400 ≤ 500).
    let phaseEvents: { t: string }[] = [];
    for (let i = 0; i < 6 && phaseEvents.length === 0 && s.status === "active"; i++) {
      const actor = u(s, s.order[s.cursor]);
      const r =
        actor.side === "team"
          ? applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.order.indexOf("boss") })
          : applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor });
      s = r.state;
      phaseEvents = r.events.filter((e) => e.t === "phase");
    }
    expect(phaseEvents.length).toBe(1);
    expect(u(s, "boss").phase).toBe(2);
    expect(u(s, "boss").hp).toBeLessThanOrEqual(500);
    // Следующий автоход босса бьёт active2 (power 2.4): заметно сильнее базового (~67).
    const bossTurn = applyAction(s, { type: "basic", unitIdx: 0, targetIdx: 0 });
    const dmg = bossTurn.events.find((e) => e.t === "damage" && e.target === "a");
    expect(dmg?.amount).toBeGreaterThan(100);
  });

  test("синергии: 2 одной роли +8% ATK, 3 одной роли +15% ATK +5% HP, 3 одной серии +10% ATK, 2 общего тега +5% HP", () => {
    const mk = (role: string, series: string, tags: string[]) => ({ role, series, tags });
    // 2 striker → ATK ×1.08 у обоих striker; HP без изменений.
    let m = synergyStatsMul([mk("striker", "genshin", []), mk("striker", "genshin", []), mk("guard", "hsr", [])]);
    expect(m.atk).toBeCloseTo(1.08);
    expect(m.hp).toBeCloseTo(1);

    // 3 striker → ATK ×1.15 + HP ×1.05.
    m = synergyStatsMul([mk("striker", "genshin", []), mk("striker", "hsr", []), mk("striker", "zzz", [])]);
    expect(m.atk).toBeCloseTo(1.15);
    expect(m.hp).toBeCloseTo(1.05);

    // 3 одной серии → ATK ×1.10 суммируется с ролевой.
    m = synergyStatsMul([mk("striker", "genshin", []), mk("striker", "genshin", []), mk("striker", "genshin", [])]);
    expect(m.atk).toBeCloseTo(1.25);
    expect(m.hp).toBeCloseTo(1.05);

    // 2 общего тега → HP +5% (роли разные, чтобы не мешать ролевую синергию).
    m = synergyStatsMul([mk("guard", "hsr", ["moon", "rain"]), mk("sniper", "zzz", ["moon", "rain"]), mk("support", "anime", ["ink"])]);
    expect(m.hp).toBeCloseTo(1.05);
    expect(m.atk).toBeCloseTo(1);
  });

  test("синергии в бою: команда с синергией бьёт ровно по формуле", () => {
    // Герой: atk 130, враг def 50 → max(1, round(130*100/150)) = 87.
    const noSyn = startBattle({
      seed: 9,
      team: [hero("a"), hero("b")],
      enemies: [enemy("e1")],
    });
    const dmgPlain = applyAction(noSyn, { type: "basic", unitIdx: noSyn.order.indexOf("a"), targetIdx: noSyn.order.indexOf("e1") });
    // Два striker с синергией ×1.08 ATK: round(130*1.08)=140 → round(140*100/150) = 93.
    const syn = startBattle({
      seed: 9,
      team: [hero("a"), hero("b")],
      enemies: [enemy("e1")],
      synergy: { atk: 1.08, hp: 1 },
    });
    const dmgSyn = applyAction(syn, { type: "basic", unitIdx: syn.order.indexOf("a"), targetIdx: syn.order.indexOf("e1") });
    const d1 = dmgPlain.events.find((e) => e.t === "damage" && e.target === "e1");
    const d2 = dmgSyn.events.find((e) => e.t === "damage" && e.target === "e1");
    expect(d1?.amount).toBe(87);
    expect(d2?.amount).toBe(93);
  });

  test("синергия +5% HP даёт maxHp = round(hp*1.05)", () => {
    const s = startBattle({
      seed: 9,
      team: [hero("a"), hero("b", { spd: 90 })],
      enemies: [enemy("e1")],
      synergy: { atk: 1, hp: 1.05 },
    });
    expect(u(s, "a").maxHp).toBe(Math.round(1200 * 1.05));
  });

  test("оглушение: враг пропускает следующий ход и получает событие stun", () => {
    const stunner: UnitSpec = { ...hero("c", { spd: 200 }), active: skill("stun", 0, 50) };
    let s = startBattle({ seed: 3, team: [stunner, hero("a", { spd: 90, hp: 1200 })], enemies: [enemy("e1", { spd: 150 })] });
    s = applyAction(s, { type: "ability", unitIdx: s.order.indexOf("c"), targetIdx: s.order.indexOf("e1") }).state;
    expect(u(s, "e1").stunTurns).toBe(1);
    const skip = applyAction(s, { type: "basic", unitIdx: s.order.indexOf("e1"), targetIdx: s.order.indexOf("e1") });
    s = skip.state;
    expect(skip.events.some((e) => e.t === "stun" && e.uid === "e1")).toBe(true);
    expect(skip.events.some((e) => e.t === "damage" && e.target === "a")).toBe(false);
    expect(u(s, "e1").stunTurns).toBe(0);
  });

  test("контроль: очарованная героиня пропускает ход", () => {
    const charmer: UnitSpec = {
      ...enemy("boss", { hp: 3000, atk: 100, spd: 200 }, "boss"),
      active: skill("charm", 0, 50),
    };
    const s = startBattle({ seed: 4, team: [hero("a", { spd: 100 })], enemies: [charmer] });
    const r = applyAction(s, { type: "basic", unitIdx: 0, targetIdx: 0 });
    expect(u(r.state, "a").charmTurns).toBe(1);
    const before = u(r.state, "boss").hp;
    const skip = applyAction(r.state, { type: "ability", unitIdx: r.state.order.indexOf("a"), targetIdx: r.state.order.indexOf("boss") });
    expect(skip.events.some((e) => e.t === "charm" && e.uid === "a")).toBe(true);
    expect(u(skip.state, "boss").hp).toBe(before);
    expect(u(skip.state, "a").charmTurns).toBe(0);
  });

  test("damageAll: босс бьёт по всем героиням сразу", () => {
    const mage: UnitSpec = { ...enemy("boss", { atk: 100, spd: 200 }, "boss"), active: skill("damageAll", 1, 50) };
    const s0 = startBattle({ seed: 6, team: [hero("a", { spd: 100 }), hero("b", { spd: 90 })], enemies: [mage] });
    const r = applyAction(s0, { type: "basic", unitIdx: 0, targetIdx: 0 });
    const targets = r.events.filter((e) => e.t === "damage").map((e) => e.target).sort();
    expect(targets).toEqual(["a", "b"]);
  });

  test("healAll: враг лечит всех раненых союзников", () => {
    const healer: UnitSpec = {
      ...enemy("e0", { hp: 900, atk: 100, spd: 200 }, "boss"),
      active: skill("healAll", 1, 50),
    };
    const s0 = startBattle({ seed: 7, team: [hero("a", { atk: 300, spd: 300 })], enemies: [healer, enemy("e1", { hp: 250, spd: 90 })] });
    const s = applyAction(s0, { type: "basic", unitIdx: s0.order.indexOf("a"), targetIdx: s0.order.indexOf("e1") }).state;
    expect(u(s, "e1").hp).toBeLessThan(250 * 0.6);
    const bossTurn = applyAction(s, { type: "basic", unitIdx: 0, targetIdx: 0 });
    expect(bossTurn.events.some((e) => e.t === "heal" && e.target === "e1")).toBe(true);
    expect(u(bossTurn.state, "e1").hp).toBeGreaterThan(50);
  });

  test("финальный босс: третья фаза при hp ≤ 25% и active3", () => {
    const finalBoss: UnitSpec = {
      ...enemy("boss", { hp: 1000, atk: 100, spd: 100 }, "boss"),
      active2: skill("damage", 2.4, 50),
      active3: skill("damage", 3.2, 50),
      phase3At: 0.25,
    };
    let s = startBattle({ seed: 12, team: [hero("a", { atk: 400, spd: 200, hp: 5000 })], enemies: [finalBoss] });
    for (let i = 0; i < 8 && u(s, "boss").phase < 3; i++) {
      const actor = u(s, s.order[s.cursor]);
      const r =
        actor.side === "team"
          ? applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.order.indexOf("boss") })
          : applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor });
      s = r.state;
    }
    expect(u(s, "boss").phase).toBe(3);
  });

  test("элита с active2 копит энергию и бьёт усиленным ударом (cost 75)", () => {
    const elite: UnitSpec = {
      ...enemy("e1", { hp: 5000, atk: 100, spd: 200 }, "elite"),
      active: skill("damage", 1.1, 50),
      active2: skill("damage", 2.2, 75),
    };
    let s = startBattle({ seed: 21, team: [hero("a", { spd: 50, hp: 5000, def: 0 })], enemies: [elite] });
    const dmg: number[] = [];
    for (let i = 0; i < 5 && s.status === "active"; i++) {
      const actor = u(s, s.order[s.cursor]);
      const r =
        actor.side === "team"
          ? applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.order.indexOf("e1") })
          : applyAction(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor });
      const hit = r.events.find((e) => e.t === "damage" && e.target === "a");
      if (hit?.amount) dmg.push(hit.amount);
      s = r.state;
    }
    // Базовая атака: round(100*100/100) = 100 (энергия 50 < 75);
    // затем active2 (×2.2) с резистом 10: round(220 × 0.95) = 209.
    expect(dmg[0]).toBe(100);
    expect(dmg[1]).toBe(209);
  });
});
