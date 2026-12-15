// Достижения v1 (итерация 2, задача 2.6). Счётчики пересчитываются при
// событиях; награда — искры, выдаётся один раз (таблица achievement_claims).
import { ACHIEVEMENTS } from "../content/balance";
import { addSparks } from "./game-worker";
import type { D1Store } from "./d1-store";

export interface AchievementState {
  id: string;
  title: string;
  metric: string;
  goal: number;
  progress: number;
  claimed: boolean;
  sparks: number;
}

export interface AchievementsView {
  list: AchievementState[];
  done: number;
}

async function bump(store: D1Store, playerId: string, metric: string, add = 1) {
  await store.run(
    `INSERT INTO achievement_counters (player_id, metric, value) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id, metric) DO UPDATE SET value = value + excluded.value`,
    playerId,
    metric,
    add,
  );
}

async function setMax(store: D1Store, playerId: string, metric: string, value: number) {
  await store.run(
    `INSERT INTO achievement_counters (player_id, metric, value) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id, metric) DO UPDATE SET value = MAX(value, excluded.value)`,
    playerId,
    metric,
    value,
  );
}

// Пересчёт «снапшотных» метрик (ранг/уровень/этапы/серии) из живых данных.
async function refreshSnapshot(store: D1Store, playerId: string) {
  const maxRank = await store.get<{ v: number }>(
    "SELECT COALESCE(MAX(rank), 1) AS v FROM card_ranks WHERE player_id = ?1",
    playerId,
  );
  if (maxRank) await setMax(store, playerId, "maxRank", maxRank.v);
  const maxLevel = await store.get<{ v: number }>(
    "SELECT COUNT(*) AS v FROM card_progress WHERE player_id = ?1 AND level >= 10",
    playerId,
  );
  if (maxLevel) await setMax(store, playerId, "maxLevel", maxLevel.v);
  const stages = await store.get<{ v: number }>(
    "SELECT COUNT(DISTINCT stage_id) AS v FROM battle_results WHERE player_id = ?1 AND win = 1",
    playerId,
  );
  if (stages) await setMax(store, playerId, "stagesDone", stages.v);
  const series = await store.get<{ v: number }>(
    `SELECT COUNT(DISTINCT h.series) AS v FROM album a
     JOIN cards_meta c ON c.id = a.card_id JOIN heroines_meta h ON h.id = c.heroine
     WHERE a.player_id = ?1`,
    playerId,
  );
  if (series) await setMax(store, playerId, "seriesOwned", series.v);
}

// События: win (победа в бою), merge, battleEnd (для снапшотов).
export async function achievementEvent(
  store: D1Store,
  playerId: string,
  kind: "win" | "merge" | "battleEnd" | "album",
) {
  if (kind === "win") await bump(store, playerId, "wins");
  if (kind === "merge") await bump(store, playerId, "merges");
  await refreshSnapshot(store, playerId);
}

export async function achievementsView(store: D1Store, playerId: string): Promise<AchievementsView> {
  await refreshSnapshot(store, playerId);
  const counters = await store.all<{ metric: string; value: number }>(
    "SELECT metric, value FROM achievement_counters WHERE player_id = ?1",
    playerId,
  );
  const values = new Map(counters.map((c) => [c.metric, c.value]));
  const claims = await store.all<{ achievement_id: string }>(
    "SELECT achievement_id FROM achievement_claims WHERE player_id = ?1",
    playerId,
  );
  const claimed = new Set(claims.map((c) => c.achievement_id));
  const list = ACHIEVEMENTS.map((def) => ({
    id: def.id,
    title: def.title,
    metric: def.metric,
    goal: def.goal,
    progress: Math.min(values.get(def.metric) ?? 0, def.goal),
    claimed: claimed.has(def.id),
    sparks: def.sparks,
  }));
  return { list, done: list.filter((a) => a.claimed).length };
}

export async function claimAchievement(store: D1Store, playerId: string, id: string) {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) throw new ApiError404();
  const view = await achievementsView(store, playerId);
  const state = view.list.find((a) => a.id === id)!;
  if (state.claimed) throw new ApiError409();
  if (state.progress < def.goal) throw new ApiError400();
  await store.run(
    "INSERT INTO achievement_claims (player_id, achievement_id, at) VALUES (?1, ?2, ?3)",
    playerId,
    id,
    Date.now(),
  );
  await addSparks(store, playerId, def.sparks, "achievement", id);
  const fresh = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  return { id, sparks: def.sparks, totalSparks: fresh?.sparks ?? 0 };
}

// Локальные ошибки, чтобы не тянуть циклический импорт из game-worker.
class ApiError404 extends Error {
  status = 404;
  constructor() {
    super("Достижение не найдено");
  }
}
class ApiError409 extends Error {
  status = 409;
  constructor() {
    super("Награда уже забрана");
  }
}
class ApiError400 extends Error {
  status = 400;
  constructor() {
    super("Достижение ещё не выполнено");
  }
}
