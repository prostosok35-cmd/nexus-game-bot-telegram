// Серия дневных печатей (итерация 5). Один пропуск в неделю прощается:
// если вчерашний день пропущен, но прощающий день свободен, серия продолжается.
import type { D1Store } from "./d1-store";
import { dayKey } from "./content";
import { creditSparks } from "./economy";
import { STREAK_BEST_REWARD, STREAK_BONUS, STREAK_GRACE_DAYS } from "../content/balance";

export interface StreakInfo {
  current: number;
  best: number;
  lastDay: string | null;
  graceAvailable: boolean;
  graceDaysLeft: number;
}

interface StreakRow {
  player_id: string;
  current: number;
  best: number;
  last_day: string | null;
  grace_at: number;
}

// Номер дня из строки YYYY-MM-DD (в UTC, чтобы не ловить часовые пояса).
export function dayNum(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
}

async function rowOf(store: D1Store, playerId: string): Promise<StreakRow | null> {
  return store.get<StreakRow>("SELECT * FROM player_streaks WHERE player_id = ?1", playerId);
}

export function graceAvailable(lastDay: string | null, graceAt: number, today: string): boolean {
  if (!lastDay) return true;
  const todayN = dayNum(today);
  if (todayN - dayNum(lastDay) <= 1) return true;
  return todayN - graceAt > STREAK_GRACE_DAYS;
}

// Сколько прощающих дней осталось до следующего (0 — доступен сейчас).
export function graceDaysLeft(lastDay: string | null, graceAt: number, today: string): number {
  if (!lastDay) return 0;
  const todayN = dayNum(today);
  if (todayN - dayNum(lastDay) <= 1) return 0;
  return Math.max(0, STREAK_GRACE_DAYS + 1 - (todayN - graceAt));
}

export function milestoneBonus(current: number): number {
  if (current <= 0) return 0;
  if (STREAK_BONUS[current]) return STREAK_BONUS[current];
  if (current > 28 && current % 28 === 0) return STREAK_BEST_REWARD;
  return 0;
}

export async function streakView(store: D1Store, playerId: string, today = dayKey()): Promise<StreakInfo & { broken: boolean; graceDaysLeft: number }> {
  const row = await rowOf(store, playerId);
  const current = row?.current ?? 0;
  const lastDay = row?.last_day ?? null;
  const graceAt = row?.grace_at ?? 0;
  const gap = lastDay ? dayNum(today) - dayNum(lastDay) : 0;
  // Серия «жива», если печать стояла сегодня/вчера или доступен прощающий день.
  const alive = current > 0 && gap <= 1 ? true : current > 0 && gap === 2 && graceAvailable(lastDay, graceAt, today);
  return {
    current: alive ? current : 0,
    best: row?.best ?? 0,
    lastDay,
    graceAvailable: graceAvailable(lastDay, graceAt, today),
    graceDaysLeft: graceDaysLeft(lastDay, graceAt, today),
    broken: current > 0 && !alive,
  };
}

// Отмечает дневную печать в серии. Возвращает новый счёт и бонус за рубеж.
export async function touchStreak(
  store: D1Store,
  playerId: string,
  today = dayKey(),
): Promise<{ current: number; best: number; bonus: number; graceUsed: boolean; milestone: number }> {
  const row = await rowOf(store, playerId);
  const todayN = dayNum(today);
  let current = 1;
  let graceAt = row?.grace_at ?? 0;
  let graceUsed = false;
  const lastDay = row?.last_day ?? null;
  if (row && lastDay && lastDay !== today) {
    const diff = todayN - dayNum(lastDay);
    if (diff === 1) {
      current = row.current + 1;
    } else if (diff === 2 && todayN - graceAt > STREAK_GRACE_DAYS) {
      current = row.current + 1;
      graceAt = todayN;
      graceUsed = true;
    }
  } else if (row && lastDay === today) {
    // Повторный вызов в тот же день ничего не меняет.
    return { current: row.current, best: row.best, bonus: 0, graceUsed: false, milestone: 0 };
  }
  const best = Math.max(row?.best ?? 0, current);
  await store.run(
    `INSERT INTO player_streaks (player_id, current, best, last_day, grace_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(player_id) DO UPDATE SET current = ?2, best = ?3, last_day = ?4, grace_at = ?5`,
    playerId,
    current,
    best,
    today,
    graceAt,
  );
  const bonus = milestoneBonus(current);
  if (bonus > 0) await creditSparks(store, playerId, bonus, "streak", `${current} дней`);
  const milestone = STREAK_BONUS[current] ? current : current > 28 && current % 28 === 0 ? current : 0;
  return { current, best, bonus, graceUsed, milestone };
}
