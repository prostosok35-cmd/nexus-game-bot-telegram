// Напоминания бота (итерация 5): игрок сам включает их в игре (requestWriteAccess).
// Бот пишет не больше одного раза в сутки и только тем, у кого печать ещё не стоит.
import type { D1Store } from "./d1-store";
import { dayKey } from "./content";

const DAY_MS = 86_400_000;

export async function setNotify(store: D1Store, playerId: string, enabled: boolean): Promise<{ enabled: boolean }> {
  await store.run(
    `INSERT INTO player_notify (player_id, enabled, at) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id) DO UPDATE SET enabled = ?2, at = ?3`,
    playerId,
    enabled ? 1 : 0,
    Date.now(),
  );
  return { enabled };
}

export async function notifyEnabled(store: D1Store, playerId: string): Promise<boolean> {
  const row = await store.get<{ enabled: number }>("SELECT enabled FROM player_notify WHERE player_id = ?1", playerId);
  return !!row?.enabled;
}

async function sendMessage(botToken: string, payload: unknown): Promise<boolean> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({ ok: false }))) as { ok?: boolean };
    return !!data.ok;
  } catch {
    return false;
  }
}

// Один вечерний проход: кому напомнить и кому уже нельзя (лимит 1 в сутки).
// Идём по всем включившим напоминания страницами по `limit` (курсор по id),
// чтобы игроки после первой сотни тоже получали напоминание.
export async function runEveningNotify(
  store: D1Store,
  botToken: string,
  webAppUrl: string,
  day = dayKey(),
  limit = 100,
): Promise<{ sent: number; skipped: number; failed: number }> {
  const pageSize = Math.max(1, Math.min(500, limit));
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let cursor = "";
  for (;;) {
    const rows = await store.all<{
      id: string;
      name: string;
      last_seal: string | null;
      current: number | null;
      created_at: number;
    }>(
      `SELECT p.id, p.name, p.last_seal, p.created_at, s.current
       FROM player_notify n
       JOIN players p ON p.id = n.player_id
       LEFT JOIN player_streaks s ON s.player_id = p.id
       WHERE n.enabled = 1 AND p.id > ?1
       ORDER BY p.id LIMIT ?2`,
      cursor,
      pageSize,
    );
    if (rows.length === 0) break;
    cursor = rows[rows.length - 1].id;
    for (const p of rows) {
      if (p.last_seal === day) {
        skipped++;
        continue;
      }
      // Не спамим новых игроков в первый день жизни.
      if (p.created_at && Date.now() - p.created_at < DAY_MS && p.last_seal === null) {
        skipped++;
        continue;
      }
      const claimed = await store.runChanges(
        "INSERT OR IGNORE INTO notify_log (player_id, day, kind, at) VALUES (?1, ?2, 'evening', ?3)",
        p.id,
        day,
        Date.now(),
      );
      if (!claimed) {
        skipped++;
        continue;
      }
      const streak = p.current && p.current > 0 ? `Серия — ${p.current} ${pluralDays(p.current)}. ` : "";
      // Игрок хранится как `tg:<id>`, а Telegram ждёт числовой chat_id.
      const chatId = p.id.startsWith("tg:") ? Number(p.id.slice(3)) : p.id;
      const ok = await sendMessage(botToken, {
        chat_id: chatId,
        text:
          `🌙 <b>Печать ещё не стоит</b>\n\n` +
          `${streak}Загляни в «Ночной альбом» — дневная печать даст +40 искр и +1 эхо.`,
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: [[{ text: "🌙 Открыть игру", web_app: { url: webAppUrl } }]] },
      });
      if (ok) sent++;
      else {
        failed++;
        await store.run("DELETE FROM notify_log WHERE player_id = ?1 AND day = ?2 AND kind = 'evening'", p.id, day);
      }
    }
    if (rows.length < pageSize) break;
  }
  return { sent, skipped, failed };
}

export function pluralDays(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "день";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "дня";
  return "дней";
}
