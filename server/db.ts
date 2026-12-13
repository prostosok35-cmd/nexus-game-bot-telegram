import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { ECONOMY } from "./content";

const dbPath = process.env.NOYUME_DB ?? "data/noyume.db";
if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });

export const db = new Database(dbPath, { create: true });
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS players (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL DEFAULT 'Гость',
  username    TEXT,
  photo       TEXT,
  sparks      INTEGER NOT NULL DEFAULT 0,
  pigment     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  last_seal   TEXT,
  pity_epic   INTEGER NOT NULL DEFAULT 0,
  pity_legend INTEGER NOT NULL DEFAULT 0,
  pity_mythic INTEGER NOT NULL DEFAULT 0,
  chests      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS instances (
  id          TEXT PRIMARY KEY,
  player_id   TEXT NOT NULL,
  card_id     TEXT NOT NULL,
  manifested  INTEGER NOT NULL DEFAULT 0,
  acquired_at INTEGER NOT NULL,
  source      TEXT NOT NULL DEFAULT 'chest'
);
CREATE INDEX IF NOT EXISTS idx_inst_player ON instances(player_id);

CREATE TABLE IF NOT EXISTS album (
  player_id TEXT NOT NULL,
  card_id   TEXT NOT NULL,
  first_at  INTEGER NOT NULL,
  source    TEXT,
  PRIMARY KEY (player_id, card_id)
);

CREATE TABLE IF NOT EXISTS offers (
  id         TEXT PRIMARY KEY,
  player_id  TEXT NOT NULL,
  kind       TEXT NOT NULL,
  cards      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_offers_player ON offers(player_id, used);

CREATE TABLE IF NOT EXISTS nights (
  id           TEXT PRIMARY KEY,
  player_id    TEXT NOT NULL,
  day          TEXT NOT NULL,
  theme_id     TEXT NOT NULL,
  cards        TEXT NOT NULL,
  hits         INTEGER NOT NULL,
  score        INTEGER NOT NULL,
  best         INTEGER NOT NULL DEFAULT 0,
  published_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_nights_day ON nights(player_id, day);

CREATE TABLE IF NOT EXISTS hall_seals (
  player_id TEXT NOT NULL,
  hall_id   TEXT NOT NULL,
  day       TEXT NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (player_id, hall_id, day)
);

CREATE TABLE IF NOT EXISTS log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  kind      TEXT NOT NULL,
  amount    INTEGER NOT NULL DEFAULT 0,
  meta      TEXT,
  at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS card_progress (
  instance_id TEXT PRIMARY KEY,
  player_id   TEXT NOT NULL,
  card_id     TEXT NOT NULL,
  level       INTEGER NOT NULL DEFAULT 1,
  xp          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_card_progress_player ON card_progress(player_id);

CREATE TABLE IF NOT EXISTS card_ranks (
  player_id TEXT NOT NULL,
  card_id   TEXT NOT NULL,
  rank      INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (player_id, card_id)
);

CREATE TABLE IF NOT EXISTS quest_days (
  player_id TEXT NOT NULL,
  day       TEXT NOT NULL,
  progress  TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (player_id, day)
);

CREATE TABLE IF NOT EXISTS quest_claims (
  player_id TEXT NOT NULL,
  day       TEXT NOT NULL,
  quest_id  TEXT NOT NULL,
  PRIMARY KEY (player_id, day, quest_id)
);

CREATE TABLE IF NOT EXISTS account_xp (
  player_id TEXT PRIMARY KEY,
  level     INTEGER NOT NULL DEFAULT 1,
  xp        INTEGER NOT NULL DEFAULT 0
);
`);

export interface Player {
  id: string;
  name: string;
  username: string | null;
  photo: string | null;
  sparks: number;
  pigment: number;
  createdAt: number;
  lastSeal: string | null;
  pityEpic: number;
  pityLegend: number;
  pityMythic: number;
  chests: number;
}

type PlayerRow = {
  id: string;
  name: string;
  username: string | null;
  photo: string | null;
  sparks: number;
  pigment: number;
  created_at: number;
  last_seal: string | null;
  pity_epic: number;
  pity_legend: number;
  pity_mythic: number;
  chests: number;
};

const toPlayer = (row: PlayerRow): Player => ({
  id: row.id,
  name: row.name,
  username: row.username,
  photo: row.photo,
  sparks: row.sparks,
  pigment: row.pigment,
  createdAt: row.created_at,
  lastSeal: row.last_seal,
  pityEpic: row.pity_epic,
  pityLegend: row.pity_legend,
  pityMythic: row.pity_mythic,
  chests: row.chests,
});

const selectPlayer = db.query<PlayerRow, [string]>("SELECT * FROM players WHERE id = ?1");

export function getPlayer(id: string): Player | null {
  const row = selectPlayer.get(id);
  return row ? toPlayer(row) : null;
}

export function ensurePlayer(
  id: string,
  profile: { name?: string; username?: string | null; photo?: string | null } = {},
): Player {
  const existing = getPlayer(id);
  if (existing) {
    if (profile.name && profile.name !== existing.name) {
      db.query("UPDATE players SET name = ?1, username = ?2, photo = ?3 WHERE id = ?4").run(
        profile.name,
        profile.username ?? existing.username,
        profile.photo ?? existing.photo,
        id,
      );
      return { ...existing, name: profile.name };
    }
    return existing;
  }

  const insert = db.query(
    `INSERT INTO players (id, name, username, photo, sparks, pigment, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)`,
  );
  insert.run(
    id,
    profile.name || "Гость",
    profile.username ?? null,
    profile.photo ?? null,
    ECONOMY.startSparks,
    Date.now(),
  );
  log(id, "start", ECONOMY.startSparks, "стартовый капитал");
  return getPlayer(id)!;
}

export function setSparks(id: string, value: number) {
  db.query("UPDATE players SET sparks = ?1 WHERE id = ?2").run(Math.max(0, Math.round(value)), id);
}

export function addSparks(id: string, delta: number) {
  db.query("UPDATE players SET sparks = MAX(0, sparks + ?1) WHERE id = ?2").run(Math.round(delta), id);
}

export function addPigment(id: string, delta: number) {
  db.query("UPDATE players SET pigment = MAX(0, pigment + ?1) WHERE id = ?2").run(Math.round(delta), id);
}

export function log(playerId: string, kind: string, amount: number, meta = "") {
  db.query("INSERT INTO log (player_id, kind, amount, meta, at) VALUES (?1, ?2, ?3, ?4, ?5)").run(
    playerId,
    kind,
    amount,
    meta,
    Date.now(),
  );
}

export function wipePlayer(playerId: string) {
  db.query("DELETE FROM instances WHERE player_id = ?1").run(playerId);
  db.query("DELETE FROM album WHERE player_id = ?1").run(playerId);
  db.query("DELETE FROM offers WHERE player_id = ?1").run(playerId);
  db.query("DELETE FROM nights WHERE player_id = ?1").run(playerId);
  db.query("DELETE FROM hall_seals WHERE player_id = ?1").run(playerId);
  db.query("DELETE FROM log WHERE player_id = ?1").run(playerId);
  db.query(
    `UPDATE players SET sparks = ?1, pigment = 0, last_seal = NULL, pity_epic = 0,
     pity_legend = 0, pity_mythic = 0, chests = 0 WHERE id = ?2`,
  ).run(ECONOMY.startSparks, playerId);
}
