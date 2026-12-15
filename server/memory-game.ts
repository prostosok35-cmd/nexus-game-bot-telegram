// Мини-игра «Память ночи» (итерация 2, задача 2.7). Сервер генерирует
// последовательность «лун» по детерминированному seed (день + игрок + номер
// игры), finish сверяет ответ игрока с сохранённой последовательностью и
// скорость прохождения. Награда искрами, лимит 3 игры в день.
import { dayKey } from "./content";
import { ApiError, addSparks } from "./game-worker";
import type { D1Store } from "./d1-store";

export const MEMORY_GAMES_PER_DAY = 3;
// Минимальная скорость: 400 мс на луну — быстрее человек повторить не успевает.
const MS_PER_MOON = 400;
const MOON_COUNT = 4; // сколько разных «лун» на панели.

export interface MemoryStartView {
  day: string;
  gameNo: number;
  moons: number[];
  hash: string;
  gamesLeft: number;
}

export interface MemoryFinishView {
  correct: boolean;
  score: number;
  sparks: number;
  totalSparks: number;
  gamesLeft: number;
}

interface MemoryRow {
  game_no: number;
  seq: string;
  started_at: number;
  status: string;
}

// mulberry32 — детерминированный ПСЧ, как в боевом движке.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFor(day: string, playerId: string, gameNo: number): number {
  const str = `${day}:${playerId}:${gameNo}`;
  let h = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 2654435761) >>> 0;
  return h >>> 0 || 0x9e3779b9;
}

// Длина растёт с номером игры: 6 → 8 → 10.
export function moonsForGame(gameNo: number): number {
  return Math.min(10, 6 + 2 * (gameNo - 1));
}

function sequenceFor(day: string, playerId: string, gameNo: number): number[] {
  const rnd = mulberry32(seedFor(day, playerId, gameNo));
  const len = moonsForGame(gameNo);
  const seq: number[] = [];
  for (let i = 0; i < len; i++) seq.push(1 + Math.floor(rnd() * MOON_COUNT));
  return seq;
}

// Короткий «отпечаток» последовательности для сверки клиента (не секрет).
function seqHash(seq: number[]): string {
  let h = 0x811c9dc5;
  for (const n of seq) h = Math.imul(h ^ n, 2654435761) >>> 0;
  return h.toString(36);
}

async function gamesToday(store: D1Store, playerId: string, day: string): Promise<MemoryRow[]> {
  return store.all<MemoryRow>(
    "SELECT game_no, seq, started_at, status FROM memory_days WHERE player_id = ?1 AND day = ?2 ORDER BY game_no",
    playerId,
    day,
  );
}

export async function memoryStart(store: D1Store, playerId: string, now = Date.now()): Promise<MemoryStartView> {
  const day = dayKey();
  const rows = await gamesToday(store, playerId, day);
  if (rows.length >= MEMORY_GAMES_PER_DAY) {
    throw new ApiError(409, "Лимит игр на сегодня исчерпан");
  }
  const gameNo = rows.length + 1;
  const seq = sequenceFor(day, playerId, gameNo);
  await store.run(
    "INSERT INTO memory_days (player_id, day, game_no, seq, started_at, status, score) VALUES (?1, ?2, ?3, ?4, ?5, 'active', 0)",
    playerId,
    day,
    gameNo,
    JSON.stringify(seq),
    now,
  );
  return {
    day,
    gameNo,
    moons: seq,
    hash: seqHash(seq),
    gamesLeft: MEMORY_GAMES_PER_DAY - gameNo,
  };
}

export async function memoryFinish(
  store: D1Store,
  playerId: string,
  gameNo: number,
  input: unknown,
  now = Date.now(),
): Promise<MemoryFinishView> {
  if (!Number.isInteger(gameNo) || gameNo < 1 || gameNo > MEMORY_GAMES_PER_DAY) {
    throw new ApiError(400, "Некорректный номер игры");
  }
  if (!Array.isArray(input) || input.some((n) => !Number.isInteger(n) || n < 1 || n > MOON_COUNT)) {
    throw new ApiError(400, "Некорректная последовательность");
  }
  const day = dayKey();
  const row = await store.get<MemoryRow>(
    "SELECT game_no, seq, started_at, status FROM memory_days WHERE player_id = ?1 AND day = ?2 AND game_no = ?3",
    playerId,
    day,
    gameNo,
  );
  if (!row) throw new ApiError(404, "Игра не найдена — сначала start");
  if (row.status !== "active") throw new ApiError(409, "Игра уже завершена");

  const seq: number[] = JSON.parse(row.seq);
  const elapsed = now - row.started_at;
  if (elapsed < seq.length * MS_PER_MOON) {
    throw new ApiError(400, "Слишком быстро — так повторить невозможно");
  }

  const correct = input.length === seq.length && seq.every((n, i) => input[i] === n);
  const score = correct ? seq.length * 10 : 0;
  const sparks = correct ? Math.min(40, 10 + 2 * seq.length) : 0;
  await store.run(
    "UPDATE memory_days SET status = 'done', score = ?1 WHERE player_id = ?2 AND day = ?3 AND game_no = ?4",
    score,
    playerId,
    day,
    gameNo,
  );
  if (sparks > 0) await addSparks(store, playerId, sparks, "memory", `game-${gameNo}`);
  const player = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  const gamesLeft = MEMORY_GAMES_PER_DAY - (await gamesToday(store, playerId, day)).length;
  return { correct, score, sparks, totalSparks: player?.sparks ?? 0, gamesLeft };
}
