// Строки героинь и дни рождения на сервере (итерация 5).
import { HEROINES, HEROINE_BY_ID, dayKey, dayNumber } from "./content";
import { HEROINE_VOICES, birthdaysOn, voiceOf } from "../content/voices";
import { BIRTHDAY_SPARKS } from "../content/balance";
import { creditSparks } from "./economy";
import type { D1Store } from "./d1-store";

export interface VoiceLine {
  heroineId: string;
  name: string;
  line: string;
}

function lineFor(heroineId: string, kind: "win" | "lose" | "gift" | "night"): VoiceLine | null {
  const v = voiceOf(heroineId);
  const h = HEROINE_BY_ID.get(heroineId);
  if (!v || !h) return null;
  return { heroineId, name: h.name, line: v[kind] };
}

export function battleVoiceLine(heroineId: string | undefined, win: boolean): VoiceLine | null {
  if (!heroineId) return null;
  return lineFor(heroineId, win ? "win" : "lose");
}

export function giftVoiceLine(heroineId: string): VoiceLine | null {
  return lineFor(heroineId, "gift");
}

// «Строка ночи»: одна героиня дня, детерминированно по номеру дня.
export function lineOfNight(day = dayNumber()): VoiceLine | null {
  const h = HEROINES[((day % HEROINES.length) + HEROINES.length) % HEROINES.length];
  return lineFor(h.id, "night");
}

export interface BirthdayInfo {
  heroineId: string;
  name: string;
  title: string;
  kanji: string;
  claimed: boolean;
  sparks: number;
}

export async function birthdayView(store: D1Store, playerId: string, today = dayKey()): Promise<BirthdayInfo[]> {
  const year = Number(today.slice(0, 4));
  const ids = birthdaysOn(today.slice(5));
  const out: BirthdayInfo[] = [];
  for (const id of ids) {
    const h = HEROINE_BY_ID.get(id);
    if (!h) continue;
    const row = await store.get(
      "SELECT 1 AS x FROM birthday_gifts WHERE player_id = ?1 AND heroine_id = ?2 AND year = ?3",
      playerId,
      id,
      year,
    );
    out.push({
      heroineId: id,
      name: h.name,
      title: h.title,
      kanji: h.kanji,
      claimed: !!row,
      sparks: BIRTHDAY_SPARKS,
    });
  }
  return out;
}

// Подарок за день рождения: только в сам день, один раз в год, на каждую героиню.
export async function claimBirthday(
  store: D1Store,
  playerId: string,
  heroineId: string,
  today = dayKey(),
): Promise<{ gained: number; sparks: number; echoLine: VoiceLine | null }> {
  if (!birthdaysOn(today.slice(5)).includes(heroineId)) {
    const err = new Error("Сегодня не её день рождения");
    (err as { status?: number }).status = 400;
    throw err;
  }
  const year = Number(today.slice(0, 4));
  const changed = await store.runChanges(
    "INSERT OR IGNORE INTO birthday_gifts (player_id, heroine_id, year, at) VALUES (?1, ?2, ?3, ?4)",
    playerId,
    heroineId,
    year,
    Date.now(),
  );
  if (!changed) {
    const err = new Error("Подарок за этот день рождения уже получен");
    (err as { status?: number }).status = 409;
    throw err;
  }
  const sparks = await creditSparks(store, playerId, BIRTHDAY_SPARKS, "birthday", heroineId);
  return { gained: BIRTHDAY_SPARKS, sparks, echoLine: giftVoiceLine(heroineId) };
}

// Проверка, что у всех героинь есть строки и корректные даты (для теста и meta).
export function voicesCoverage(): { heroines: number; voices: number; missing: string[] } {
  const missing = HEROINES.filter((h) => {
    const v = HEROINE_VOICES[h.id];
    return !v || !/^\d{2}-\d{2}$/.test(v.birthday) || !v.win || !v.lose || !v.gift || !v.night;
  }).map((h) => h.id);
  return { heroines: HEROINES.length, voices: Object.keys(HEROINE_VOICES).length, missing };
}
