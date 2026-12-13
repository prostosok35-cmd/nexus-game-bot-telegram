// Боевой API-слой (D1): состав отряда, старт/ход/просмотр боя, главы.
// Вся игровая логика — здесь и в battle-engine; клиент только выбирает действия.
import { CARD_BY_ID, HEROINE_BY_ID } from "./content";
import { CARD_DEFS, getCardDef, ROLE_OF } from "../content/cards";
import { statsWithProgress } from "../content/balance";
import { CHAPTERS, enemySpecsFor, getStage } from "../content/chapters";
import { applyAction, BattleRuleError, startBattle, synergyStatsMul, type BattleAction, type EngineState, type SynergyMember, type UnitSpec } from "./battle-engine";
import type { D1Store } from "./d1-store";
import { ApiError } from "./game-worker";
import { addBattleXp, rankOf } from "./progression";
import { questEvent } from "./quests";
import { achievementEvent } from "./achievements";

const MAX_TEAM = 3;
const FIRST_SEED = 1_000_000;

export interface TeamView {
  slots: (string | null)[];
}

export async function getTeam(store: D1Store, playerId: string): Promise<TeamView> {
  const row = await store.get<{ slots: string }>("SELECT slots FROM teams WHERE player_id = ?1", playerId);
  const slots: (string | null)[] = row ? (JSON.parse(row.slots) as (string | null)[]) : [null, null, null];
  while (slots.length < MAX_TEAM) slots.push(null);
  return { slots: slots.slice(0, MAX_TEAM) };
}

export async function setTeam(store: D1Store, playerId: string, instanceIds: string[]): Promise<TeamView> {
  if (!Array.isArray(instanceIds)) throw new ApiError(400, "Нужен массив instanceIds");
  if (instanceIds.length === 0 || instanceIds.length > MAX_TEAM) {
    throw new ApiError(400, `Отряд — от 1 до ${MAX_TEAM} карточек`);
  }
  if (new Set(instanceIds).size !== instanceIds.length) throw new ApiError(400, "Дубликаты в отряде");

  const rows = await store.all<{ id: string; card_id: string }>(
    `SELECT id, card_id FROM instances WHERE player_id = ?1`,
    playerId,
  );
  const owned = new Map(rows.map((r) => [r.id, r.card_id]));
  for (const id of instanceIds) {
    if (!owned.has(id)) throw new ApiError(403, "Карточка не в инвентаре");
    if (!getCardDef(owned.get(id)!)) throw new ApiError(400, "У карточки нет боевых статов");
  }
  const slots = [...instanceIds];
  while (slots.length < MAX_TEAM) slots.push(null);
  await store.run(
    `INSERT INTO teams (player_id, slots) VALUES (?1, ?2)
     ON CONFLICT(player_id) DO UPDATE SET slots = excluded.slots`,
    playerId,
    JSON.stringify(slots),
  );
  return { slots };
}

async function heroSpec(store: D1Store, playerId: string, instanceId: string, cardId: string, i: number): Promise<UnitSpec> {
  const def = getCardDef(cardId);
  if (!def) throw new ApiError(400, `Нет статов для карточки ${cardId}`);
  const card = CARD_BY_ID.get(cardId);
  const [prog, rank] = await Promise.all([
    store
      .get<{ level: number }>("SELECT level FROM card_progress WHERE instance_id = ?1", instanceId)
      .then((r) => r?.level ?? 1),
    rankOf(store, playerId, cardId),
  ]);
  return {
    uid: `h${i}`,
    name: card?.name ?? def.id,
    side: "team",
    kind: "hero",
    stats: statsWithProgress(def.stats, prog, rank),
    basic: { id: `${def.id}-basic`, name: "Базовая атака", kind: "damage", power: 1, cost: 0 },
    active: { ...def.active, cost: 50 },
  };
}

// Состав синергий отряда: роли и серии — по cardId, теги — по определению карточки.
function synergyFor(
  store: D1Store,
  instanceIds: string[],
  owned: Map<string, string>,
): { atk: number; hp: number } {
  const members: SynergyMember[] = [];
  for (const id of instanceIds) {
    const cardId = owned.get(id);
    if (!cardId) continue;
    const card = CARD_BY_ID.get(cardId);
    if (!card) continue;
    members.push({ role: ROLE_OF[card.heroine] ?? "striker", series: card.heroine ? seriesOf(card.heroine) : "", tags: card.tags });
  }
  return synergyStatsMul(members);
}

function seriesOf(heroineId: string): string {
  // Серия = «вселенная» героини; хранится в content.ts (HEROINES).
  const h = HEROINE_BY_ID.get(heroineId);
  return h?.series ?? "";
}

function freshSeed(playerId: string): number {
  // Детерминированный, но уникальный на бой: хэш игрока + тики.
  let h = FIRST_SEED;
  for (let i = 0; i < playerId.length; i++) h = (Math.imul(h ^ playerId.charCodeAt(i), 2654435761) >>> 0);
  return (h ^ Date.now()) >>> 0 || FIRST_SEED;
}

export interface BattleStartResult {
  battleId: string;
  state: EngineState;
  stageId: string;
  defaultTeam?: boolean;
}

// Команда по умолчанию (задача 2.8): если игрок не собирал отряд, берём
// сильнейших по рангу/уровню, не сохраняя выбор.
async function strongestInstances(store: D1Store, playerId: string): Promise<string[]> {
  const rows = await store.all<{ id: string }>(
    `SELECT i.id FROM instances i
     LEFT JOIN card_progress cp ON cp.instance_id = i.id
     LEFT JOIN card_ranks cr ON cr.player_id = i.player_id AND cr.card_id = i.card_id
     WHERE i.player_id = ?1
     ORDER BY COALESCE(cr.rank, 1) DESC, COALESCE(cp.level, 1) DESC, i.acquired_at ASC
     LIMIT ${MAX_TEAM}`,
    playerId,
  );
  return rows.map((r) => r.id);
}

export async function startBattleApi(store: D1Store, playerId: string, stageId: string): Promise<BattleStartResult> {
  const stage = getStage(stageId);
  if (!stage) throw new ApiError(404, "Этап не найден");
  const team = await getTeam(store, playerId);
  let instanceIds = team.slots.filter((s): s is string => !!s);
  let defaultTeam = false;
  if (instanceIds.length === 0) {
    instanceIds = await strongestInstances(store, playerId);
    if (instanceIds.length === 0) throw new ApiError(400, "Сначала собери отряд");
    defaultTeam = true;
  }

  const rows = await store.all<{ id: string; card_id: string }>(
    `SELECT id, card_id FROM instances WHERE player_id = ?1`,
    playerId,
  );
  const owned = new Map(rows.map((r) => [r.id, r.card_id]));
  const heroes = await Promise.all(
    instanceIds.map(async (id, i) => {
      const cardId = owned.get(id);
      if (!cardId) throw new ApiError(403, "Карточка не в инвентаре");
      return heroSpec(store, playerId, id, cardId, i);
    }),
  );

  const seed = freshSeed(playerId);
  await questEvent(store, playerId, "battle");
  const synergy = synergyFor(store, instanceIds, owned);
  const state = startBattle({ seed, team: heroes, enemies: enemySpecsFor(stage), synergy });
  const battleId = `b-${seed.toString(36)}-${Date.now().toString(36)}`;
  await store.run(
    `INSERT INTO battle_states (battle_id, player_id, stage_id, state, seq, status, created_at)
     VALUES (?1, ?2, ?3, ?4, 0, 'active', ?5)`,
    battleId,
    playerId,
    stageId,
    JSON.stringify(state),
    Date.now(),
  );
  return { battleId, state, stageId, defaultTeam };
}

export interface BattleView {
  battleId: string;
  stageId: string;
  status: EngineState["status"];
  state: EngineState;
}

export async function battleView(store: D1Store, playerId: string, battleId: string): Promise<BattleView> {
  const row = await store.get<{ battle_id: string; player_id: string; stage_id: string; state: string; status: string }>(
    "SELECT * FROM battle_states WHERE battle_id = ?1",
    battleId,
  );
  if (!row || row.player_id !== playerId) throw new ApiError(404, "Бой не найден");
  return {
    battleId: row.battle_id,
    stageId: row.stage_id,
    status: row.status as EngineState["status"],
    state: JSON.parse(row.state) as EngineState,
  };
}

export interface BattleStepResult extends BattleView {
  events: ReturnType<typeof applyAction>["events"];
  rewards?: { sparks: number };
}

export async function battleAction(
  store: D1Store,
  playerId: string,
  battleId: string,
  action: BattleAction,
): Promise<BattleStepResult> {
  const row = await store.get<{ battle_id: string; player_id: string; stage_id: string; state: string; status: string; seq: number }>(
    "SELECT * FROM battle_states WHERE battle_id = ?1",
    battleId,
  );
  if (!row || row.player_id !== playerId) throw new ApiError(404, "Бой не найден");
  if (row.status !== "active") throw new ApiError(409, "Бой уже завершён");
  // Состав, с которым бой начинался (нужен для XP выжившим).
  const teamRow = await store.get<{ slots: string }>("SELECT slots FROM teams WHERE player_id = ?1", playerId);
  const battleInstanceIds = ((teamRow ? (JSON.parse(teamRow.slots) as (string | null)[]) : []) as (string | null)[]).filter(
    (s): s is string => !!s,
  );

  const state = JSON.parse(row.state) as EngineState;
  let events: ReturnType<typeof applyAction>["events"];
  try {
    const r = applyAction(state, action);
    events = r.events;
  } catch (err) {
    if (err instanceof BattleRuleError) throw new ApiError(400, err.message);
    throw err;
  }

  const stage = getStage(row.stage_id)!;
  let rewards: { sparks: number } | undefined;
  const win = state.status === "win";
  if (state.status !== "active") {
    if (win) {
      // Награда за первое прохождение этапа.
      const cleared = await store.get(
        "SELECT 1 AS x FROM battle_results WHERE player_id = ?1 AND stage_id = ?2 AND win = 1",
        playerId,
        stage.id,
      );
      if (!cleared) {
        await store.run("UPDATE players SET sparks = sparks + ?1 WHERE id = ?2", stage.reward, playerId);
        rewards = { sparks: stage.reward };
      }
      // XP выжившим героям команды (задача 2.1).
      const survivors = battleInstanceIds.filter((id, i) => {
        const u = state.units.find((x) => x.uid === `h${i}`);
        return u?.alive;
      });
      if (survivors.length > 0) await addBattleXp(store, playerId, survivors, stage.chapter);
      await questEvent(store, playerId, "win");
      await achievementEvent(store, playerId, "win");
      await store.run(
        `INSERT INTO battle_results (battle_id, player_id, stage_id, win, rewards, at)
         VALUES (?1, ?2, ?3, 1, ?4, ?5)
         ON CONFLICT(battle_id) DO NOTHING`,
        battleId,
        playerId,
        stage.id,
        JSON.stringify(rewards ?? { sparks: 0 }),
        Date.now(),
      );
    }
    await store.run(
      "UPDATE battle_states SET state = ?1, seq = seq + 1, status = ?2 WHERE battle_id = ?3",
      JSON.stringify(state),
      state.status,
      battleId,
    );
    return { battleId, stageId: row.stage_id, status: state.status, state, events, rewards };
  }

  await store.run(
    "UPDATE battle_states SET state = ?1, seq = seq + 1 WHERE battle_id = ?2",
    JSON.stringify(state),
    battleId,
  );
  return { battleId, stageId: row.stage_id, status: state.status, state, events };
}

export interface ChaptersView {
  chapters: {
    id: string;
    title: string;
    stages: { id: string; index: number; title: string; enemyKinds: string[]; reward: number; cleared: boolean }[];
  }[];
}

export async function chaptersView(store: D1Store, playerId: string): Promise<ChaptersView> {
  const rows = await store.all<{ stage_id: string }>(
    "SELECT DISTINCT stage_id FROM battle_results WHERE player_id = ?1 AND win = 1",
    playerId,
  );
  const cleared = new Set(rows.map((r) => r.stage_id));
  return {
    chapters: CHAPTERS.map((ch) => ({
      id: ch.id,
      title: ch.title,
      stages: ch.stages.map((s) => ({
        id: s.id,
        index: s.index,
        title: s.title,
        enemyKinds: s.enemyIds.map((id) => {
          const spec = enemySpecsFor(s).find((e) => e.uid === id);
          return spec?.kind ?? "normal";
        }),
        reward: s.reward,
        cleared: cleared.has(s.id),
      })),
    })),
  };
}

export interface SynergyPreview {
  members: { instanceId: string; cardId: string; name: string; role: string }[];
  atk: number;
  hp: number;
  lines: string[];
}

// Превью синергий текущего отряда (для экрана команды).
export async function synergiesView(store: D1Store, playerId: string): Promise<SynergyPreview> {
  const team = await getTeam(store, playerId);
  const instanceIds = team.slots.filter((s): s is string => !!s);
  const rows = await store.all<{ id: string; card_id: string }>(
    "SELECT id, card_id FROM instances WHERE player_id = ?1",
    playerId,
  );
  const owned = new Map(rows.map((r) => [r.id, r.card_id]));
  const members: SynergyPreview["members"] = [];
  const synMembers: SynergyMember[] = [];
  for (const id of instanceIds) {
    const cardId = owned.get(id);
    if (!cardId) continue;
    const card = CARD_BY_ID.get(cardId);
    if (!card) continue;
    const role = ROLE_OF[card.heroine] ?? "striker";
    members.push({ instanceId: id, cardId, name: card.name, role });
    synMembers.push({ role, series: HEROINE_BY_ID.get(card.heroine)?.series ?? "", tags: card.tags });
  }
  const mul = synergyStatsMul(synMembers);
  const lines: string[] = [];
  const byRole = new Map<string, number>();
  for (const m of synMembers) byRole.set(m.role, (byRole.get(m.role) ?? 0) + 1);
  for (const [role, n] of byRole) {
    if (n >= 3) lines.push(`3 × ${ROLE_TITLES[role]}: +15% атака, +5% здоровье`);
    else if (n === 2) lines.push(`2 × ${ROLE_TITLES[role]}: +8% атака`);
  }
  const bySeries = new Map<string, number>();
  for (const m of synMembers) bySeries.set(m.series, (bySeries.get(m.series) ?? 0) + 1);
  for (const [series, n] of bySeries) {
    if (n >= 3 && series) lines.push(`3 карты серии ${series}: +10% атака`);
  }
  return { members, atk: mul.atk, hp: mul.hp, lines };
}

const ROLE_TITLES: Record<string, string> = {
  guard: "страж",
  striker: "удар",
  support: "поддержка",
  controller: "контроль",
  sniper: "снайпер",
  summoner: "призыв",
};

// Реэкспорт для клиента: defs карточек идут открытыми статами (GDD: честные числа).
export const allCardDefs = CARD_DEFS;
