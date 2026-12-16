// Бонд-чаты героинь (итерация 6): привязанность растёт за победы с картой
// героини в отряде. Главы открываются по порогам 1 / 5 / 12 побед.
import { BOND_CHATS, BOND_NEEDS, type BondChapter } from "../content/bonds";
import { CARDS, CARD_BY_ID, HEROINES, HEROINE_BY_ID } from "./content";
import { ApiError } from "./game-worker";
import { addEcho, creditSparks, getEcho } from "./economy";
import type { D1Store } from "./d1-store";

export interface BondChapterStatus {
  n: number;
  title: string;
  subtitle: string;
  needWins: number;
  sparks: number;
  echo: number;
  unlocked: boolean;
  read: boolean;
}

export interface BondHeroineView {
  heroineId: string;
  name: string;
  title: string;
  kanji: string;
  accent: string;
  art: string;
  owned: boolean;
  wins: number;
  unread: number;
  chapters: BondChapterStatus[];
}

export interface BondsView {
  heroines: BondHeroineView[];
  totalUnread: number;
  readCount: number;
  totalChapters: number;
}

function heroineArt(heroineId: string): string {
  const card = CARDS.find((c) => c.heroine === heroineId);
  return card?.art ?? "";
}

export async function bondsView(store: D1Store, playerId: string): Promise<BondsView> {
  const winRows = await store.all<{ heroine_id: string; wins: number }>(
    "SELECT heroine_id, wins FROM heroine_wins WHERE player_id = ?1",
    playerId,
  );
  const winsBy = new Map(winRows.map((r) => [r.heroine_id, r.wins]));
  const readRows = await store.all<{ heroine_id: string; chapter: number }>(
    "SELECT heroine_id, chapter FROM bond_reads WHERE player_id = ?1",
    playerId,
  );
  const readSet = new Set(readRows.map((r) => `${r.heroine_id}:${r.chapter}`));
  const ownedRows = await store.all<{ card_id: string }>(
    "SELECT card_id FROM album WHERE player_id = ?1",
    playerId,
  );
  const ownedHeroines = new Set(
    ownedRows.map((r) => CARD_BY_ID.get(r.card_id)?.heroine).filter((h): h is string => !!h),
  );

  const list: BondHeroineView[] = [];
  let totalUnread = 0;
  let readCount = 0;
  for (const h of HEROINES) {
    const chaptersDef = BOND_CHATS[h.id];
    if (!chaptersDef) continue;
    const wins = winsBy.get(h.id) ?? 0;
    const owned = ownedHeroines.has(h.id);
    if (!owned && wins === 0) continue;
    let unread = 0;
    const chapters: BondChapterStatus[] = chaptersDef.map((c, i) => {
      const n = i + 1;
      const read = readSet.has(`${h.id}:${n}`);
      const unlocked = wins >= c.needWins;
      if (unlocked && !read) unread++;
      if (read) readCount++;
      return {
        n,
        title: c.title,
        subtitle: c.subtitle,
        needWins: c.needWins,
        sparks: c.sparks,
        echo: c.echo,
        unlocked,
        read,
      };
    });
    totalUnread += unread;
    list.push({
      heroineId: h.id,
      name: h.name,
      title: h.title,
      kanji: h.kanji,
      accent: h.accent,
      art: heroineArt(h.id),
      owned,
      wins,
      unread,
      chapters,
    });
  }
  list.sort((a, b) => {
    if (a.unread !== b.unread) return b.unread - a.unread;
    if (a.wins !== b.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name, "ru");
  });
  return {
    heroines: list,
    totalUnread,
    readCount,
    totalChapters: HEROINES.length * BOND_NEEDS.length,
  };
}

export interface OpenBondResult {
  heroineId: string;
  heroineName: string;
  chapter: number;
  title: string;
  firstRead: boolean;
  gained: { sparks: number; echo: number };
  sparks: number;
  echo: number;
  wins: number;
  messages: Array<{ from: "h" | "me" | "n"; text: string }>;
}

export async function openBond(
  store: D1Store,
  playerId: string,
  heroineId: string,
  chapter: number,
): Promise<OpenBondResult> {
  const heroine = HEROINE_BY_ID.get(heroineId);
  const defs = BOND_CHATS[heroineId];
  if (!heroine || !defs) throw new ApiError(404, "Героиня не найдена");
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > defs.length) {
    throw new ApiError(400, "Неверная глава бонда");
  }
  const def: BondChapter = defs[chapter - 1];
  const winRow = await store.get<{ wins: number }>(
    "SELECT wins FROM heroine_wins WHERE player_id = ?1 AND heroine_id = ?2",
    playerId,
    heroineId,
  );
  const wins = winRow?.wins ?? 0;
  if (wins < def.needWins) {
    throw new ApiError(400, `Глава откроется после ${def.needWins} побед с этой героиней (сейчас ${wins})`);
  }
  const firstRead = (await store.runChanges(
    "INSERT OR IGNORE INTO bond_reads (player_id, heroine_id, chapter, at) VALUES (?1, ?2, ?3, ?4)",
    playerId,
    heroineId,
    chapter,
    Date.now(),
  )) > 0;
  let gained = { sparks: 0, echo: 0 };
  if (firstRead) {
    await creditSparks(store, playerId, def.sparks, "bond", `${heroineId}:${chapter}`);
    if (def.echo > 0) await addEcho(store, playerId, def.echo);
    gained = { sparks: def.sparks, echo: def.echo };
  }
  const fresh = await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", playerId);
  return {
    heroineId,
    heroineName: heroine.name,
    chapter,
    title: def.title,
    firstRead,
    gained,
    sparks: fresh?.sparks ?? 0,
    echo: await getEcho(store, playerId),
    wins,
    messages: def.messages,
  };
}

// Победа в бою: +1 к привязанности каждой героине из отряда (по одной на героиню).
export async function bondEvent(store: D1Store, playerId: string, cardIds: string[]): Promise<void> {
  const heroines = new Set(cardIds.map((id) => CARD_BY_ID.get(id)?.heroine ?? id.replace(/-\d+$/, "")));
  for (const heroineId of heroines) {
    if (!HEROINE_BY_ID.has(heroineId)) continue;
    await store.run(
      `INSERT INTO heroine_wins (player_id, heroine_id, wins, updated_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT(player_id, heroine_id) DO UPDATE SET wins = wins + 1, updated_at = excluded.updated_at`,
      playerId,
      heroineId,
      Date.now(),
    );
  }
}

export function bondsCoverage(): { heroines: number; total: number; missing: string[]; badNeeds: string[] } {
  const missing: string[] = [];
  const badNeeds: string[] = [];
  let total = 0;
  for (const h of HEROINES) {
    const chats = BOND_CHATS[h.id];
    if (!chats || chats.length !== 3) {
      missing.push(h.id);
      continue;
    }
    total += chats.length;
    chats.forEach((c, i) => {
      if (c.needWins !== BOND_NEEDS[i] || c.messages.length < 3) badNeeds.push(`${h.id}:${i + 1}`);
      if (c.messages.some((m) => !m.text || (m.from === "h" ? m.text.length < 8 : m.text.length < 2))) {
        badNeeds.push(`${h.id}:${i + 1}:text`);
      }
    });
  }
  return { heroines: HEROINES.length, total, missing, badNeeds };
}
