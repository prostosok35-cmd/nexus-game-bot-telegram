// Симуляция баланса (задача 2.6): 1000 боёв командами разной силы на этапах
// главы 1. Цель: ни один ранг не гарантирует 100% побед против слабых врагов,
// сильная команда не проигрывает везде. Скрипт, не тест — запускается руками:
//   bun run tests/sim-battles.ts
import { applyAction, BattleRuleError, startBattle, type UnitSpec, type SkillDef } from "../server/battle-engine";
import { CHAPTERS, enemySpecsFor } from "../content/chapters";
import { getCardDef } from "../content/cards";
import { statsWithProgress } from "../content/balance";

function skill(kind: SkillDef["kind"], power: number, cost: number): SkillDef {
  return { id: `s-${kind}-${power}-${cost}`, name: kind, kind, power, cost };
}

// Герой по cardId с уровнем/рангом (как это делает battle-worker.heroSpec).
function heroSpec(cardId: string, level: number, rank: number): UnitSpec | null {
  const def = getCardDef(cardId);
  if (!def) return null;
  return {
    uid: cardId,
    name: cardId,
    side: "team",
    kind: "hero",
    stats: statsWithProgress(def.stats, level, rank),
    basic: skill("damage", 1, 0),
    active: { ...def.active, cost: 50 },
  };
}

function u(s: ReturnType<typeof startBattle>, uid: string) {
  return s.units.find((x) => x.uid === uid)!;
}

function autoStep(s: ReturnType<typeof startBattle>) {
  const actor = u(s, s.order[s.cursor]);
  if (actor.side === "enemy") {
    return applyActionSafe(s, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor });
  }
  const foeIdx = s.order.findIndex((uid) => {
    const x = u(s, uid);
    return x.side === "enemy" && x.alive;
  });
  return applyActionSafe(s, { type: actor.energy >= 50 ? "ability" : "basic", unitIdx: s.cursor, targetIdx: foeIdx });
}

function applyActionSafe(s: ReturnType<typeof startBattle>, action: Parameters<typeof applyAction>[1]) {
  try {
    return applyAction(s, action);
  } catch (e) {
    if (e instanceof BattleRuleError) return { state: s, events: [] };
    throw e;
  }
}

function autoPlay(s: ReturnType<typeof startBattle>, maxSteps = 120): "win" | "lose" | "timeout" {
  for (let i = 0; i < maxSteps && s.status === "active"; i++) {
    s = autoStep(s).state;
  }
  return s.status === "active" ? "timeout" : (s.status as "win" | "lose");
}

// Команды: стартовые героини (средняя редкость) и топовые (мифики).
const STARTER = ["yume-1", "asuna-1", "gura-1"];
const MID = ["raiden-1", "ganyu-1", "dehya-1"];
const TOP = ["raiden-1", "feixiao-1", "skirk-1"];

interface Profile {
  label: string;
  team: string[];
  level: number;
  rank: number;
}

const PROFILES: Profile[] = [
  { label: "стартовая L1★1", team: STARTER, level: 1, rank: 1 },
  { label: "стартовая L10★3", team: STARTER, level: 10, rank: 3 },
  { label: "средняя L10★3", team: MID, level: 10, rank: 3 },
  { label: "топ L10★5", team: TOP, level: 10, rank: 5 },
];

const BATTLES_PER_STAGE = 250; // 250 × 4 профиля ≈ 1000 боёв на этап; по всем 6 этапам.

const stageIds = CHAPTERS[0].stages.map((s) => s.id);

let total = 0;
for (const stageId of stageIds) {
  const stage = CHAPTERS[0].stages.find((s) => s.id === stageId)!;
  const enemies = enemySpecsFor(stage);
  console.log(`\n=== ${stageId} (${stage.title}) ===`);
  for (const profile of PROFILES) {
    let wins = 0;
    let losses = 0;
    let timeouts = 0;
    for (let i = 0; i < BATTLES_PER_STAGE; i++) {
      const heroes = profile.team
        .map((cardId) => heroSpec(cardId, profile.level, profile.rank))
        .filter((h): h is UnitSpec => h !== null);
      const s = startBattle({ seed: 1000 + i * 7 + stageIds.indexOf(stageId), team: heroes, enemies });
      const outcome = autoPlay(s);
      total += 1;
      if (outcome === "win") wins += 1;
      else if (outcome === "lose") losses += 1;
      else timeouts += 1;
    }
    const pct = ((wins / BATTLES_PER_STAGE) * 100).toFixed(1);
    console.log(`${profile.label.padEnd(18)} win ${pct}%  (loss ${((losses / BATTLES_PER_STAGE) * 100).toFixed(1)}%, timeout ${((timeouts / BATTLES_PER_STAGE) * 100).toFixed(1)}%)`);
  }
}
console.log(`\nВсего боёв: ${total}`);
