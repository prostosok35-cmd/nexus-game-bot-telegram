// Профиль и «мой main» (итерация 6): витрина из трёх карточек, любимая героиня,
// статистика. Менять витрину можно только из своих карточек альбома.
import { CARDS, CARD_BY_ID, HEROINE_BY_ID, dayKey } from "./content";
import { ApiError } from "./game-worker";
import { streakView } from "./streak";
import type { D1Store } from "./d1-store";

export interface ProfileCard {
  id: string;
  name: string;
  rarity: string;
  heroine: string;
  heroineName: string;
  art: string;
}

export interface ProfileStats {
  albumOwned: number;
  albumTotal: number;
  wins: number;
  towerFloor: number;
  trialsDone: number;
  streakCurrent: number;
  streakBest: number;
  level: number;
  echo: number;
  createdAt: number;
}

export interface ProfileView {
  playerId: string;
  name: string;
  photo: string | null;
  main: ProfileCard | null;
  showcase: Array<ProfileCard | null>;
  stats: ProfileStats;
  ownedCards?: ProfileCard[];
}

function profileCard(cardId: string | null | undefined): ProfileCard | null {
  if (!cardId) return null;
  const c = CARD_BY_ID.get(cardId);
  if (!c) return null;
  return {
    id: c.id,
    name: c.name,
    rarity: c.rarity,
    heroine: c.heroine,
    heroineName: HEROINE_BY_ID.get(c.heroine)?.name ?? c.heroine,
    art: c.art,
  };
}

interface ProfileRow {
  main_card_id: string | null;
  showcase: string;
  updated_at: number;
}

async function ownedSet(store: D1Store, playerId: string): Promise<Set<string>> {
  const rows = await store.all<{ card_id: string }>("SELECT card_id FROM album WHERE player_id = ?1", playerId);
  return new Set(rows.map((r) => r.card_id));
}

async function statsOf(store: D1Store, playerId: string, createdAt: number): Promise<ProfileStats> {
  const album = await store.get<{ n: number }>("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1", playerId);
  const wins = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM battle_results WHERE player_id = ?1 AND win = 1",
    playerId,
  );
  const tower = await store.get<{ floor: number }>(
    "SELECT floor FROM tower_progress WHERE player_id = ?1",
    playerId,
  );
  const trials = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM trial_progress WHERE player_id = ?1 AND claimed = 1",
    playerId,
  );
  const level = await store.get<{ level: number }>(
    "SELECT level FROM account_xp WHERE player_id = ?1",
    playerId,
  );
  const echo = await store.get<{ echo: number }>("SELECT echo FROM player_echo WHERE player_id = ?1", playerId);
  const streak = await streakView(store, playerId, dayKey());
  return {
    albumOwned: album?.n ?? 0,
    albumTotal: CARDS.length,
    wins: wins?.n ?? 0,
    towerFloor: tower?.floor ?? 0,
    trialsDone: trials?.n ?? 0,
    streakCurrent: streak.current,
    streakBest: streak.best,
    level: level?.level ?? 1,
    echo: echo?.echo ?? 0,
    createdAt,
  };
}

export async function profileView(store: D1Store, playerId: string): Promise<ProfileView> {
  const player = await store.get<{ id: string; name: string; photo: string | null; created_at: number }>(
    "SELECT id, name, photo, created_at FROM players WHERE id = ?1",
    playerId,
  );
  if (!player) throw new ApiError(404, "Игрок не найден");
  const row = await store.get<ProfileRow>(
    "SELECT main_card_id, showcase, updated_at FROM player_profile WHERE player_id = ?1",
    playerId,
  );
  const owned = await ownedSet(store, playerId);
  let showcaseIdsRaw: string[] = [];
  if (row) {
    try {
      const parsed = JSON.parse(row.showcase);
      if (Array.isArray(parsed)) showcaseIdsRaw = parsed.filter((x): x is string => typeof x === "string");
    } catch {
      showcaseIdsRaw = [];
    }
  }
  const showcase: Array<ProfileCard | null> = [0, 1, 2].map((i) => {
    const id = showcaseIdsRaw[i];
    if (!id || !owned.has(id)) return null;
    return profileCard(id) ?? null;
  });
  const mainId = row?.main_card_id && owned.has(row.main_card_id) ? row.main_card_id : null;
  const ownedCards = [...owned]
    .map((id) => profileCard(id))
    .filter((c): c is ProfileCard => !!c)
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));
  return {
    playerId,
    name: player.name,
    photo: player.photo ?? null,
    main: profileCard(mainId),
    showcase,
    stats: await statsOf(store, playerId, player.created_at),
    ownedCards,
  };
}

export interface SaveProfileInput {
  mainCardId?: string | null;
  showcase?: string[];
}

export async function saveProfile(store: D1Store, playerId: string, input: SaveProfileInput): Promise<ProfileView> {
  const owned = await ownedSet(store, playerId);
  const showcaseInput = Array.isArray(input.showcase) ? input.showcase : [];
  if (showcaseInput.length > 3) throw new ApiError(400, "В витрине не больше трёх карточек");
  const showcase: string[] = [];
  for (const id of showcaseInput) {
    if (typeof id !== "string" || !CARD_BY_ID.has(id)) throw new ApiError(400, "Карточка витрины не найдена");
    if (!owned.has(id)) throw new ApiError(400, "Этой карточки нет в твоём альбоме");
    if (!showcase.includes(id)) showcase.push(id);
  }
  const existing = await store.get<{ main_card_id: string | null }>(
    "SELECT main_card_id FROM player_profile WHERE player_id = ?1",
    playerId,
  );
  // Если поле mainCardId не передано — оставляем прежний main; null очищает.
  let mainCardId: string | null = input.mainCardId === undefined ? existing?.main_card_id ?? null : input.mainCardId;
  if (mainCardId === "") mainCardId = null;
  if (mainCardId !== null) {
    if (!CARD_BY_ID.has(mainCardId) || !owned.has(mainCardId)) {
      throw new ApiError(400, "Main можно выбрать только из своих карточек");
    }
  }
  await store.run(
    `INSERT INTO player_profile (player_id, main_card_id, showcase, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(player_id) DO UPDATE SET main_card_id = excluded.main_card_id, showcase = excluded.showcase, updated_at = excluded.updated_at`,
    playerId,
    mainCardId,
    JSON.stringify(showcase),
    Date.now(),
  );
  const view = await profileView(store, playerId);
  return view;
}

// Публичная витрина для будущих ссылок и шеринга: без списка всех карт и без личных балансов.
export async function publicProfile(store: D1Store, playerId: string): Promise<ProfileView | null> {
  try {
    const view = await profileView(store, playerId);
    return { ...view, ownedCards: undefined };
  } catch {
    return null;
  }
}
