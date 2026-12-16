// Слой D1 для облачной версии. Тот же интерфейс, что у bun:sqlite,
// но каждый вызов — await. Схему создаём при первом обращении.
import { CARDS } from "./content";
import { HEROINE_BY_ID } from "./content";

// VALUES-списки справочников: карточка → героиня, героиня → серия (для SQL-джойнов).
const CARDS_SQL = CARDS.map((c) => `('${c.id}','${c.heroine}')`).join(",");
const HEROINES_SQL = [...HEROINE_BY_ID.values()].map((h) => `('${h.id}','${h.series}')`).join(",");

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

export interface InstanceRow {
  id: string;
  player_id: string;
  card_id: string;
  manifested: number;
  acquired_at: number;
  source: string;
}

export interface NightRow {
  id: string;
  player_id: string;
  day: string;
  theme_id: string;
  cards: string;
  hits: number;
  score: number;
  best: number;
  published_at: number;
}

export interface OfferRow {
  id: string;
  player_id: string;
  kind: string;
  cards: string;
  created_at: number;
  used: number;
}

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT 'Гость', username TEXT, photo TEXT, sparks INTEGER NOT NULL DEFAULT 0, pigment INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_seal TEXT, pity_epic INTEGER NOT NULL DEFAULT 0, pity_legend INTEGER NOT NULL DEFAULT 0, pity_mythic INTEGER NOT NULL DEFAULT 0, chests INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS instances (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, card_id TEXT NOT NULL, manifested INTEGER NOT NULL DEFAULT 0, acquired_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'chest')`,
  `CREATE INDEX IF NOT EXISTS idx_inst_player ON instances(player_id)`,
  `CREATE TABLE IF NOT EXISTS album (player_id TEXT NOT NULL, card_id TEXT NOT NULL, first_at INTEGER NOT NULL, source TEXT, PRIMARY KEY (player_id, card_id))`,
  `CREATE TABLE IF NOT EXISTS offers (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, kind TEXT NOT NULL, cards TEXT NOT NULL, created_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_offers_player ON offers(player_id, used)`,
  `CREATE TABLE IF NOT EXISTS nights (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, day TEXT NOT NULL, theme_id TEXT NOT NULL, cards TEXT NOT NULL, hits INTEGER NOT NULL, score INTEGER NOT NULL, best INTEGER NOT NULL DEFAULT 0, published_at INTEGER NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_nights_day ON nights(player_id, day)`,
  `CREATE TABLE IF NOT EXISTS hall_seals (player_id TEXT NOT NULL, hall_id TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, hall_id, day))`,
  `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, meta TEXT, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS teams (player_id TEXT PRIMARY KEY, slots TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS battle_states (battle_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, stage_id TEXT NOT NULL, state TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_battles_player ON battle_states(player_id, status)`,
  `CREATE TABLE IF NOT EXISTS battle_results (battle_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, stage_id TEXT NOT NULL, win INTEGER NOT NULL, rewards TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_results_stage ON battle_results(player_id, stage_id)`,
  `CREATE TABLE IF NOT EXISTS card_progress (instance_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, card_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 1, xp INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_card_progress_player ON card_progress(player_id)`,
  `CREATE TABLE IF NOT EXISTS card_ranks (player_id TEXT NOT NULL, card_id TEXT NOT NULL, rank INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (player_id, card_id))`,
  `CREATE TABLE IF NOT EXISTS quest_days (player_id TEXT NOT NULL, day TEXT NOT NULL, progress TEXT NOT NULL DEFAULT '{}', PRIMARY KEY (player_id, day))`,
  `CREATE TABLE IF NOT EXISTS quest_claims (player_id TEXT NOT NULL, day TEXT NOT NULL, quest_id TEXT NOT NULL, PRIMARY KEY (player_id, day, quest_id))`,
  `CREATE TABLE IF NOT EXISTS account_xp (player_id TEXT PRIMARY KEY, level INTEGER NOT NULL DEFAULT 1, xp INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS achievement_counters (player_id TEXT NOT NULL, metric TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, metric))`,
  `CREATE TABLE IF NOT EXISTS achievement_claims (player_id TEXT NOT NULL, achievement_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, achievement_id))`,
  `CREATE TABLE IF NOT EXISTS cards_meta (id TEXT PRIMARY KEY, heroine TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS heroines_meta (id TEXT PRIMARY KEY, series TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS memory_days (player_id TEXT NOT NULL, day TEXT NOT NULL, game_no INTEGER NOT NULL, seq TEXT NOT NULL, started_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', score INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, day, game_no))`,
  `CREATE TABLE IF NOT EXISTS stage_clears (player_id TEXT NOT NULL, stage_id TEXT NOT NULL, difficulty TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, stage_id, difficulty))`,
  `CREATE TABLE IF NOT EXISTS pve_farm (player_id TEXT NOT NULL, day TEXT NOT NULL, stage_id TEXT NOT NULL, difficulty TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, day, stage_id, difficulty))`,
  `CREATE TABLE IF NOT EXISTS tower_progress (player_id TEXT PRIMARY KEY, floor INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS trial_progress (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, step INTEGER NOT NULL, progress INTEGER NOT NULL DEFAULT 0, claimed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, heroine_id, step))`,
  // Итерация 4: экономика — журнал искр, эхо, магазин, Stars-платежи.
  `CREATE TABLE IF NOT EXISTS spark_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, delta INTEGER NOT NULL, source TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', balance_after INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_player ON spark_ledger(player_id, id)`,
  `CREATE TABLE IF NOT EXISTS player_echo (player_id TEXT PRIMARY KEY, echo INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS shop_purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, item_kind TEXT NOT NULL, item_id TEXT NOT NULL, day TEXT NOT NULL, price INTEGER NOT NULL, currency TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_shop_daily ON shop_purchases(player_id, item_kind, item_id, day)`,
  `CREATE TABLE IF NOT EXISTS stars_invoices (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, product_id TEXT NOT NULL, card_id TEXT, stars INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS stars_payments (charge_id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL, player_id TEXT NOT NULL, product_id TEXT NOT NULL, card_id TEXT, title TEXT NOT NULL, stars INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'paid', at INTEGER NOT NULL, refunded_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS idx_stars_player ON stars_payments(player_id, at)`,
  `CREATE TABLE IF NOT EXISTS player_passes (player_id TEXT PRIMARY KEY, until INTEGER NOT NULL DEFAULT 0, bought_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pass_days (player_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (player_id, day))`,
  `CREATE TABLE IF NOT EXISTS player_cosmetics (player_id TEXT NOT NULL, item_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, item_id))`,
  `CREATE TABLE IF NOT EXISTS player_portraits (player_id TEXT NOT NULL, card_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, card_id))`,
  // Итерация 5: серия печатей, дни рождения, напоминания бота.
  `CREATE TABLE IF NOT EXISTS player_streaks (player_id TEXT PRIMARY KEY, current INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, last_day TEXT, grace_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS birthday_gifts (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, year INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, heroine_id, year))`,
  `CREATE TABLE IF NOT EXISTS player_notify (player_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS notify_log (player_id TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, day, kind))`,
  `CREATE TABLE IF NOT EXISTS support_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)`,
  // Итерация 6: бонд-чаты, профиль и main, лидерборды, недельные события.
  `CREATE TABLE IF NOT EXISTS heroine_wins (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, wins INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, heroine_id))`,
  `CREATE TABLE IF NOT EXISTS bond_reads (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, chapter INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, heroine_id, chapter))`,
  `CREATE TABLE IF NOT EXISTS player_profile (player_id TEXT PRIMARY KEY, main_card_id TEXT, showcase TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS leaderboard_snapshots (week TEXT NOT NULL, board TEXT NOT NULL, player_id TEXT NOT NULL, name TEXT NOT NULL, main_card_id TEXT, score INTEGER NOT NULL, rank INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (week, board, player_id))`,
  `CREATE TABLE IF NOT EXISTS event_claims (player_id TEXT NOT NULL, event_key TEXT NOT NULL, goal_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, event_key, goal_id))`,
];

export class D1Store {
  private ready: Promise<void> | null = null;

  constructor(private d1: D1Database) {}

  ensure(): Promise<void> {
    if (!this.ready) {
      this.ready = this.d1
        .batch(STATEMENTS.map((sql) => this.d1.prepare(sql)))
        .then(async () => {
          // Миграция старых баз: колонка source в album появилась позже (итерация 2.4),
          // а CREATE TABLE IF NOT EXISTS её в уже созданную таблицу не добавит.
          const albumCols = await this.d1
            .prepare("SELECT name FROM pragma_table_info('album')")
            .bind()
            .all<{ name: string }>();
          const albumHasSource = (albumCols.results ?? []).some((c) => c.name === "source");
          if (!albumHasSource) {
            await this.d1.prepare("ALTER TABLE album ADD COLUMN source TEXT").bind().run();
          }
          // Справочники для SQL-джойнов (серии в достижениях): заливаются один раз.
          await this.d1
            .prepare(
              `INSERT OR IGNORE INTO cards_meta (id, heroine) SELECT * FROM (VALUES ${CARDS_SQL})`,
            )
            .bind()
            .run();
          await this.d1
            .prepare(
              `INSERT OR IGNORE INTO heroines_meta (id, series) SELECT * FROM (VALUES ${HEROINES_SQL})`,
            )
            .bind()
            .run();
          // Старые победы (итерации 1–2) считаем пройденной обычной сложностью.
          await this.d1
            .prepare(
              `INSERT OR IGNORE INTO stage_clears (player_id, stage_id, difficulty, at)
               SELECT player_id, stage_id, 'normal', MIN(at) FROM battle_results WHERE win = 1 GROUP BY player_id, stage_id`,
            )
            .bind()
            .run();
          // Журнал искр (итерация 4): один раз переносим старые операции из log.
          const ledgerCount = await this.d1
            .prepare("SELECT COUNT(*) AS n FROM spark_ledger")
            .bind()
            .first<{ n: number }>();
          if (!ledgerCount?.n) {
            await this.d1
              .prepare(
                `INSERT INTO spark_ledger (player_id, delta, source, ref, balance_after, at)
                 SELECT player_id, amount, kind, COALESCE(meta, ''), 0, at FROM log
                 WHERE kind IN ('start','chest','manifest','night','hall_seal','seal')
                 ORDER BY at ASC, id ASC`,
              )
              .bind()
              .run();
          }
        });
    }
    return this.ready;
  }

  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
    return this.ensure().then(() =>
      this.d1
        .prepare(sql)
        .bind(...params)
        .all<T>()
        .then((r) => r.results ?? []),
    );
  }

  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | null> {
    return this.ensure().then(() =>
      this.d1
        .prepare(sql)
        .bind(...params)
        .first<T>(),
    );
  }

  run(sql: string, ...params: unknown[]): Promise<void> {
    return this.ensure().then(() =>
      this.d1
        .prepare(sql)
        .bind(...params)
        .run()
        .then(() => undefined),
    );
  }

  // Как run, но возвращает число изменённых строк (нужно для идемпотентных вставок).
  runChanges(sql: string, ...params: unknown[]): Promise<number> {
    return this.ensure().then(() =>
      this.d1
        .prepare(sql)
        .bind(...params)
        .run()
        .then((r) => Number((r as { meta?: { changes?: number } } | null)?.meta?.changes ?? 0)),
    );
  }
}
