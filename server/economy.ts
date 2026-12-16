// Экономика (итерация 4): журнал искр с источником, эхо, единая точка изменения
// баланса. Все начисления и списания идут через creditSparks — тогда ни одна
// операция не остаётся без записи (GDD 36).
import type { D1Store } from "./d1-store";

// Человеческие названия источников для экрана истории.
export const LEDGER_SOURCE_TITLES: Record<string, string> = {
  start: "стартовый капитал",
  chest: "шкатулка",
  manifest: "проявка тумана",
  night: "ночной зал",
  hall_seal: "печать в чужом зале",
  seal: "дневная печать",
  stage: "первое прохождение этапа",
  farm: "повтор этапа",
  tower: "башня",
  trial: "испытание героини",
  quest: "дневное задание",
  achievement: "достижение",
  memory: "память ночи",
  shop: "магазин",
  pass: "лунный пропуск",
  stars: "покупка за Stars",
  refund: "возврат",
  streak: "серия печатей",
  birthday: "день рождения героини",
  bond: "бонд-чат героини",
  event: "событие недели",
  other: "операция",
};

export interface LedgerEntry {
  id: number;
  delta: number;
  source: string;
  sourceTitle: string;
  ref: string;
  balanceAfter: number;
  at: number;
}

export interface LedgerView {
  entries: LedgerEntry[];
}

// Меняет баланс искр игрока и пишет строку журнала. Возвращает новый баланс.
// Отрицательный delta не уводит баланс ниже нуля (MAX(0, ...) в SQL).
export async function creditSparks(
  store: D1Store,
  playerId: string,
  delta: number,
  source: string,
  ref = "",
): Promise<number> {
  const d = Math.round(delta);
  await store.run("UPDATE players SET sparks = MAX(0, sparks + ?1) WHERE id = ?2", d, playerId);
  const row = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  const balance = row?.sparks ?? 0;
  await store.run(
    "INSERT INTO spark_ledger (player_id, delta, source, ref, balance_after, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    playerId,
    d,
    source,
    ref,
    balance,
    Date.now(),
  );
  return balance;
}

// Последние операции игрока: новые сверху.
export async function ledgerView(store: D1Store, playerId: string, limit = 50): Promise<LedgerView> {
  const capped = Math.max(1, Math.min(200, Math.round(limit)));
  const rows = await store.all<{
    id: number;
    delta: number;
    source: string;
    ref: string | null;
    balance_after: number;
    at: number;
  }>(
    "SELECT id, delta, source, ref, balance_after, at FROM spark_ledger WHERE player_id = ?1 ORDER BY id DESC LIMIT ?2",
    playerId,
    capped,
  );
  return {
    entries: rows.map((r) => ({
      id: r.id,
      delta: r.delta,
      source: r.source,
      sourceTitle: LEDGER_SOURCE_TITLES[r.source] ?? r.source,
      ref: r.ref ?? "",
      balanceAfter: r.balance_after,
      at: r.at,
    })),
  };
}

// ── эхо (валюта архива; с событий в итерации 6, пока заглушка — дневная печать) ──

export async function getEcho(store: D1Store, playerId: string): Promise<number> {
  const row = await store.get<{ echo: number }>("SELECT echo FROM player_echo WHERE player_id = ?1", playerId);
  return row?.echo ?? 0;
}

export async function addEcho(store: D1Store, playerId: string, delta: number): Promise<number> {
  const d = Math.round(delta);
  await store.run(
    `INSERT INTO player_echo (player_id, echo) VALUES (?1, MAX(0, ?2))
     ON CONFLICT(player_id) DO UPDATE SET echo = MAX(0, echo + ?2)`,
    playerId,
    d,
  );
  return getEcho(store, playerId);
}
