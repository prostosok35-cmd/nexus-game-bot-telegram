// Главы PvE (итерация 3): глава 1 — числа v1, главы 2–4 — сюжет и механики боссов.
// В каждой главе 6 этапов: 1–4 обычные, 5 элита, 6 босс с уникальной механикой.
import { CHAPTER_REWARDS } from "./balance";
import { ENEMY_DEFS, type EnemyDef } from "./enemies";

export interface StageDef {
  id: string;
  chapter: number;
  index: number;
  title: string;
  enemyIds: string[];
  reward: number;
}

export interface ChapterDef {
  id: string;
  title: string;
  stages: StageDef[];
}

function stage(chapter: number, index: number, title: string, enemyIds: string[]): StageDef {
  return {
    id: `ch${chapter}-${index}`,
    chapter,
    index,
    title,
    enemyIds,
    reward: CHAPTER_REWARDS[chapter][index - 1],
  };
}

export const CHAPTERS: ChapterDef[] = [
  {
    id: "ch1",
    title: "Глава 1. Ночь, которая смотрит",
    stages: [
      { id: "ch1-1", chapter: 1, index: 1, title: "Первые тени", enemyIds: ["e-shadow", "e-whisper"], reward: 50 },
      { id: "ch1-2", chapter: 1, index: 2, title: "Шёпоты в подворотнях", enemyIds: ["e-echo", "e-moth", "e-whisper"], reward: 60 },
      { id: "ch1-3", chapter: 1, index: 3, title: "Страж витража", enemyIds: ["e-bulwark", "e-shadow", "e-echo"], reward: 70 },
      { id: "ch1-4", chapter: 1, index: 4, title: "Хор без голоса", enemyIds: ["e-choir", "e-moth", "e-lantern"], reward: 80 },
      { id: "ch1-5", chapter: 1, index: 5, title: "Элитный силуэт", enemyIds: ["e-faceless", "e-ash", "e-lantern"], reward: 90 },
      { id: "ch1-6", chapter: 1, index: 6, title: "Гость без лица", enemyIds: ["e-guest"], reward: 150 },
    ],
  },
  {
    id: "ch2",
    title: "Глава 2. Город фонарей",
    stages: [
      stage(2, 1, "Огни на воде", ["e-shinobi", "e-kitsune"]),
      stage(2, 2, "Ночной рынок", ["e-shinobi", "e-oni", "e-kitsune"]),
      stage(2, 3, "Молитва в храме", ["e-miko", "e-shinobi", "e-kitsune"]),
      stage(2, 4, "Они у ворот", ["e-oni", "e-kitsune", "e-miko"]),
      stage(2, 5, "Кукольный мечник", ["e-kage", "e-shinobi", "e-miko"]),
      stage(2, 6, "Кукольная жрица", ["e-priestess"]),
    ],
  },
  {
    id: "ch3",
    title: "Глава 3. Пустоши Зет",
    stages: [
      stage(3, 1, "Пыльный тракт", ["e-runner", "e-hound"]),
      stage(3, 2, "Засада у моста", ["e-hound", "e-brute", "e-runner"]),
      stage(3, 3, "Мастерская кукол", ["e-doll", "e-runner", "e-brute"]),
      stage(3, 4, "Перекрёсток", ["e-runner", "e-hound", "e-doll"]),
      stage(3, 5, "Возвращенец", ["e-returner", "e-brute", "e-doll"]),
      stage(3, 6, "Цезарь пустошей", ["e-caesar"]),
    ],
  },
  {
    id: "ch4",
    title: "Глава 4. Бездна памяти",
    stages: [
      stage(4, 1, "Край памяти", ["e-shade", "e-chain"]),
      stage(4, 2, "Цепи на дне", ["e-chain", "e-ghost", "e-shade"]),
      stage(4, 3, "Сосуды", ["e-vessel", "e-shade", "e-ghost"]),
      stage(4, 4, "Хор бездны", ["e-ghost", "e-chain", "e-vessel"]),
      stage(4, 5, "Арбитр бездны", ["e-arbiter", "e-shade", "e-vessel"]),
      stage(4, 6, "Макима, хозяйка цепей", ["e-makima"]),
    ],
  },
];

export function getStage(stageId: string): StageDef | undefined {
  for (const ch of CHAPTERS) {
    const stage = ch.stages.find((s) => s.id === stageId);
    if (stage) return stage;
  }
  return undefined;
}

// Спецификации юнитов из списка id с общим множителем статов (сложность, башня).
// Множатся только hp/atk/def: spd/crit/res не трогаем (числа v1 боя).
export function enemySpecsFromIds(ids: string[], statMul = 1): UnitSpec[] {
  const specs: UnitSpec[] = [];
  for (const id of ids) {
    const def: EnemyDef = ENEMY_DEFS[id];
    if (!def) throw new Error(`Враг не найден: ${id}`);
    const stats =
      statMul === 1
        ? def.stats
        : {
            ...def.stats,
            hp: Math.round(def.stats.hp * statMul),
            atk: Math.round(def.stats.atk * statMul),
            def: Math.round(def.stats.def * statMul),
          };
    specs.push({
      uid: id,
      name: def.name,
      side: "enemy",
      kind: def.kind,
      stats,
      basic: def.basic,
      active: def.active,
      active2: def.active2,
      active3: def.active3,
      phase3At: def.phase3At,
    });
  }
  return specs;
}

// Спецификации юнитов этапа для боевого движка (uid = enemyId — в бою враги уникальны).
export function enemySpecsFor(stage: StageDef, statMul = 1): UnitSpec[] {
  return enemySpecsFromIds(stage.enemyIds, statMul);
}

import type { UnitSpec } from "../server/battle-engine";
