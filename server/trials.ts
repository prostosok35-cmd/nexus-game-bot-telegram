// Испытания персонажей (итерация 3, задача 3.6). Прогресс пишется после победы
// в бою, только для текущего (первого незакрытого) шага героини.
import { TRIALS, getTrial, type TrialMetric } from "../content/trials";
import { ApiError } from "./game-worker";
import { creditSparks } from "./economy";
import type { D1Store } from "./d1-store";

export interface TrialStepView {
  step: number;
  title: string;
  metric: TrialMetric;
  goal: number;
  progress: number;
  sparks: number;
  claimed: boolean;
  unlocked: boolean;
}

export interface TrialView {
  heroineId: string;
  name: string;
  role: string;
  theme: string;
  steps: TrialStepView[];
  done: boolean;
}

export interface TrialsView {
  trials: TrialView[];
  done: number;
}

interface TrialRow {
  step: number;
  progress: number;
  claimed: number;
}

async function rowsOf(store: D1Store, playerId: string, heroineId: string): Promise<TrialRow[]> {
  return store.all<TrialRow>(
    "SELECT step, progress, claimed FROM trial_progress WHERE player_id = ?1 AND heroine_id = ?2 ORDER BY step",
    playerId,
    heroineId,
  );
}

export async function trialsView(store: D1Store, playerId: string): Promise<TrialsView> {
  const trials: TrialView[] = [];
  for (const trial of TRIALS) {
    const rows = await rowsOf(store, playerId, trial.heroineId);
    const byStep = new Map(rows.map((r) => [r.step, r]));
    const claimed = new Set(rows.filter((r) => r.claimed).map((r) => r.step));
    const steps: TrialStepView[] = trial.steps.map((def, i) => {
      const step = i + 1;
      const row = byStep.get(step);
      const prevClaimed = step === 1 || claimed.has(step - 1);
      return {
        step,
        title: def.title,
        metric: def.metric,
        goal: def.goal,
        progress: Math.min(row?.progress ?? 0, def.goal),
        sparks: def.sparks,
        claimed: claimed.has(step),
        unlocked: prevClaimed,
      };
    });
    trials.push({
      heroineId: trial.heroineId,
      name: trial.name,
      role: trial.role,
      theme: trial.theme,
      steps,
      done: claimed.size >= trial.steps.length,
    });
  }
  return { trials, done: trials.filter((t) => t.done).length };
}

export interface TrialEventContext {
  cardIds: string[]; // карточки отряда (cardId вида raiden-1)
  difficulty: string;
  isBoss: boolean;
  towerFloor: number; // 0 — не башня
  noLoss: boolean;
}

function metricMatches(metric: TrialMetric, ctx: TrialEventContext): boolean {
  switch (metric) {
    case "wins":
      return true;
    case "winsNoLoss":
      return ctx.noLoss;
    case "bossWins":
      return ctx.isBoss;
    case "winsHard":
      return ctx.difficulty !== "normal";
    case "towerFloors":
      return ctx.towerFloor > 0;
  }
}

// Событие победы в бою: двигает по одному шагу каждой героини из отряда.
export async function trialEvent(store: D1Store, playerId: string, ctx: TrialEventContext): Promise<void> {
  const heroines = new Set(ctx.cardIds.map((id) => id.replace(/-\d+$/, "")));
  for (const trial of TRIALS) {
    if (!heroines.has(trial.heroineId)) continue;
    const rows = await rowsOf(store, playerId, trial.heroineId);
    const claimed = new Set(rows.filter((r) => r.claimed).map((r) => r.step));
    let step = 1;
    while (claimed.has(step)) step += 1;
    if (step > trial.steps.length) continue;
    const def = trial.steps[step - 1];
    if (!metricMatches(def.metric, ctx)) continue;
    const cur = rows.find((r) => r.step === step)?.progress ?? 0;
    if (cur >= def.goal) continue;
    const next = Math.min(def.goal, cur + 1);
    await store.run(
      `INSERT INTO trial_progress (player_id, heroine_id, step, progress, claimed) VALUES (?1, ?2, ?3, ?4, 0)
       ON CONFLICT(player_id, heroine_id, step) DO UPDATE SET progress = excluded.progress`,
      playerId,
      trial.heroineId,
      step,
      next,
    );
  }
}

export async function claimTrial(store: D1Store, playerId: string, heroineId: string, step: number) {
  const trial = getTrial(heroineId);
  if (!trial) throw new ApiError(404, "Испытание не найдено");
  if (!Number.isInteger(step) || step < 1 || step > trial.steps.length) {
    throw new ApiError(400, "Неверный шаг испытания");
  }
  const rows = await rowsOf(store, playerId, heroineId);
  const claimed = new Set(rows.filter((r) => r.claimed).map((r) => r.step));
  if (claimed.has(step)) throw new ApiError(409, "Награда уже забрана");
  if (step > 1 && !claimed.has(step - 1)) throw new ApiError(400, "Сначала закрой предыдущий шаг");
  const def = trial.steps[step - 1];
  const progress = rows.find((r) => r.step === step)?.progress ?? 0;
  if (progress < def.goal) throw new ApiError(400, "Задание ещё не выполнено");

  await store.run(
    `INSERT INTO trial_progress (player_id, heroine_id, step, progress, claimed) VALUES (?1, ?2, ?3, ?4, 1)
     ON CONFLICT(player_id, heroine_id, step) DO UPDATE SET claimed = 1`,
    playerId,
    heroineId,
    step,
    def.goal,
  );
  await creditSparks(store, playerId, def.sparks, "trial", `${heroineId}:${step}`);
  const fresh = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  return { heroineId, step, sparks: def.sparks, totalSparks: fresh?.sparks ?? 0 };
}
