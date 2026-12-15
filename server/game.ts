import {
  CARDS,
  CARD_BY_ID,
  ECONOMY,
  HALL_AUTHORS,
  HEROINES,
  HEROINE_BY_ID,
  SERIES,
  WALLPAPERS,
  RARITIES,
  TAGS,
  THEMES,
  dayKey,
  dayNumber,
  featuredHeroine,
  themeForDay,
  type Card,
  type Rarity,
  type TagId,
  type Theme,
} from "./content";
import { STARS_PRODUCTS } from "../content/shop";
import {
  addPigment,
  addSparks,
  db,
  getPlayer,
  log,
  type Player,
} from "./db";
import { AUTH_MODE } from "./auth";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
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

export function metaView() {
  return {
    tags: TAGS,
    rarities: RARITIES,
    heroines: HEROINES,
    themes: THEMES,
    series: SERIES,
    wallpapers: WALLPAPERS,
    shop: STARS_PRODUCTS,
    economy: ECONOMY,
    authMode: AUTH_MODE,
  };
}

/* ── состояние игрока ─────────────────────────────────────── */

export interface InstanceRow {
  id: string;
  player_id: string;
  card_id: string;
  manifested: number;
  acquired_at: number;
  source: string;
}

const instancesOf = db.query<InstanceRow, [string]>(
  "SELECT * FROM instances WHERE player_id = ?1 ORDER BY acquired_at ASC",
);

const copiesOf = db.query<{ n: number }, [string, string]>(
  "SELECT COUNT(*) AS n FROM instances WHERE player_id = ?1 AND card_id = ?2",
);

export function ownedInstances(playerId: string): InstanceRow[] {
  return instancesOf.all(playerId);
}

export function albumView(playerId: string) {
  const rows = db
    .query<{ card_id: string; first_at: number }, [string]>(
      "SELECT card_id, first_at FROM album WHERE player_id = ?1",
    )
    .all(playerId);
  const owned = new Map(rows.map((r) => [r.card_id, r.first_at]));
  const instances = ownedInstances(playerId);

  return {
    total: CARDS.length,
    owned: owned.size,
    cards: CARDS.map((card) => {
      const mine = instances.filter((i) => i.card_id === card.id);
      return {
        ...cardData(card, mine.some((i) => i.manifested === 1)),
        owned: owned.has(card.id),
        firstAt: owned.get(card.id) ?? null,
        copies: mine.length,
        instanceIds: mine.map((i) => i.id),
        manifested: mine.some((i) => i.manifested === 1),
        unmanifestedIds: mine.filter((i) => i.manifested === 0).map((i) => i.id),
      };
    }),
  };
}

const nightOfDay = db.query<
  {
    id: string;
    player_id: string;
    day: string;
    theme_id: string;
    cards: string;
    hits: number;
    score: number;
    best: number;
    published_at: number;
  },
  [string, string]
>("SELECT * FROM nights WHERE player_id = ?1 AND day = ?2");

function nightView(playerId: string, day: string) {
  const row = nightOfDay.get(playerId, day);
  if (!row) return null;
  const instanceIds: string[] = JSON.parse(row.cards);
  const cards = instanceIds
    .map((id) => {
      const inst = db
        .query<InstanceRow, [string]>("SELECT * FROM instances WHERE id = ?1")
        .get(id);
      const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
      return card ? cardData(card, true) : null;
    })
    .filter(Boolean);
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

const pendingOffer = db.query<
  { id: string; kind: string; cards: string; created_at: number },
  [string]
>("SELECT id, kind, cards, created_at FROM offers WHERE player_id = ?1 AND used = 0 ORDER BY created_at DESC LIMIT 1");

function offerView(row: { id: string; kind: string; cards: string; created_at: number }) {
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

export function stateView(player: Player) {
  const day = dayKey();
  const dn = dayNumber();
  const theme = themeForDay(dn);
  const featured = featuredHeroine(dn);
  const offer = pendingOffer.get(player.id);
  const albumRows = db
    .query<{ n: number }, [string]>("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1")
    .get(player.id);
  const sealsToday = db
    .query<{ n: number }, [string]>("SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day = ?2")
    .get(player.id, day);

  return {
    day,
    player: {
      id: player.id,
      name: player.name,
      photo: player.photo,
      sparks: player.sparks,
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
    night: nightView(player.id, day),
    pendingOffer: offer ? offerView(offer) : null,
    album: { owned: albumRows?.n ?? 0, total: CARDS.length },
    hallSeals: { used: sealsToday?.n ?? 0, limit: ECONOMY.hallSealLimit },
    constants: ECONOMY,
    authMode: AUTH_MODE,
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

function applyPity(player: Player, rarity: Rarity) {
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
  db.query(
    "UPDATE players SET pity_epic = ?1, pity_legend = ?2, pity_mythic = ?3 WHERE id = ?4",
  ).run(pe, pl, pm, player.id);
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

export function openChest(player: Player, kind: "spark" | "stars") {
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

  const id = crypto.randomUUID();
  db.query(
    "INSERT INTO offers (id, player_id, kind, cards, created_at, used) VALUES (?1, ?2, ?3, ?4, ?5, 0)",
  ).run(id, player.id, kind, JSON.stringify(candidates.map((c) => c.id)), Date.now());

  applyPity(player, rarity);
  addSparks(player.id, -cost);
  db.query("UPDATE players SET chests = chests + 1 WHERE id = ?1").run(player.id);
  log(player.id, "chest", -cost, rarity);

  const fresh = getPlayer(player.id)!;
  return {
    offer: offerView({ id, kind, cards: JSON.stringify(candidates.map((c) => c.id)), created_at: Date.now() }),
    rarity,
    sparks: fresh.sparks,
    pity: stateView(fresh).pity,
  };
}

export function pickFromOffer(player: Player, offerId: string, cardId: string) {
  const offer = db
    .query<{ id: string; player_id: string; cards: string; used: number; created_at: number }, [string]>(
      "SELECT * FROM offers WHERE id = ?1",
    )
    .get(offerId);

  if (!offer || offer.player_id !== player.id) throw new ApiError(404, "Шкатулка не найдена");
  if (offer.used) throw new ApiError(409, "Эта шкатулка уже открыта");
  if (Date.now() - offer.created_at > 30 * 60 * 1000) throw new ApiError(410, "Шкатулка остыла — открой новую");

  const ids: string[] = JSON.parse(offer.cards);
  if (!ids.includes(cardId)) throw new ApiError(400, "Такой карты в шкатулке нет");

  const card = CARD_BY_ID.get(cardId)!;
  const copies = copiesOf.get(player.id, cardId)?.n ?? 0;
  const isNew = !db
    .query<{ n: number }, [string, string]>("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1 AND card_id = ?2")
    .get(player.id, cardId)?.n;

  db.query("UPDATE offers SET used = 1 WHERE id = ?1").run(offerId);

  // Больше трёх копий на руках не держим: лишняя сразу уходит в пигмент.
  let converted = false;
  let pigment = 0;
  let instanceId: string | null = null;
  if (copies >= ECONOMY.duplicateLimit) {
    converted = true;
    pigment = RARITIES[card.rarity].pigment;
    addPigment(player.id, pigment);
    log(player.id, "pigment", pigment, `${card.id} (лимит копий)`);
  } else {
    instanceId = crypto.randomUUID();
    db.query(
      "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, 'chest')",
    ).run(instanceId, player.id, cardId, Date.now());
    db.query("INSERT OR IGNORE INTO album (player_id, card_id, first_at) VALUES (?1, ?2, ?3)").run(
      player.id,
      cardId,
      Date.now(),
    );
    log(player.id, "card", 0, cardId);
  }

  const fresh = getPlayer(player.id)!;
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

export function manifestCard(player: Player, instanceId: string) {
  const inst = db
    .query<InstanceRow, [string]>("SELECT * FROM instances WHERE id = ?1")
    .get(instanceId);
  if (!inst || inst.player_id !== player.id) throw new ApiError(404, "Карточка не найдена");

  const card = CARD_BY_ID.get(inst.card_id)!;
  if (inst.manifested) {
    return { already: true, card: cardData(card, true), sparks: player.sparks, gained: 0 };
  }

  db.query("UPDATE instances SET manifested = 1 WHERE id = ?1").run(instanceId);
  addSparks(player.id, ECONOMY.manifestSparks);
  log(player.id, "manifest", ECONOMY.manifestSparks, card.id);

  const fresh = getPlayer(player.id)!;
  return {
    already: false,
    card: cardData(card, true),
    gained: ECONOMY.manifestSparks,
    sparks: fresh.sparks,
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

export function publishNight(player: Player, instanceIds: string[]) {
  if (!Array.isArray(instanceIds) || instanceIds.length !== 3) {
    throw new ApiError(400, "В зале ровно три карточки");
  }
  if (new Set(instanceIds).size !== 3) throw new ApiError(400, "Нужны три разные карточки");

  const day = dayKey();
  const theme = themeForDay(dayNumber());
  const cards: Card[] = [];

  for (const id of instanceIds) {
    const inst = db.query<InstanceRow, [string]>("SELECT * FROM instances WHERE id = ?1").get(id);
    if (!inst || inst.player_id !== player.id) throw new ApiError(404, "Карточка не найдена");
    if (!inst.manifested) throw new ApiError(400, "Сначала прояви карточку");
    const card = CARD_BY_ID.get(inst.card_id);
    if (!card) throw new ApiError(404, "Карточка не найдена");
    cards.push(card);
  }

  const hits = scoreHits(cards, theme);
  const score = nightSparks(hits);
  const existing = nightOfDay.get(player.id, day);
  const best = Math.max(existing?.best ?? 0, score);
  const gained = Math.max(0, score - (existing?.best ?? 0));

  if (existing) {
    db.query(
      "UPDATE nights SET cards = ?1, theme_id = ?2, hits = ?3, score = ?4, best = ?5, published_at = ?6 WHERE id = ?7",
    ).run(JSON.stringify(instanceIds), theme.id, hits, score, best, Date.now(), existing.id);
  } else {
    db.query(
      "INSERT INTO nights (id, player_id, day, theme_id, cards, hits, score, best, published_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    ).run(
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
    addSparks(player.id, gained);
    log(player.id, "night", gained, `${theme.id} ${hits}/6`);
  }

  const fresh = getPlayer(player.id)!;
  return {
    night: nightView(player.id, day),
    hits,
    score,
    gained,
    sparks: fresh.sparks,
  };
}

export function nightById(id: string) {
  const row = db
    .query<
      { id: string; player_id: string; day: string; theme_id: string; cards: string; hits: number; score: number; best: number; published_at: number },
      [string]
    >("SELECT * FROM nights WHERE id = ?1")
    .get(id);
  if (!row) return null;
  const player = getPlayer(row.player_id);
  const cards = JSON.parse(row.cards)
    .map((instanceId: string) => {
      const inst = db
        .query<InstanceRow, [string]>("SELECT * FROM instances WHERE id = ?1")
        .get(instanceId);
      const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
      return card ? cardData(card, true) : null;
    })
    .filter(Boolean);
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

export function hallsView(playerId: string, day: string) {
  const dn = dayNumber(new Date(`${day}T12:00:00`));
  const theme = themeForDay(dn);
  const rng = mulberry32(dn * 7919 + 13);
  const authors = [...HALL_AUTHORS]
    .map((a, i) => ({ a, k: rng() + i * 0.0001 }))
    .sort((x, y) => x.k - y.k)
    .slice(0, 4)
    .map((x) => x.a);

  const sealedRows = db
    .query<{ hall_id: string }, [string, string]>("SELECT hall_id FROM hall_seals WHERE player_id = ?1 AND day = ?2")
    .all(playerId, day);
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

export function sealHall(player: Player, hallId: string, day: string) {
  const used = db
    .query<{ n: number }, [string, string]>("SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day = ?2")
    .get(player.id, day)?.n ?? 0;
  if (used >= ECONOMY.hallSealLimit) throw new ApiError(429, "На сегодня печати кончились");

  const already = db
    .query<{ n: number }, [string, string, string]>(
      "SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND hall_id = ?2 AND day = ?3",
    )
    .get(player.id, hallId, day)?.n;
  if (already) throw new ApiError(409, "Ты уже оставил печать в этом зале");

  db.query("INSERT INTO hall_seals (player_id, hall_id, day, at) VALUES (?1, ?2, ?3, ?4)").run(
    player.id,
    hallId,
    day,
    Date.now(),
  );
  addSparks(player.id, ECONOMY.hallSealSparks);
  log(player.id, "hall_seal", ECONOMY.hallSealSparks, hallId);

  const fresh = getPlayer(player.id)!;
  return {
    gained: ECONOMY.hallSealSparks,
    sparks: fresh.sparks,
    used: used + 1,
    limit: ECONOMY.hallSealLimit,
  };
}

/* ── ежедневная печать ────────────────────────────────────── */

export function dailySeal(player: Player) {
  const day = dayKey();
  if (player.lastSeal === day) throw new ApiError(409, "Печать за сегодня уже стоит");
  db.query("UPDATE players SET last_seal = ?1 WHERE id = ?2").run(day, player.id);
  addSparks(player.id, ECONOMY.sealSparks);
  log(player.id, "seal", ECONOMY.sealSparks, day);
  const fresh = getPlayer(player.id)!;
  return { gained: ECONOMY.sealSparks, sparks: fresh.sparks };
}

/* ── разбор дубликата ─────────────────────────────────────── */

export function dismantle(player: Player, instanceId: string) {
  const inst = db.query<InstanceRow, [string]>("SELECT * FROM instances WHERE id = ?1").get(instanceId);
  if (!inst || inst.player_id !== player.id) throw new ApiError(404, "Карточка не найдена");
  const card = CARD_BY_ID.get(inst.card_id)!;
  const copies = copiesOf.get(player.id, inst.card_id)?.n ?? 0;
  if (copies <= 1) throw new ApiError(400, "Последнюю копию не разбираем — она держит альбом");
  if (card.rarity === "mythic") throw new ApiError(400, "Мифические в пигмент не разбираются");

  // Экземпляр, который стоит в сегодняшней ночи, не разбираем: иначе зал потеряет карточку.
  const todayNight = nightOfDay.get(player.id, dayKey());
  if (todayNight && (JSON.parse(todayNight.cards) as string[]).includes(instanceId)) {
    throw new ApiError(400, "Эта копия стоит в сегодняшней ночи");
  }

  const pigment = RARITIES[card.rarity].pigment;
  db.query("DELETE FROM instances WHERE id = ?1").run(instanceId);
  addPigment(player.id, pigment);
  log(player.id, "pigment", pigment, `разбор ${card.id}`);
  const fresh = getPlayer(player.id)!;
  return { pigment, pigmentTotal: fresh.pigment };
}

export function tagTitle(tag: TagId): string {
  return TAGS[tag]?.title ?? tag;
}

export function heroineName(id: string): string {
  return HEROINE_BY_ID.get(id)?.name ?? id;
}
