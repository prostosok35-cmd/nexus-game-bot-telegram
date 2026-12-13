// Прогрессия карточек (итерация 2): уровни 1..10, XP с боёв, merge ★1..★5.
// Числа — в content/balance.ts; правки только через задачу баланса (2.6).
import { COPIES_FOR_RANK, MAX_LEVEL, MAX_RANK, xpForLevel, xpPerWin } from "../content/balance";
import { ApiError } from "./game-worker";
import type { D1Store } from "./d1-store";

export interface CardProgress {
  instanceId: string;
  cardId: string;
  level: number;
  xp: number;
}

export async function ensureProgress(store: D1Store, playerId: string, instanceId: string): Promise<CardProgress> {
  const inst = await store.get<{ card_id: string }>(
    "SELECT card_id FROM instances WHERE id = ?1 AND player_id = ?2",
    instanceId,
    playerId,
  );
  if (!inst) throw new ApiError(404, "Карточка не найдена");
  const existing = await store.get<{ level: number; xp: number }>(
    "SELECT level, xp FROM card_progress WHERE instance_id = ?1",
    instanceId,
  );
  if (existing) return { instanceId, cardId: inst.card_id, level: existing.level, xp: existing.xp };
  await store.run(
    "INSERT OR IGNORE INTO card_progress (player_id, instance_id, card_id, level, xp) VALUES (?1, ?2, ?3, 1, 0)",
    playerId,
    instanceId,
    inst.card_id,
  );
  return { instanceId, cardId: inst.card_id, level: 1, xp: 0 };
}

export async function progressOf(store: D1Store, playerId: string, instanceId: string): Promise<CardProgress> {
  const inst = await store.get<{ card_id: string }>(
    "SELECT card_id FROM instances WHERE id = ?1 AND player_id = ?2",
    instanceId,
    playerId,
  );
  if (!inst) throw new ApiError(404, "Карточка не найдена");
  const row = await store.get<{ level: number; xp: number }>(
    "SELECT level, xp FROM card_progress WHERE instance_id = ?1",
    instanceId,
  );
  return { instanceId, cardId: inst.card_id, level: row?.level ?? 1, xp: row?.xp ?? 0 };
}

// XP одной карточке: капаем по уровню, переносим остаток на следующий.
export async function addBattleXp(store: D1Store, playerId: string, instanceIds: string[], chapter: number) {
  const gain = xpPerWin(chapter);
  for (const instanceId of instanceIds) {
    const inst = await store.get<{ card_id: string }>(
      "SELECT card_id FROM instances WHERE id = ?1 AND player_id = ?2",
      instanceId,
      playerId,
    );
    if (!inst) continue;
    const row = await store.get<{ level: number; xp: number }>(
      "SELECT level, xp FROM card_progress WHERE instance_id = ?1",
      instanceId,
    );
    let level = row?.level ?? 1;
    let xp = (row?.xp ?? 0) + gain;
    while (level < MAX_LEVEL && xp >= xpForLevel(level)) {
      xp -= xpForLevel(level);
      level += 1;
    }
    if (level >= MAX_LEVEL) xp = 0;
    await store.run(
      `INSERT INTO card_progress (player_id, instance_id, card_id, level, xp) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(instance_id) DO UPDATE SET level = excluded.level, xp = excluded.xp`,
      playerId,
      instanceId,
      inst.card_id,
      level,
      xp,
    );
  }
}

/* ── merge (задача 2.2) ───────────────────────────────────── */

export interface MergeResult {
  cardId: string;
  rank: number;
  consumed: string[];
  keptId: string;
}

export async function rankOf(store: D1Store, playerId: string, cardId: string): Promise<number> {
  // Ранг храним на экземпляре-«старейшине» карточки: ранг один на все копии cardId.
  const row = await store.get<{ rank: number }>(
    `SELECT cp.rank AS rank FROM card_ranks cp
     WHERE cp.player_id = ?1 AND cp.card_id = ?2`,
    playerId,
    cardId,
  );
  return row?.rank ?? 1;
}

export async function mergeCard(
  store: D1Store,
  playerId: string,
  cardId: string,
): Promise<MergeResult> {
  const rank = await rankOf(store, playerId, cardId);
  if (rank >= MAX_RANK) throw new ApiError(400, "Максимальный ранг — пять звёзд");
  const need = COPIES_FOR_RANK[rank + 1];
  if (!need) throw new ApiError(400, "Неверный ранг");

  const rows = await store.all<{ id: string; manifested: number }>(
    "SELECT id, manifested FROM instances WHERE player_id = ?1 AND card_id = ?2 ORDER BY acquired_at ASC",
    playerId,
    cardId,
  );
  if (rows.length < need) {
    throw new ApiError(400, `Нужно ${need} копий, есть ${rows.length}`);
  }

  // Держим в ночи? Проявленные (manifested) копии не трогаем: проявка даёт искры
  // и ночь, списываем непроявленные сначала, потом проявленные.
  const consumable = rows.filter((r) => !r.manifested);
  const spare = [...consumable, ...rows.filter((r) => !!r.manifested)].slice(0, need - 1);
  // Остаются: одна копия (старейшая не списанная). Списываем need − 1.
  const keepId = rows.find((r) => !spare.some((s) => s.id === r.id))!.id;

  for (const s of spare) {
    await store.run("DELETE FROM card_progress WHERE instance_id = ?1", s.id);
    await store.run("DELETE FROM instances WHERE id = ?1", s.id);
  }

  await store.run(
    `INSERT INTO card_ranks (player_id, card_id, rank) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id, card_id) DO UPDATE SET rank = excluded.rank`,
    playerId,
    cardId,
    rank + 1,
  );

  return { cardId, rank: rank + 1, consumed: spare.map((s) => s.id), keptId: keepId };
}
