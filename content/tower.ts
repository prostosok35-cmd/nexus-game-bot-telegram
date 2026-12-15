// Башня испытаний (итерация 3, задача 4.3): 50 этажей, каждый 5-й — элита или босс,
// чекпоинт каждые 10 этажей. Враги — шаблоны ENEMY_DEFS с множителем статов от этажа.
import { enemySpecsFromIds } from "./enemies";
import {
  TOWER_CHECKPOINT_EVERY,
  TOWER_FLOORS,
  towerCheckpointBonus,
  towerFloorReward,
  towerStatMul,
} from "./balance";
import type { UnitSpec } from "../server/battle-engine";

export const TOWER_PREFIX = "tower-";

export interface TowerFloorDef {
  id: string;
  floor: number;
  title: string;
  enemyIds: string[];
  statMul: number;
  reward: number;
  checkpointBonus: number;
}

// Пул обычных врагов по ярусам (по 9 этажей): тени ночи → город фонарей →
// пустоши → бездна → смешанные составы.
const POOLS: string[][] = [
  ["e-shadow", "e-whisper", "e-echo", "e-moth", "e-lantern"],
  ["e-shinobi", "e-kitsune", "e-oni", "e-miko"],
  ["e-runner", "e-hound", "e-brute", "e-doll"],
  ["e-shade", "e-chain", "e-vessel", "e-ghost"],
  ["e-shade", "e-ghost", "e-brute", "e-vessel", "e-chain"],
];

// Каждый 5-й этаж — элита (не кратный 10), каждый 10-й — босс.
const ELITES: Record<number, string[]> = {
  5: ["e-kage", "e-shinobi"],
  15: ["e-returner", "e-brute"],
  25: ["e-arbiter", "e-shade"],
  35: ["e-arbiter", "e-ghost"],
  45: ["e-arbiter", "e-vessel"],
};

const BOSSES: Record<number, string> = {
  10: "e-priestess",
  20: "e-caesar",
  30: "e-priestess",
  40: "e-caesar",
  50: "e-makima",
};

export function towerFloor(floor: number): TowerFloorDef | undefined {
  if (!Number.isInteger(floor) || floor < 1 || floor > TOWER_FLOORS) return undefined;
  let enemyIds: string[];
  let title: string;
  if (BOSSES[floor]) {
    enemyIds = [BOSSES[floor]];
    title = `Босс башни: этаж ${floor}`;
  } else if (ELITES[floor]) {
    enemyIds = ELITES[floor];
    title = `Элита башни: этаж ${floor}`;
  } else {
    const tier = Math.min(POOLS.length - 1, Math.floor((floor - 1) / 9));
    const pool = POOLS[tier];
    const count = floor % 3 === 0 ? 3 : 2;
    enemyIds = Array.from({ length: count }, (_, i) => pool[(floor + i) % pool.length]);
    title = `Этаж ${floor}`;
  }
  return {
    id: `${TOWER_PREFIX}${floor}`,
    floor,
    title,
    enemyIds,
    statMul: towerStatMul(floor),
    reward: towerFloorReward(floor),
    checkpointBonus: towerCheckpointBonus(floor),
  };
}

export function getTowerStage(stageId: string): TowerFloorDef | undefined {
  if (!stageId.startsWith(TOWER_PREFIX)) return undefined;
  const n = Number(stageId.slice(TOWER_PREFIX.length));
  return towerFloor(n);
}

export function towerFloors(): TowerFloorDef[] {
  const list: TowerFloorDef[] = [];
  for (let f = 1; f <= TOWER_FLOORS; f++) list.push(towerFloor(f)!);
  return list;
}

export function towerEnemySpecs(def: TowerFloorDef): UnitSpec[] {
  return enemySpecsFromIds(def.enemyIds, def.statMul);
}

export { TOWER_FLOORS, TOWER_CHECKPOINT_EVERY };
