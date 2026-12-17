// Игровая логика для облачной версии (D1). Зеркало server/game.ts,
// но все обращения к базе — через await. Локальная версия остаётся на bun:sqlite.
import {
  CARDS,
  CARD_BY_ID,
  ECONOMY,
  HALL_AUTHORS,
  HEROINES,
  HEROINE_BY_ID,
  RARITIES,
  SERIES,
  TAGS,
  THEMES,
  WALLPAPERS,
  dayKey,
  dayNumber,
  featuredHeroine,
  themeForDay,
  type Card,
  type Rarity,
  type Theme,
} from "./content";
import type { D1Store, InstanceRow, NightRow, OfferRow, Player } from "./d1-store";
import { questEvent } from "./quests";
import { addEcho, creditSparks, getEcho } from "./economy";
import { ECHO_PER_SEAL } from "../content/balance";
import { STARS_PRODUCTS } from "../content/shop";
import { streakView, touchStreak } from "./streak";
import { birthdayView, giftVoiceLine, lineOfNight } from "./voices";
import { notifyEnabled } from "./notify";
import { ROLE_OF } from "../content/cards";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/* ── базовые выборки ──────────────────────────────────────── */

function toPlayer(row: Record<string, unknown>): Player {
  return {
    id: row.id as string,
    name: row.name as string,
    username: (row.username as string | null) ?? null,
    photo: (row.photo as string | null) ?? null,
    sparks: row.sparks as number,
    pigment: row.pigment as number,
    createdAt: row.created_at as number,
    lastSeal: (row.last_seal as string | null) ?? null,
    pityEpic: row.pity_epic as number,
    pityLegend: row.pity_legend as number,
    pityMythic: row.pity_mythic as number,
    chests: row.chests as number,
  };
}

async function getPlayer(store: D1Store, id: string): Promise<Player | null> {
  const row = await store.get("SELECT * FROM players WHERE id = ?1", id);
  return row ? toPlayer(row) : null;
}

export async function ensurePlayer(
  store: D1Store,
  id: string,
  profile: { name?: string; username?: string | null; photo?: string | null } = {},
): Promise<Player> {
  const existing = await getPlayer(store, id);
  if (existing) {
    if (profile.name && profile.name !== existing.name) {
      await store.run(
        "UPDATE players SET name = ?1, username = ?2, photo = ?3 WHERE id = ?4",
        profile.name,
        profile.username ?? existing.username,
        profile.photo ?? existing.photo,
        id,
      );
      return { ...existing, name: profile.name };
    }
    return existing;
  }

  await store.run(
    `INSERT INTO players (id, name, username, photo, sparks, pigment, created_at)
     VALUES (?1, ?2, ?3, ?4, 0, 0, ?5)`,
    id,
    profile.name || "Гость",
    profile.username ?? null,
    profile.photo ?? null,
    Date.now(),
  );
  await creditSparks(store, id, ECONOMY.startSparks, "start", "стартовый капитал");
  await log(store, id, "start", ECONOMY.startSparks, "стартовый капитал");
  return (await getPlayer(store, id))!;
}

export async function addSparks(store: D1Store, id: string, delta: number, source = "other", ref = "") {
  await creditSparks(store, id, delta, source, ref);
}

async function addPigment(store: D1Store, id: string, delta: number) {
  await store.run(
    "UPDATE players SET pigment = MAX(0, pigment + ?1) WHERE id = ?2",
    Math.round(delta),
    id,
  );
}

async function log(store: D1Store, playerId: string, kind: string, amount: number, meta = "") {
  await store.run(
    "INSERT INTO log (player_id, kind, amount, meta, at) VALUES (?1, ?2, ?3, ?4, ?5)",
    playerId,
    kind,
    amount,
    meta,
    Date.now(),
  );
}

/* ── карточки ─────────────────────────────────────────────── */

export function cardData(card: Card, reveal = false) {
  return {
    id: card.id,
    index: card.index,
    heroine: card.heroine,
    name: card.name,
    rarity: card.rarity,
    tags: card.tags,
    art: card.art,
    lines: reveal ? card.lines : null,
  };
}

export function metaView(authMode: string) {
  return {
    tags: TAGS,
    rarities: RARITIES,
    heroines: HEROINES,
    themes: THEMES,
    series: SERIES,
    wallpapers: WALLPAPERS,
    shop: STARS_PRODUCTS,
    economy: ECONOMY,
    authMode,
  };
}

/* ── состояние игрока ─────────────────────────────────────── */

async function instancesOf(store: D1Store, playerId: string): Promise<InstanceRow[]> {
  return store.all<InstanceRow>(
    "SELECT * FROM instances WHERE player_id = ?1 ORDER BY acquired_at ASC",
    playerId,
  );
}

async function copiesOf(store: D1Store, playerId: string, cardId: string): Promise<number> {
  const row = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM instances WHERE player_id = ?1 AND card_id = ?2",
    playerId,
    cardId,
  );
  return row?.n ?? 0;
}

async function ownedAlbumIds(store: D1Store, playerId: string): Promise<Map<string, number>> {
  const rows = await store.all<{ card_id: string; first_at: number }>(
    "SELECT card_id, first_at FROM album WHERE player_id = ?1",
    playerId,
  );
  return new Map(rows.map((r) => [r.card_id, r.first_at]));
}

export type AlbumStatus = "unknown" | "known" | "owned" | "registered";

// Источник в человеческом виде (GDD 29: альбом помнит, откуда карточка).
const SOURCE_TITLES: Record<string, string> = {
  chest: "шкатулка",
  night: "ночь",
  manifest: "проявка",
  test: "тест",
  shop: "магазин",
  reward: "награда",
};

export async function albumView(store: D1Store, playerId: string) {
  const owned = await ownedAlbumIds(store, playerId);
  const instances = await instancesOf(store, playerId);
  const albumRows = await store.all<{ card_id: string; source: string | null }>(
    "SELECT card_id, source FROM album WHERE player_id = ?1",
    playerId,
  );
  const albumSource = new Map(albumRows.map((r) => [r.card_id, r.source]));
  const progRows = await store.all<{ instance_id: string; level: number }>(
    "SELECT instance_id, level FROM card_progress WHERE player_id = ?1",
    playerId,
  );
  const levelOf = new Map(progRows.map((r) => [r.instance_id, r.level]));
  const rankRows = await store.all<{ card_id: string; rank: number }>(
    "SELECT card_id, rank FROM card_ranks WHERE player_id = ?1",
    playerId,
  );
  const rankOfCard = new Map(rankRows.map((r) => [r.card_id, r.rank]));

  return {
    total: CARDS.length,
    owned: owned.size,
    series: SERIES.map((s) => ({ id: s.id, title: s.title, accent: s.accent })),
    cards: CARDS.map((card) => {
      const mine = instances.filter((i) => i.card_id === card.id);
      const sources = [...new Set(mine.map((i) => i.source))];
      if (sources.length === 0) {
        const s = albumSource.get(card.id);
        if (s) sources.push(s);
      }
      const firstAt = owned.get(card.id) ?? null;
      const manifested = mine.some((i) => i.manifested === 1);
      // unknown — ни записи в альбоме, ни копий; known — известна (запись альбома
      // без живых копий); owned — есть копия; registered — проявлена в зале ночи.
      let status: AlbumStatus;
      if (mine.length > 0) status = manifested ? "registered" : "owned";
      else if (firstAt !== null) status = "known";
      else status = "unknown";
      const series = HEROINE_BY_ID.get(card.heroine)?.series ?? null;
      const base = cardData(card, status === "registered" || (status === "owned" && manifested));
      // Неизвестная карточка: имя и серия скрыты на сервере (силуэт рисует клиент).
      const visible = status !== "unknown";
      return {
        ...base,
        name: visible ? base.name : "???",
        status,
        sources: sources.map((s) => SOURCE_TITLES[s] ?? s),
        firstAt,
        copies: mine.length,
        instanceIds: mine.map((i) => i.id),
        manifested,
        unmanifestedIds: mine.filter((i) => i.manifested === 0).map((i) => i.id),
        role: ROLE_OF[card.heroine] ?? "striker",
        series: visible ? series : null,
        rank: rankOfCard.get(card.id) ?? 1,
        level: mine.length > 0 ? Math.max(...mine.map((i) => levelOf.get(i.id) ?? 1)) : null,
      };
    }),
  };
}

async function nightOfDay(store: D1Store, playerId: string, day: string): Promise<NightRow | null> {
  return store.get<NightRow>("SELECT * FROM nights WHERE player_id = ?1 AND day = ?2", playerId, day);
}

async function nightView(store: D1Store, playerId: string, day: string) {
  const row = await nightOfDay(store, playerId, day);
  if (!row) return null;
  const instanceIds: string[] = JSON.parse(row.cards);
  const cards = (
    await Promise.all(
      instanceIds.map(async (id) => {
        const inst = await store.get<InstanceRow>("SELECT * FROM instances WHERE id = ?1", id);
        const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
        return card ? cardData(card, true) : null;
      }),
    )
  ).filter(Boolean);
  const theme = THEMES.find((t) => t.id === row.theme_id) ?? themeForDay(dayNumber());
  return {
    id: row.id,
    day: row.day,
    theme,
    cards,
    hits: row.hits,
    score: row.score,
    best: row.best,
    publishedAt: row.published_at,
  };
}

function offerView(row: Pick<OfferRow, "id" | "kind" | "cards">) {
  const ids: string[] = JSON.parse(row.cards);
  return {
    id: row.id,
    kind: row.kind,
    cards: ids
      .map((id) => CARD_BY_ID.get(id))
      .filter((c): c is Card => Boolean(c))
      .map((c) => cardData(c)),
  };
}

export async function stateView(store: D1Store, player: Player, authMode: string) {
  const day = dayKey();
  const dn = dayNumber();
  const theme = themeForDay(dn);
  const featured = featuredHeroine(dn);
  const offerRow = await store.get<OfferRow>(
    "SELECT id, kind, cards, created_at, used FROM offers WHERE player_id = ?1 AND used = 0 ORDER BY created_at DESC LIMIT 1",
    player.id,
  );
  const albumCount = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM album WHERE player_id = ?1",
    player.id,
  );
  const sealsToday = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day = ?2",
    player.id,
    day,
  );

  return {
    day,
    player: {
      id: player.id,
      name: player.name,
      photo: player.photo,
      sparks: player.sparks,
      echo: await getEcho(store, player.id),
      pigment: player.pigment,
      chests: player.chests,
      createdAt: player.createdAt,
    },
    theme,
    featured,
    seal: {
      available: player.lastSeal !== day,
      amount: ECONOMY.sealSparks,
    },
    pity: {
      epic: player.pityEpic,
      legend: player.pityLegend,
      mythic: player.pityMythic,
      epicIn: Math.max(1, ECONOMY.pityEpic - player.pityEpic),
      legendIn: Math.max(1, ECONOMY.pityLegendary - player.pityLegend),
      mythIn: Math.max(1, ECONOMY.pityMythic - player.pityMythic),
    },
    night: await nightView(store, player.id, day),
    pendingOffer: offerRow ? offerView(offerRow) : null,
    album: { owned: albumCount?.n ?? 0, total: CARDS.length },
    hallSeals: { used: sealsToday?.n ?? 0, limit: ECONOMY.hallSealLimit },
    streak: await streakView(store, player.id, day),
    birthdays: await birthdayView(store, player.id, day),
    lineOfNight: lineOfNight(dn),
    notify: await notifyEnabled(store, player.id),
    constants: ECONOMY,
    authMode,
  };
}

/* ── шкатулка ─────────────────────────────────────────────── */

function random(): number {
  return Math.random();
}

function weightedRarity(): Rarity {
  const roll = random() * 100;
  let acc = 0;
  const order: Rarity[] = ["common", "rare", "epic", "legendary", "mythic"];
  for (const r of order) {
    acc += RARITIES[r].chance;
    if (roll < acc) return r;
  }
  return "common";
}

function rollRarity(player: Player): Rarity {
  const epicStreak = player.pityEpic + 1;
  const legendStreak = player.pityLegend + 1;
  const mythStreak = player.pityMythic + 1;

  if (mythStreak >= ECONOMY.pityMythic) return "mythic";
  if (legendStreak >= ECONOMY.pityLegendary) {
    return random() < 0.15 ? "mythic" : "legendary";
  }
  if (epicStreak >= ECONOMY.pityEpic) {
    const r = random() * 100;
    return r < 85 ? "epic" : r < 98.6 ? "legendary" : "mythic";
  }
  return weightedRarity();
}

async function applyPity(store: D1Store, player: Player, rarity: Rarity) {
  let pe = player.pityEpic + 1;
  let pl = player.pityLegend + 1;
  let pm = player.pityMythic + 1;
  if (rarity === "mythic") {
    pe = 0;
    pl = 0;
    pm = 0;
  } else if (rarity === "legendary") {
    pe = 0;
    pl = 0;
  } else if (rarity === "epic") {
    pe = 0;
  }
  await store.run(
    "UPDATE players SET pity_epic = ?1, pity_legend = ?2, pity_mythic = ?3 WHERE id = ?4",
    pe,
    pl,
    pm,
    player.id,
  );
}

function sampleUnique(pool: Card[], count: number, weightOf: (c: Card) => number): Card[] {
  const bag = [...pool];
  const out: Card[] = [];
  while (out.length < count && bag.length > 0) {
    const weights = bag.map(weightOf);
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = random() * total;
    let idx = bag.length - 1;
    for (let i = 0; i < bag.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    out.push(bag.splice(idx, 1)[0]);
  }
  return out;
}

export async function openChest(store: D1Store, player: Player, kind: "spark" | "stars", authMode: string) {
  if (kind === "stars") {
    throw new ApiError(400, "Оплата Stars ещё не подключена к боту");
  }
  const cost = ECONOMY.chestSpark;
  if (player.sparks < cost) {
    throw new ApiError(402, `Не хватает искр: нужно ${cost}`);
  }

  const rarity = rollRarity(player);
  const pool = CARDS.filter((c) => c.rarity === rarity);
  const featured = featuredHeroine(dayNumber()).id;
  const weight = (c: Card) => (kind === "stars" && c.heroine === featured ? 2.5 : 1);
  const candidates = sampleUnique(pool.length ? pool : CARDS, 3, weight);
  const idsJson = JSON.stringify(candidates.map((c) => c.id));

  const id = crypto.randomUUID();
  await store.run(
    "INSERT INTO offers (id, player_id, kind, cards, created_at, used) VALUES (?1, ?2, ?3, ?4, ?5, 0)",
    id,
    player.id,
    kind,
    idsJson,
    Date.now(),
  );

  await applyPity(store, player, rarity);
  await addSparks(store, player.id, -cost, "chest", rarity);
  await store.run("UPDATE players SET chests = chests + 1 WHERE id = ?1", player.id);
  await log(store, player.id, "chest", -cost, rarity);
  await questEvent(store, player.id, "chest");

  const fresh = (await getPlayer(store, player.id))!;
  return {
    offer: offerView({ id, kind, cards: idsJson }),
    rarity,
    sparks: fresh.sparks,
    pity: (await stateView(store, fresh, authMode)).pity,
  };
}

export async function pickFromOffer(store: D1Store, player: Player, offerId: string, cardId: string) {
  const offer = await store.get<OfferRow>("SELECT * FROM offers WHERE id = ?1", offerId);

  if (!offer || offer.player_id !== player.id) throw new ApiError(404, "Шкатулка не найдена");
  if (offer.used) throw new ApiError(409, "Эта шкатулка уже открыта");
  if (Date.now() - offer.created_at > 30 * 60 * 1000) throw new ApiError(410, "Шкатулка остыла — открой новую");

  const ids: string[] = JSON.parse(offer.cards);
  if (!ids.includes(cardId)) throw new ApiError(400, "Такой карты в шкатулке нет");

  const card = CARD_BY_ID.get(cardId)!;
  const copies = await copiesOf(store, player.id, cardId);
  const albumRow = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM album WHERE player_id = ?1 AND card_id = ?2",
    player.id,
    cardId,
  );
  const isNew = !albumRow?.n;

  // Claim once: two parallel pick requests must not give two cards from one chest.
  const claimed = await store.runChanges("UPDATE offers SET used = 1 WHERE id = ?1 AND used = 0", offerId);
  if (!claimed) throw new ApiError(409, "Эта шкатулка уже открыта");

  let converted = false;
  let pigment = 0;
  let instanceId: string | null = null;
  if (copies >= ECONOMY.duplicateLimit) {
    converted = true;
    pigment = RARITIES[card.rarity].pigment;
    await addPigment(store, player.id, pigment);
    await log(store, player.id, "pigment", pigment, `${card.id} (лимит копий)`);
  } else {
    instanceId = crypto.randomUUID();
    await store.run(
      "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, 'chest')",
      instanceId,
      player.id,
      cardId,
      Date.now(),
    );
    await store.run(
      "INSERT OR IGNORE INTO album (player_id, card_id, first_at, source) VALUES (?1, ?2, ?3, ?4)",
      player.id,
      cardId,
      Date.now(),
      "chest",
    );
    await log(store, player.id, "card", 0, cardId);
  }

  const fresh = (await getPlayer(store, player.id))!;
  return {
    card: cardData(card, false),
    instanceId,
    isNew,
    converted,
    pigment,
    sparks: fresh.sparks,
    pigmentTotal: fresh.pigment,
    copies: converted ? copies : copies + 1,
  };
}

/* ── проявка ──────────────────────────────────────────────── */

export async function manifestCard(store: D1Store, player: Player, instanceId: string) {
  const inst = await store.get<InstanceRow>("SELECT * FROM instances WHERE id = ?1", instanceId);
  if (!inst || inst.player_id !== player.id) throw new ApiError(404, "Карточка не найдена");

  const card = CARD_BY_ID.get(inst.card_id)!;
  if (inst.manifested) {
    return {
      already: true,
      card: cardData(card, true),
      sparks: player.sparks,
      gained: 0,
      gift: giftVoiceLine(card.heroine),
    };
  }

  await store.run("UPDATE instances SET manifested = 1 WHERE id = ?1", instanceId);
  await addSparks(store, player.id, ECONOMY.manifestSparks, "manifest", card.id);
  await log(store, player.id, "manifest", ECONOMY.manifestSparks, card.id);
  await questEvent(store, player.id, "manifest");

  const fresh = (await getPlayer(store, player.id))!;
  return {
    already: false,
    card: cardData(card, true),
    gained: ECONOMY.manifestSparks,
    sparks: fresh.sparks,
    gift: giftVoiceLine(card.heroine),
  };
}

/* ── ночь ─────────────────────────────────────────────────── */

export function scoreHits(cards: Card[], theme: Theme): number {
  let hits = 0;
  for (const card of cards) {
    for (const tag of theme.tags) {
      if (card.tags.includes(tag)) hits += 1;
    }
  }
  return hits;
}

export function nightSparks(hits: number): number {
  if (hits >= 6) return ECONOMY.nightCap;
  return Math.min(ECONOMY.nightCap, ECONOMY.nightBase + hits * ECONOMY.nightPerHit);
}

export async function publishNight(store: D1Store, player: Player, instanceIds: string[]) {
  if (!Array.isArray(instanceIds) || instanceIds.length !== 3) {
    throw new ApiError(400, "В зале ровно три карточки");
  }
  if (new Set(instanceIds).size !== 3) throw new ApiError(400, "Нужны три разные карточки");

  const day = dayKey();
  const theme = themeForDay(dayNumber());
  const cards: Card[] = [];

  for (const id of instanceIds) {
    const inst = await store.get<InstanceRow>("SELECT * FROM instances WHERE id = ?1", id);
    if (!inst || inst.player_id !== player.id) throw new ApiError(404, "Карточка не найдена");
    if (!inst.manifested) throw new ApiError(400, "Сначала прояви карточку");
    const card = CARD_BY_ID.get(inst.card_id);
    if (!card) throw new ApiError(404, "Карточка не найдена");
    cards.push(card);
  }

  const hits = scoreHits(cards, theme);
  const score = nightSparks(hits);
  const existing = await nightOfDay(store, player.id, day);
  const best = Math.max(existing?.best ?? 0, score);
  const gained = Math.max(0, score - (existing?.best ?? 0));

  if (existing) {
    await store.run(
      "UPDATE nights SET cards = ?1, theme_id = ?2, hits = ?3, score = ?4, best = ?5, published_at = ?6 WHERE id = ?7",
      JSON.stringify(instanceIds),
      theme.id,
      hits,
      score,
      best,
      Date.now(),
      existing.id,
    );
  } else {
    await store.run(
      "INSERT INTO nights (id, player_id, day, theme_id, cards, hits, score, best, published_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
      crypto.randomUUID(),
      player.id,
      day,
      theme.id,
      JSON.stringify(instanceIds),
      hits,
      score,
      best,
      Date.now(),
    );
  }

  if (gained > 0) {
    await addSparks(store, player.id, gained, "night", theme.id);
    await log(store, player.id, "night", gained, `${theme.id} ${hits}/6`);
  }

  const fresh = (await getPlayer(store, player.id))!;
  return {
    night: await nightView(store, player.id, day),
    hits,
    score,
    gained,
    sparks: fresh.sparks,
  };
}

export async function nightById(store: D1Store, id: string) {
  const row = await store.get<NightRow>("SELECT * FROM nights WHERE id = ?1", id);
  if (!row) return null;
  const player = await getPlayer(store, row.player_id);
  const cards = (
    await Promise.all(
      (JSON.parse(row.cards) as string[]).map(async (instanceId) => {
        const inst = await store.get<InstanceRow>("SELECT * FROM instances WHERE id = ?1", instanceId);
        const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
        return card ? cardData(card, true) : null;
      }),
    )
  ).filter(Boolean);
  return {
    id: row.id,
    day: row.day,
    theme: THEMES.find((t) => t.id === row.theme_id) ?? THEMES[0],
    cards,
    hits: row.hits,
    score: row.score,
    author: player?.name ?? "Гость",
  };
}

/* ── чужие залы ───────────────────────────────────────────── */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickHallCards(theme: Theme, rng: () => number): Card[] {
  const chosen: Card[] = [];
  const hasThemeTag = (c: Card) => c.tags.some((t) => theme.tags.includes(t));
  for (let slot = 0; slot < 3; slot++) {
    const wantMatch = rng() < 0.66;
    const pool = CARDS.filter((c) => !chosen.includes(c) && (!wantMatch || hasThemeTag(c)));
    const fallback = CARDS.filter((c) => !chosen.includes(c));
    const bag = pool.length ? pool : fallback;
    chosen.push(bag[Math.floor(rng() * bag.length)]);
  }
  return chosen;
}

export async function hallsView(store: D1Store, playerId: string, day: string) {
  const dn = dayNumber(new Date(`${day}T12:00:00`));
  const theme = themeForDay(dn);
  const rng = mulberry32(dn * 7919 + 13);
  const authors = [...HALL_AUTHORS]
    .map((a, i) => ({ a, k: rng() + i * 0.0001 }))
    .sort((x, y) => x.k - y.k)
    .slice(0, 4)
    .map((x) => x.a);

  const sealedRows = await store.all<{ hall_id: string }>(
    "SELECT hall_id FROM hall_seals WHERE player_id = ?1 AND day = ?2",
    playerId,
    day,
  );
  const sealed = new Set(sealedRows.map((r) => r.hall_id));

  const halls = authors.map((author, i) => {
    const cards = pickHallCards(theme, rng);
    const hits = scoreHits(cards, theme);
    return {
      id: `h-${day}-${i}`,
      author,
      cards: cards.map((c) => cardData(c)),
      hits,
      score: nightSparks(hits),
      sealed: sealed.has(`h-${day}-${i}`),
    };
  });

  return { day, theme, halls };
}

export async function sealHall(store: D1Store, player: Player, hallId: string, day: string) {
  const usedRow = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day = ?2",
    player.id,
    day,
  );
  const used = usedRow?.n ?? 0;
  if (used >= ECONOMY.hallSealLimit) throw new ApiError(429, "На сегодня печати кончились");

  const alreadyRow = await store.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND hall_id = ?2 AND day = ?3",
    player.id,
    hallId,
    day,
  );
  if (alreadyRow?.n) throw new ApiError(409, "Ты уже оставил печать в этом зале");

  await store.run(
    "INSERT INTO hall_seals (player_id, hall_id, day, at) VALUES (?1, ?2, ?3, ?4)",
    player.id,
    hallId,
    day,
    Date.now(),
  );
  await addSparks(store, player.id, ECONOMY.hallSealSparks, "hall_seal", hallId);
  await log(store, player.id, "hall_seal", ECONOMY.hallSealSparks, hallId);

  const fresh = (await getPlayer(store, player.id))!;
  return {
    gained: ECONOMY.hallSealSparks,
    sparks: fresh.sparks,
    used: used + 1,
    limit: ECONOMY.hallSealLimit,
  };
}

/* ── ежедневная печать ────────────────────────────────────── */

export async function dailySeal(store: D1Store, player: Player) {
  const day = dayKey();
  if (player.lastSeal === day) throw new ApiError(409, "Печать за сегодня уже стоит");
  await store.run("UPDATE players SET last_seal = ?1 WHERE id = ?2", day, player.id);
  await addSparks(store, player.id, ECONOMY.sealSparks, "seal", day);
  await log(store, player.id, "seal", ECONOMY.sealSparks, day);
  const echo = await addEcho(store, player.id, ECHO_PER_SEAL);
  const streak = await touchStreak(store, player.id, day);
  const fresh = (await getPlayer(store, player.id))!;
  return { gained: ECONOMY.sealSparks, sparks: fresh.sparks, echo, streak };
}

/* ── разбор дубликата ─────────────────────────────────────── */

export async function dismantle(store: D1Store, player: Player, instanceId: string) {
  const inst = await store.get<InstanceRow>("SELECT * FROM instances WHERE id = ?1", instanceId);
  if (!inst || inst.player_id !== player.id) throw new ApiError(404, "Карточка не найдена");
  const card = CARD_BY_ID.get(inst.card_id)!;
  const copies = await copiesOf(store, player.id, inst.card_id);
  if (copies <= 1) throw new ApiError(400, "Последнюю копию не разбираем — она держит альбом");
  if (card.rarity === "mythic") throw new ApiError(400, "Мифические в пигмент не разбираются");

  const todayNight = await nightOfDay(store, player.id, dayKey());
  if (todayNight && (JSON.parse(todayNight.cards) as string[]).includes(instanceId)) {
    throw new ApiError(400, "Эта копия стоит в сегодняшней ночи");
  }

  const pigment = RARITIES[card.rarity].pigment;
  await store.run("DELETE FROM instances WHERE id = ?1", instanceId);
  await addPigment(store, player.id, pigment);
  await log(store, player.id, "pigment", pigment, `разбор ${card.id}`);
  await questEvent(store, player.id, "dismantle");
  const fresh = (await getPlayer(store, player.id))!;
  return { pigment, pigmentTotal: fresh.pigment };
}
