// Баланс прогрессии (итерация 2). Числа v1: правка — только через задачу баланса (2.6).
// Кривые задокументированы в content/balance.md.

export const MAX_LEVEL = 10;
export const MAX_RANK = 5;

// За каждый уровень +6% к hp/atk/def; spd/crit/res не растут (порядок ходов и шанс
// крита не должны ломать «Числа v1» боя).
const LEVEL_STAT_STEP = 0.06;
// За каждую звезду (ранг) +8% к тем же статам.
const RANK_STAT_STEP = 0.08;

export function levelStatMul(level: number): number {
  return 1 + LEVEL_STAT_STEP * (Math.min(Math.max(level, 1), MAX_LEVEL) - 1);
}

export function rankStatMul(rank: number): number {
  return 1 + RANK_STAT_STEP * (Math.min(Math.max(rank, 1), MAX_RANK) - 1);
}

// XP, чтобы подняться с уровня `level` на следующий: 20 × level (1→2 = 20, 9→10 = 180).
export function xpForLevel(level: number): number {
  return 20 * Math.min(Math.max(level, 1), MAX_LEVEL - 1);
}

// XP за победу на этапе главы `chapter` одной выжившей карточке.
export function xpPerWin(chapter: number): number {
  return 12 + 3 * Math.max(1, chapter);
}

// Копий-экземпляров нужно списать, чтобы поднять ранг до N (merge, задача 2.2).
export const COPIES_FOR_RANK: Record<number, number> = { 2: 2, 3: 4, 4: 8, 5: 16 };

/* ── задания и XP аккаунта (задача 2.5) ───────────────────── */

// Дневные задания: цель за день и награда (искры, XP аккаунта).
export interface QuestDef {
  id: string;
  title: string;
  goal: number;
  sparks: number;
  xp: number;
}

export const DAILY_QUESTS: QuestDef[] = [
  { id: "chest", title: "Открыть шкатулку", goal: 1, sparks: 30, xp: 20 },
  { id: "battle", title: "Провести бой", goal: 1, sparks: 30, xp: 20 },
  { id: "win", title: "Победить в бою", goal: 1, sparks: 50, xp: 40 },
  { id: "manifest", title: "Проявить туман", goal: 1, sparks: 30, xp: 20 },
  { id: "dismantle", title: "Разобрать копию на пигмент", goal: 1, sparks: 20, xp: 10 },
];

// XP аккаунта до следующего уровня: 50 × level^1.4.
export function accountXpForLevel(level: number): number {
  return Math.round(50 * Math.pow(Math.max(1, level), 1.4));
}

import type { Stats } from "../server/battle-engine";

export function statsWithProgress(stats: Stats, level: number, rank: number): Stats {
  const m = levelStatMul(level) * rankStatMul(rank);
  return {
    hp: Math.round(stats.hp * m),
    atk: Math.round(stats.atk * m),
    def: Math.round(stats.def * m),
    spd: stats.spd,
    crit: stats.crit,
    res: stats.res,
  };
}
