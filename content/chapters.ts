// Глава 1 PvE: 6 этапов, враги 4 типов + босс с двумя фазами.
// Награды первого прохождения — числа v1 (40 + 10×i, босс 150).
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
];

export function getStage(stageId: string): StageDef | undefined {
  for (const ch of CHAPTERS) {
    const stage = ch.stages.find((s) => s.id === stageId);
    if (stage) return stage;
  }
  return undefined;
}

// Спецификации юнитов этапа для боевого движка (uid = enemyId — в бою враги уникальны).
export function enemySpecsFor(stage: StageDef): UnitSpec[] {
  const specs: UnitSpec[] = [];
  for (const id of stage.enemyIds) {
    const def: EnemyDef = ENEMY_DEFS[id];
    if (!def) throw new Error(`Враг не найден: ${id}`);
    specs.push({ uid: id, name: def.name, side: "enemy", kind: def.kind, stats: def.stats, basic: def.basic, active: def.active, active2: def.active2 });
  }
  return specs;
}
