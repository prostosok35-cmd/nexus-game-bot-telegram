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

/* ── PvE: главы 2–4, сложности, фарм, башня, испытания (итерация 3) ── */

// Награда за первое прохождение этапа по номеру главы (искры, обычная сложность).
export const CHAPTER_REWARDS: Record<number, number[]> = {
  1: [50, 60, 70, 80, 90, 150],
  2: [70, 80, 90, 100, 110, 200],
  3: [90, 100, 110, 120, 130, 250],
  4: [110, 120, 130, 140, 150, 300],
};

export type DifficultyId = "normal" | "hard" | "expert" | "master";

export interface DifficultyDef {
  id: DifficultyId;
  title: string;
  order: number;
  enemyMul: number;
  rewardMul: number;
}

// Сложности (GDD 32): статы врагов растут, награда за первое прохождение тоже.
export const DIFFICULTIES: DifficultyDef[] = [
  { id: "normal", title: "Обычный", order: 1, enemyMul: 1, rewardMul: 1 },
  { id: "hard", title: "Сложный", order: 2, enemyMul: 1.35, rewardMul: 1.3 },
  { id: "expert", title: "Эксперт", order: 3, enemyMul: 1.75, rewardMul: 1.7 },
  { id: "master", title: "Мастер", order: 4, enemyMul: 2.25, rewardMul: 2.2 },
];

export function difficultyDef(id: string): DifficultyDef | undefined {
  return DIFFICULTIES.find((d) => d.id === id);
}

// Повтор этапа даёт уменьшенную награду N раз в день (серверная дата).
export const DAILY_FARM_LIMIT = 5;
export const REPEAT_REWARD_MUL = 0.3;
export const REPEAT_REWARD_MIN = 10;

// Башня испытаний: 50 этажей, чекпоинт каждые 10 этажей.
export const TOWER_FLOORS = 50;
export const TOWER_CHECKPOINT_EVERY = 10;
const TOWER_STAT_STEP = 0.05;

// Статы врагов башни растут на 5% за этаж (только hp/atk/def).
export function towerStatMul(floor: number): number {
  return 1 + TOWER_STAT_STEP * (Math.max(1, Math.min(floor, TOWER_FLOORS)) - 1);
}

// Награда за первое прохождение этажа башни: 20 + 2 × этаж искр.
export function towerFloorReward(floor: number): number {
  return 20 + 2 * floor;
}

// Бонус за чекпоинт (10/20/30/40/50): 100 × номер чекпоинта, иначе 0.
export function towerCheckpointBonus(floor: number): number {
  return floor > 0 && floor % TOWER_CHECKPOINT_EVERY === 0 ? 100 * (floor / TOWER_CHECKPOINT_EVERY) : 0;
}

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

/* ── достижения (задача 2.6) ─────────────────────────────── */

// Порог считается по счётчику achievement_counters (wins, merges, maxRank,
// maxLevel, stagesDone, seriesOwned).
export interface AchievementDef {
  id: string;
  title: string;
  metric: "wins" | "merges" | "maxRank" | "maxLevel" | "stagesDone" | "seriesOwned";
  goal: number;
  sparks: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-win", title: "Первая победа", metric: "wins", goal: 1, sparks: 50 },
  { id: "wins-10", title: "10 побед", metric: "wins", goal: 10, sparks: 100 },
  { id: "wins-50", title: "50 побед", metric: "wins", goal: 50, sparks: 300 },
  { id: "merge-10", title: "10 слияний", metric: "merges", goal: 10, sparks: 100 },
  { id: "rank-3", title: "Первая ★3", metric: "maxRank", goal: 3, sparks: 150 },
  { id: "rank-5", title: "Пять звёзд", metric: "maxRank", goal: 5, sparks: 400 },
  { id: "level-10", title: "5 карточек 10 уровня", metric: "maxLevel", goal: 5, sparks: 200 },
  { id: "stages-6", title: "Глава 1 пройдена", metric: "stagesDone", goal: 6, sparks: 300 },
  { id: "series-2", title: "2 серии в альбоме", metric: "seriesOwned", goal: 2, sparks: 150 },
  { id: "series-4", title: "Все серии в альбоме", metric: "seriesOwned", goal: 4, sparks: 500 },
];

/* ── экономика: магазин, эхо, Stars (итерация 4) ─────────── */

// Цена фиксированной карточки в витрине искр по редкости. Мифические не продаются.
export const SHOP_CARD_PRICES: Record<string, number> = {
  common: 180,
  rare: 450,
  epic: 900,
  legendary: 1800,
};

// Сколько карточек в дневной витрине и сколько раз одну позицию можно купить за день.
export const SHOP_DAILY_CARDS = 3;
export const SHOP_DAILY_LIMIT = 1;

// Скидка тематического набора от суммы карточек.
export const BUNDLE_DISCOUNT = 0.85;

// Эхо — валюта архива. Пока (до событий итерации 6) +1 за дневную печать.
export const ECHO_PER_SEAL = 1;
export const ARCHIVE_CARD_PRICE = 5;

// Лунный пропуск за Stars: 28 дней, ежедневно +40 искр и +1 эхо.
export const PASS_DURATION_DAYS = 28;
export const PASS_DAILY_SPARKS = 40;
export const PASS_DAILY_ECHO = 1;

// Серия дневных печатей (итерация 5): награда за рубежи, один пропуск в неделю прощается.
export const STREAK_BONUS: Record<number, number> = { 3: 20, 7: 50, 14: 100, 28: 200 };
export const STREAK_GRACE_DAYS = 7;
export const STREAK_BEST_REWARD = 200;

// Подарок за день рождения героини (один раз в год на героиню).
export const BIRTHDAY_SPARKS = 50;

// Товары за Stars (GDD: только известное содержимое, без случайности).
export const STARS_PRICES: Record<string, number> = {
  pass: 250,
  "portrait-epic": 150,
  "portrait-legendary": 250,
  "portrait-mythic": 400,
  "hall-light": 50,
  "hall-frame": 100,
};

// Базовая цена Stars за одну конкретную карточку (для скидки дня) и размер скидки дня.
export const STARS_CARD_PRICES: Record<string, number> = {
  rare: 90,
  epic: 150,
  legendary: 250,
  mythic: 400,
};
export const DAILY_STARS_DISCOUNT = 0.4;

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
