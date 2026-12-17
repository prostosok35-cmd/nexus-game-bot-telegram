// Задания и XP аккаунта (итерация 2, задача 2.5). Сброс дневных целей — по
// дате при первом запросе (по образцу dailySeal). Логика только на сервере.
import { DAILY_QUESTS, accountXpForLevel, type QuestDef } from "../content/balance";
import { dayKey } from "./content";
import { ApiError } from "./game-worker";
import { creditSparks } from "./economy";
import type { D1Store } from "./d1-store";

export interface QuestState {
  id: string;
  title: string;
  goal: number;
  progress: number;
  claimed: boolean;
  sparks: number;
  xp: number;
}

export interface QuestsView {
  day: string;
  quests: QuestState[];
  account: { level: number; xp: number; xpNext: number };
}

// ── хранилище ───────────────────────────────────────────────
// quest_days(player_id, day, progress_json) — счётчики дня;
// quest_claims(player_id, day, quest_id) — что забрано;
// account_xp(player_id, level, xp) — прогресс аккаунта.

async function ensureAccountXp(store: D1Store, playerId: string): Promise<{ level: number; xp: number }> {
  const row = await store.get<{ level: number; xp: number }>(
    "SELECT level, xp FROM account_xp WHERE player_id = ?1",
    playerId,
  );
  if (row) return row;
  await store.run("INSERT OR IGNORE INTO account_xp (player_id, level, xp) VALUES (?1, 1, 0)", playerId);
  return { level: 1, xp: 0 };
}

export async function addAccountXp(store: D1Store, playerId: string, gain: number) {
  const cur = await ensureAccountXp(store, playerId);
  let level = cur.level;
  let xp = cur.xp + gain;
  while (xp >= accountXpForLevel(level)) {
    xp -= accountXpForLevel(level);
    level += 1;
  }
  await store.run(
    "UPDATE account_xp SET level = ?1, xp = ?2 WHERE player_id = ?3",
    level,
    xp,
    playerId,
  );
}

export async function questEvent(store: D1Store, playerId: string, kind: string, count = 1) {
  if (!DAILY_QUESTS.some((q) => q.id === kind)) return;
  const day = dayKey();
  const row = await store.get<{ progress: string }>(
    "SELECT progress FROM quest_days WHERE player_id = ?1 AND day = ?2",
    playerId,
    day,
  );
  const progress = row ? (JSON.parse(row.progress) as Record<string, number>) : {};
  progress[kind] = (progress[kind] ?? 0) + count;
  const json = JSON.stringify(progress);
  if (row) {
    await store.run(
      "UPDATE quest_days SET progress = ?1 WHERE player_id = ?2 AND day = ?3",
      json,
      playerId,
      day,
    );
  } else {
    await store.run(
      "INSERT INTO quest_days (player_id, day, progress) VALUES (?1, ?2, ?3)",
      playerId,
      day,
      json,
    );
  }
}

export async function questsView(store: D1Store, playerId: string): Promise<QuestsView> {
  const day = dayKey();
  const row = await store.get<{ progress: string }>(
    "SELECT progress FROM quest_days WHERE player_id = ?1 AND day = ?2",
    playerId,
    day,
  );
  const progress = row ? (JSON.parse(row.progress) as Record<string, number>) : {};
  const claims = await store.all<{ quest_id: string }>(
    "SELECT quest_id FROM quest_claims WHERE player_id = ?1 AND day = ?2",
    playerId,
    day,
  );
  const claimed = new Set(claims.map((c) => c.quest_id));
  const account = await ensureAccountXp(store, playerId);
  return {
    day,
    quests: DAILY_QUESTS.map((q: QuestDef) => ({
      id: q.id,
      title: q.title,
      goal: q.goal,
      progress: Math.min(progress[q.id] ?? 0, q.goal),
      claimed: claimed.has(q.id),
      sparks: q.sparks,
      xp: q.xp,
    })),
    account: { level: account.level, xp: account.xp, xpNext: accountXpForLevel(account.level) },
  };
}

export async function claimQuest(store: D1Store, playerId: string, questId: string) {
  const def = DAILY_QUESTS.find((q) => q.id === questId);
  if (!def) throw new ApiError(404, "Задание не найдено");
  const day = dayKey();
  const view = await questsView(store, playerId);
  const state = view.quests.find((q) => q.id === questId)!;
  if (state.progress < def.goal) throw new ApiError(400, "Задание ещё не выполнено");
  if (state.claimed) throw new ApiError(409, "Награда уже забрана");

  const changed = await store.runChanges(
    "INSERT OR IGNORE INTO quest_claims (player_id, day, quest_id) VALUES (?1, ?2, ?3)",
    playerId,
    day,
    questId,
  );
  if (!changed) throw new ApiError(409, "Награда уже забрана");
  await creditSparks(store, playerId, def.sparks, "quest", questId);
  await addAccountXp(store, playerId, def.xp);

  const fresh = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  return {
    questId,
    sparks: def.sparks,
    xp: def.xp,
    totalSparks: fresh?.sparks ?? 0,
    account: (await questsView(store, playerId)).account,
  };
}
