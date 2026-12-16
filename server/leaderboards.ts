// Лидерборды (итерация 6): башня, искры за неделю, испытания.
// Два среза: «моя когорта» (игроки, впервые зашедшие на той же неделе) и «все игроки».
// Каждую неделю топ-20 сохраняется в leaderboard_snapshots — для архива событий.
import { CARD_BY_ID, HEROINE_BY_ID } from "./content";
import type { D1Store } from "./d1-store";

const DAY_MS = 86_400_000;

export interface WeekInfo {
  key: string;
  start: number;
  end: number;
  startDay: string;
  endDay: string;
  label: string;
}

const MONTHS_RU = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

function utcDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isoWeekOf(ms: number): number {
  const d = new Date(ms);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
}

export function weekInfo(ms: number = Date.now()): WeekInfo {
  const d = new Date(ms);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dow = (new Date(dayStart).getUTCDay() + 6) % 7; // понедельник = 0
  const start = dayStart - dow * DAY_MS;
  const end = start + 7 * DAY_MS;
  const sd = new Date(start);
  const ed = new Date(end - DAY_MS);
  const label =
    sd.getUTCMonth() === ed.getUTCMonth()
      ? `${sd.getUTCDate()}–${ed.getUTCDate()} ${MONTHS_RU[sd.getUTCMonth()]}`
      : `${sd.getUTCDate()} ${MONTHS_RU[sd.getUTCMonth()]} — ${ed.getUTCDate()} ${MONTHS_RU[ed.getUTCMonth()]}`;
  return {
    key: `${sd.getUTCFullYear()}-W${String(isoWeekOf(start)).padStart(2, "0")}`,
    start,
    end,
    startDay: utcDayKey(start),
    endDay: utcDayKey(end - DAY_MS),
    label,
  };
}

export type BoardId = "tower" | "sparks" | "trials";
export const BOARD_IDS: BoardId[] = ["tower", "sparks", "trials"];
export const BOARD_TITLES: Record<BoardId, string> = {
  tower: "Башня",
  sparks: "Искры за неделю",
  trials: "Испытания",
};

export interface LeaderboardRow {
  rank: number;
  playerId: string;
  name: string;
  score: number;
  isMe: boolean;
  main: { id: string; name: string; art: string; heroineName: string } | null;
}

export interface BoardSlice {
  top: LeaderboardRow[];
  me: { rank: number | null; score: number } | null;
  total: number;
}

export interface LeaderboardsView {
  week: { key: string; label: string; start: number; end: number };
  cohort: { key: string; label: string; size: number };
  boards: Record<BoardId, { cohort: BoardSlice; all: BoardSlice }>;
}

interface RawEntry {
  playerId: string;
  name: string;
  score: number;
  createdAt: number;
  mainCardId: string | null;
}

function mainInfo(cardId: string | null) {
  if (!cardId) return null;
  const c = CARD_BY_ID.get(cardId);
  if (!c) return null;
  return {
    id: c.id,
    name: c.name,
    art: c.art,
    heroineName: HEROINE_BY_ID.get(c.heroine)?.name ?? c.heroine,
  };
}

async function rawBoard(store: D1Store, board: BoardId, week: WeekInfo): Promise<RawEntry[]> {
  let rows: Array<{ id: string; name: string; created_at: number; main_card_id: string | null; score: number }>;
  if (board === "tower") {
    rows = await store.all(
      `SELECT p.id, p.name, p.created_at, pp.main_card_id, COALESCE(tp.floor, 0) AS score
       FROM players p
       LEFT JOIN tower_progress tp ON tp.player_id = p.id
       LEFT JOIN player_profile pp ON pp.player_id = p.id
       WHERE COALESCE(tp.floor, 0) > 0`,
    );
  } else if (board === "sparks") {
    rows = await store.all(
      `SELECT p.id, p.name, p.created_at, pp.main_card_id, COALESCE(l.s, 0) AS score
       FROM players p
       LEFT JOIN player_profile pp ON pp.player_id = p.id
       LEFT JOIN (
         SELECT player_id, SUM(delta) AS s FROM spark_ledger
         WHERE delta > 0 AND source != 'start' AND at >= ?1 AND at < ?2 GROUP BY player_id
       ) l ON l.player_id = p.id
       WHERE COALESCE(l.s, 0) > 0`,
      week.start,
      week.end,
    );
  } else {
    rows = await store.all(
      `SELECT p.id, p.name, p.created_at, pp.main_card_id, COALESCE(t.c, 0) AS score
       FROM players p
       LEFT JOIN player_profile pp ON pp.player_id = p.id
       LEFT JOIN (
         SELECT player_id, COUNT(*) AS c FROM trial_progress WHERE claimed = 1 GROUP BY player_id
       ) t ON t.player_id = p.id
       WHERE COALESCE(t.c, 0) > 0`,
    );
  }
  return rows.map((r) => ({
    playerId: r.id,
    name: r.name,
    score: r.score,
    createdAt: r.created_at,
    mainCardId: r.main_card_id,
  }));
}

function makeSlice(
  entries: RawEntry[],
  meId: string,
  topLimit = 30,
): BoardSlice {
  const sorted = [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.playerId.localeCompare(b.playerId);
  });
  const ranked = sorted.map((e, i) => ({ ...e, rank: i + 1 }));
  const top: LeaderboardRow[] = ranked.slice(0, topLimit).map((e) => ({
    rank: e.rank,
    playerId: e.playerId,
    name: e.name,
    score: e.score,
    isMe: e.playerId === meId,
    main: mainInfo(e.mainCardId),
  }));
  const mine = ranked.find((e) => e.playerId === meId);
  return {
    top,
    me: mine ? { rank: mine.rank, score: mine.score } : null,
    total: ranked.length,
  };
}

export async function leaderboardsView(store: D1Store, playerId: string, now = Date.now()): Promise<LeaderboardsView> {
  const week = weekInfo(now);
  const meRow = await store.get<{ id: string; created_at: number }>(
    "SELECT id, created_at FROM players WHERE id = ?1",
    playerId,
  );
  const myCohortKey = weekInfo(meRow?.created_at ?? now).key;
  const cohortStart = weekInfo(meRow?.created_at ?? now).start;
  const cohortEnd = weekInfo(meRow?.created_at ?? now).end;

  const boards = {} as LeaderboardsView["boards"];
  let cohortSize = 0;
  for (const board of BOARD_IDS) {
    const entries = await rawBoard(store, board, week);
    const cohortEntries = entries.filter((e) => e.createdAt >= cohortStart && e.createdAt < cohortEnd);
    // размер когорты считаем по игрокам, а не только по тем, у кого есть очки на доске
    boards[board] = {
      all: makeSlice(entries, playerId),
      cohort: makeSlice(cohortEntries, playerId),
    };
    if (board === "tower") {
      const c = await store.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM players WHERE created_at >= ?1 AND created_at < ?2",
        cohortStart,
        cohortEnd,
      );
      cohortSize = c?.n ?? 0;
    }
    // Недельный снапшот топа (для архива и истории недели).
    for (const row of boards[board].all.top.slice(0, 20)) {
      await store.run(
        `INSERT INTO leaderboard_snapshots (week, board, player_id, name, main_card_id, score, rank, at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(week, board, player_id) DO UPDATE SET
           name = excluded.name, main_card_id = excluded.main_card_id,
           score = excluded.score, rank = excluded.rank, at = excluded.at`,
        week.key,
        board,
        row.playerId,
        row.name,
        row.main?.id ?? null,
        row.score,
        row.rank,
        now,
      );
    }
  }
  return {
    week: { key: week.key, label: week.label, start: week.start, end: week.end },
    cohort: { key: myCohortKey, label: `Неделя ${myCohortKey.split("-W")[1]}`, size: cohortSize },
    boards,
  };
}

export interface WeekSnapshotRow {
  rank: number;
  name: string;
  score: number;
  main: { id: string; name: string; art: string; heroineName: string } | null;
}

// Топ недели из сохранённых снапшотов (для архива событий).
export async function weekSnapshot(
  store: D1Store,
  weekKey: string,
  board: BoardId = "sparks",
  limit = 3,
): Promise<WeekSnapshotRow[]> {
  const rows = await store.all<{ rank: number; name: string; score: number; main_card_id: string | null }>(
    "SELECT rank, name, score, main_card_id FROM leaderboard_snapshots WHERE week = ?1 AND board = ?2 ORDER BY rank LIMIT ?3",
    weekKey,
    board,
    limit,
  );
  return rows.map((r) => ({
    rank: r.rank,
    name: r.name,
    score: r.score,
    main: mainInfo(r.main_card_id),
  }));
}
