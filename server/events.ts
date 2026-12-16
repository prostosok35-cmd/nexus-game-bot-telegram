// Недельные события и архив (итерация 6). Событие недели определяется по ISO-неделе,
// прогресс считается по реальным действиям игрока за неделю. Награды за задания
// выдаются один раз на событие и хранятся в event_claims.
import { eventForWeek, type EventGoalDef, type WeeklyEventDef } from "../content/events";
import { ApiError } from "./game-worker";
import { addEcho, creditSparks, getEcho } from "./economy";
import { isoWeekOf, weekInfo, weekSnapshot, type WeekInfo, type WeekSnapshotRow } from "./leaderboards";
import type { D1Store } from "./d1-store";

export interface EventGoalView {
  id: string;
  label: string;
  kind: string;
  goal: number;
  progress: number;
  sparks: number;
  echo: number;
  claimed: boolean;
  ready: boolean;
}

export interface ActiveEventView {
  key: string;
  eventId: string;
  title: string;
  kanji: string;
  accent: string;
  line: string;
  story: string;
  weekKey: string;
  weekLabel: string;
  startsAt: number;
  endsAt: number;
  msLeft: number;
  goals: EventGoalView[];
  claimedCount: number;
  done: boolean;
}

export interface ArchiveEventView {
  key: string;
  weekKey: string;
  weekLabel: string;
  startsAt: number;
  endsAt: number;
  eventId: string;
  title: string;
  kanji: string;
  accent: string;
  line: string;
  story: string;
  goals: Array<{ id: string; label: string; goal: number; progress: number; claimed: boolean }>;
  claimedCount: number;
  completed: boolean;
  top: WeekSnapshotRow[];
}

export interface EventsView {
  current: ActiveEventView;
  archive: ArchiveEventView[];
}

async function progressOf(store: D1Store, playerId: string, kind: EventGoalDef["kind"], week: WeekInfo, cache: Map<string, number>): Promise<number> {
  if (cache.has(kind)) return cache.get(kind)!;
  let n = 0;
  switch (kind) {
    case "wins": {
      const r = await store.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM battle_results WHERE player_id = ?1 AND win = 1 AND at >= ?2 AND at < ?3",
        playerId,
        week.start,
        week.end,
      );
      n = r?.n ?? 0;
      break;
    }
    case "chests": {
      const r = await store.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM offers WHERE player_id = ?1 AND used = 1 AND created_at >= ?2 AND created_at < ?3",
        playerId,
        week.start,
        week.end,
      );
      n = r?.n ?? 0;
      break;
    }
    case "seals": {
      const r = await store.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM spark_ledger WHERE player_id = ?1 AND source = 'seal' AND at >= ?2 AND at < ?3",
        playerId,
        week.start,
        week.end,
      );
      n = r?.n ?? 0;
      break;
    }
    case "neighbours": {
      const r = await store.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day >= ?2 AND day <= ?3",
        playerId,
        week.startDay,
        week.endDay,
      );
      n = r?.n ?? 0;
      break;
    }
    case "night": {
      const r = await store.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM nights WHERE player_id = ?1 AND published_at >= ?2 AND published_at < ?3",
        playerId,
        week.start,
        week.end,
      );
      n = r?.n ?? 0;
      break;
    }
    case "memory": {
      const r = await store.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM memory_days WHERE player_id = ?1 AND started_at >= ?2 AND started_at < ?3",
        playerId,
        week.start,
        week.end,
      );
      n = r?.n ?? 0;
      break;
    }
    case "towerFloor": {
      const r = await store.get<{ f: number }>(
        "SELECT COALESCE(MAX(floor), 0) AS f FROM tower_progress WHERE player_id = ?1",
        playerId,
      );
      n = r?.f ?? 0;
      break;
    }
  }
  cache.set(kind, n);
  return n;
}

function eventKey(week: WeekInfo, ev: WeeklyEventDef): string {
  return `${week.key}:${ev.id}`;
}

async function claimedSet(store: D1Store, playerId: string, key: string): Promise<Set<string>> {
  const rows = await store.all<{ goal_id: string }>(
    "SELECT goal_id FROM event_claims WHERE player_id = ?1 AND event_key = ?2",
    playerId,
    key,
  );
  return new Set(rows.map((r) => r.goal_id));
}

async function activeFor(
  store: D1Store,
  playerId: string,
  ev: WeeklyEventDef,
  week: WeekInfo,
  now: number,
): Promise<ActiveEventView> {
  const key = eventKey(week, ev);
  const claimed = await claimedSet(store, playerId, key);
  const cache = new Map<string, number>();
  const goals: EventGoalView[] = [];
  for (const g of ev.goals) {
    const raw = await progressOf(store, playerId, g.kind, week, cache);
    const progress = Math.min(g.goal, raw);
    goals.push({
      id: g.id,
      label: g.label,
      kind: g.kind,
      goal: g.goal,
      progress,
      sparks: g.sparks,
      echo: g.echo,
      claimed: claimed.has(g.id),
      ready: progress >= g.goal && !claimed.has(g.id),
    });
  }
  return {
    key,
    eventId: ev.id,
    title: ev.title,
    kanji: ev.kanji,
    accent: ev.accent,
    line: ev.line,
    story: ev.story,
    weekKey: week.key,
    weekLabel: week.label,
    startsAt: week.start,
    endsAt: week.end,
    msLeft: Math.max(0, week.end - now),
    goals,
    claimedCount: goals.filter((g) => g.claimed).length,
    done: goals.every((g) => g.claimed),
  };
}

export async function eventsView(store: D1Store, playerId: string, now = Date.now()): Promise<EventsView> {
  const curWeek = weekInfo(now);
  const ev = eventForWeek(isoWeekOf(curWeek.start));
  const current = await activeFor(store, playerId, ev, curWeek, now);

  const archive: ArchiveEventView[] = [];
  for (let i = 1; i <= 8; i++) {
    const w = weekInfo(curWeek.start - i * 7 * 86_400_000);
    const past = eventForWeek(isoWeekOf(w.start));
    const key = eventKey(w, past);
    const claimed = await claimedSet(store, playerId, key);
    const cache = new Map<string, number>();
    const goals: ArchiveEventView["goals"] = [];
    for (const g of past.goals) {
      const raw = await progressOf(store, playerId, g.kind, w, cache);
      goals.push({
        id: g.id,
        label: g.label,
        goal: g.goal,
        progress: Math.min(g.goal, raw),
        claimed: claimed.has(g.id),
      });
    }
    // Исторические прогресс и награды за прошлые недели честно считаются по тем же таблицам;
    // если игрок не заходил, у него честные нули, а летопись и топ недели остаются.
    archive.push({
      key,
      weekKey: w.key,
      weekLabel: w.label,
      startsAt: w.start,
      endsAt: w.end,
      eventId: past.id,
      title: past.title,
      kanji: past.kanji,
      accent: past.accent,
      line: past.line,
      story: past.story,
      goals,
      claimedCount: claimed.size,
      completed: goals.length > 0 && goals.every((g) => g.claimed),
      top: await weekSnapshot(store, w.key, "sparks", 3),
    });
  }
  return { current, archive };
}

export interface ClaimEventResult {
  goalId: string;
  gained: { sparks: number; echo: number };
  sparks: number;
  echo: number;
}

export async function claimEventGoal(
  store: D1Store,
  playerId: string,
  goalId: string,
  now = Date.now(),
): Promise<ClaimEventResult> {
  const week = weekInfo(now);
  const ev = eventForWeek(isoWeekOf(week.start));
  const def = ev.goals.find((g) => g.id === goalId);
  if (!def) throw new ApiError(404, "Задание события не найдено");
  const key = eventKey(week, ev);
  const claimed = await claimedSet(store, playerId, key);
  if (claimed.has(goalId)) throw new ApiError(409, "Награда уже забрана");
  const cache = new Map<string, number>();
  const raw = await progressOf(store, playerId, def.kind, week, cache);
  if (raw < def.goal) throw new ApiError(400, "Задание ещё не выполнено");
  const changed = await store.runChanges(
    "INSERT OR IGNORE INTO event_claims (player_id, event_key, goal_id, at) VALUES (?1, ?2, ?3, ?4)",
    playerId,
    key,
    goalId,
    now,
  );
  if (!changed) throw new ApiError(409, "Награда уже забрана");
  await creditSparks(store, playerId, def.sparks, "event", `${ev.id}:${goalId}`);
  if (def.echo > 0) await addEcho(store, playerId, def.echo);
  const fresh = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  return {
    goalId,
    gained: { sparks: def.sparks, echo: def.echo },
    sparks: fresh?.sparks ?? 0,
    echo: await getEcho(store, playerId),
  };
}

export function eventsCoverage(weekCount = 8): { events: number; bad: string[] } {
  const bad: string[] = [];
  for (let i = 0; i < weekCount; i++) {
    const ev = eventForWeek(i);
    if (ev.goals.length !== 3) bad.push(`${ev.id}:goals`);
    if (ev.story.length < 80) bad.push(`${ev.id}:story`);
    if (new Set(ev.goals.map((g) => g.id)).size !== ev.goals.length) bad.push(`${ev.id}:dup`);
  }
  return { events: weekCount, bad };
}
