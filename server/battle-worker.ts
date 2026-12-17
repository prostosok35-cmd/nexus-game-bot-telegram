// Боевой API-слой (D1): состав отряда, старт/ход/просмотр боя, главы.
// Вся игровая логика — здесь и в battle-engine; клиент только выбирает действия.
import { CARD_BY_ID, HEROINE_BY_ID } from "./content";
import { CARD_DEFS, getCardDef, ROLE_OF } from "../content/cards";
import {
  DAILY_FARM_LIMIT,
  DIFFICULTIES,
  REPEAT_REWARD_MIN,
  REPEAT_REWARD_MUL,
  difficultyDef,
  statsWithProgress,
  type DifficultyId,
} from "../content/balance";
import { CHAPTERS, enemySpecsFor, getStage } from "../content/chapters";
import { getTowerStage, towerEnemySpecs, towerFloor, towerFloors, TOWER_FLOORS, TOWER_CHECKPOINT_EVERY } from "../content/tower";
import { dayKey } from "./content";
import { applyAction, BattleRuleError, startBattle, synergyStatsMul, type BattleAction, type EngineState, type SynergyMember, type UnitSpec } from "./battle-engine";
import type { D1Store } from "./d1-store";
import { ApiError, addSparks } from "./game-worker";
import { addBattleXp, rankOf } from "./progression";
import { questEvent } from "./quests";
import { achievementEvent } from "./achievements";
import { trialEvent } from "./trials";
import { bondEvent } from "./bonds";
import { battleVoiceLine } from "./voices";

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
    art: card?.art,
    cardId,
    heroineId: card?.heroine,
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

// Ключ этапа в battle_states: обычная сложность — stageId, иначе stageId:difficulty.
function stageKey(stageId: string, difficulty: DifficultyId): string {
  return difficulty === "normal" ? stageId : `${stageId}:${difficulty}`;
}

function parseStageKey(key: string): { stageId: string; difficulty: DifficultyId } {
  const idx = key.lastIndexOf(":");
  if (idx < 0) return { stageId: key, difficulty: "normal" };
  const d = difficultyDef(key.slice(idx + 1));
  return d ? { stageId: key.slice(0, idx), difficulty: d.id } : { stageId: key, difficulty: "normal" };
}

// Награда за первое прохождение этапа (на каждой сложности своя).
export function firstClearReward(baseReward: number, difficulty: DifficultyId): number {
  const diff = difficultyDef(difficulty) ?? DIFFICULTIES[0];
  return Math.round(baseReward * diff.rewardMul);
}

// Награда за повтор этапа (уменьшенная; ограничена в день).
export function repeatReward(baseReward: number, difficulty: DifficultyId): number {
  const diff = difficultyDef(difficulty) ?? DIFFICULTIES[0];
  return Math.max(REPEAT_REWARD_MIN, Math.round(baseReward * REPEAT_REWARD_MUL * diff.rewardMul));
}

export async function startBattleApi(
  store: D1Store,
  playerId: string,
  stageId: string,
  difficulty: string = "normal",
): Promise<BattleStartResult> {
  const stage = getStage(stageId);
  if (!stage) throw new ApiError(404, "Этап не найден");
  const diff = difficultyDef(difficulty);
  if (!diff) throw new ApiError(400, "Неизвестная сложность");
  const tower = getTowerStage(stageId);
  if (tower && diff.id !== "normal") throw new ApiError(400, "В башне одна сложность");
  if (tower) {
    const cleared = await towerProgressOf(store, playerId);
    if (tower.floor > cleared + 1) throw new ApiError(400, "Этаж башни ещё закрыт");
  }
  if (!tower && diff.order > 1) {
    const prev = DIFFICULTIES.find((d) => d.order === diff.order - 1)!;
    const ok = await store.get(
      "SELECT 1 AS x FROM stage_clears WHERE player_id = ?1 AND stage_id = ?2 AND difficulty = ?3",
      playerId,
      stageId,
      prev.id,
    );
    if (!ok) throw new ApiError(400, `Сначала пройди сложность «${prev.title}»`);
  }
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
  const enemySpecs = tower ? towerEnemySpecs(tower) : enemySpecsFor(stage, diff.enemyMul);
  const state = startBattle({ seed, team: heroes, enemies: enemySpecs, synergy });
  // Снимок состава для XP и испытаний (даже если бой шёл на команде по умолчанию).
  (state as EngineState & { teamInstanceIds?: string[] }).teamInstanceIds = instanceIds;
  const battleId = `b-${seed.toString(36)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await store.run(
    `INSERT INTO battle_states (battle_id, player_id, stage_id, state, seq, status, created_at)
     VALUES (?1, ?2, ?3, ?4, 0, 'active', ?5)`,
    battleId,
    playerId,
    stageKey(stageId, diff.id),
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
    stageId: parseStageKey(row.stage_id).stageId,
    status: row.status as EngineState["status"],
    state: JSON.parse(row.state) as EngineState,
  };
}

export interface BattleRewards {
  sparks: number;
  firstClear?: boolean;
  repeat?: boolean;
  farmLimit?: boolean;
  checkpointBonus?: number;
}

export interface BattleStepResult extends BattleView {
  events: ReturnType<typeof applyAction>["events"];
  rewards?: BattleRewards;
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
  const state = JSON.parse(row.state) as EngineState & { teamInstanceIds?: string[] };
  // Состав, с которым бой начинался: снимок из состояния, для старых боёв — слоты команды.
  const teamRow = await store.get<{ slots: string }>("SELECT slots FROM teams WHERE player_id = ?1", playerId);
  const slotIds = ((teamRow ? (JSON.parse(teamRow.slots) as (string | null)[]) : []) as (string | null)[]).filter(
    (s): s is string => !!s,
  );
  const battleInstanceIds = state.teamInstanceIds && state.teamInstanceIds.length > 0 ? state.teamInstanceIds : slotIds;
  let events: ReturnType<typeof applyAction>["events"];
  try {
    const r = applyAction(state, action);
    events = r.events;
  } catch (err) {
    if (err instanceof BattleRuleError) throw new ApiError(400, err.message);
    throw err;
  }
  // One action per step: a parallel request with the same seq must not earn rewards twice.
  const stepSaved = await store.runChanges(
    "UPDATE battle_states SET state = ?1, seq = seq + 1, status = ?2 WHERE battle_id = ?3 AND seq = ?4 AND status = 'active'",
    JSON.stringify(state),
    state.status,
    battleId,
    row.seq,
  );
  if (!stepSaved) throw new ApiError(409, "Бой уже завершён");

  const parsed = parseStageKey(row.stage_id);
  const stage = getStage(parsed.stageId)!;
  const diff = difficultyDef(parsed.difficulty) ?? DIFFICULTIES[0];
  const tower = getTowerStage(parsed.stageId);
  let rewards: BattleRewards | undefined;
  const win = state.status === "win";
  if (state.status !== "active") {
    if (win && tower) {
      // Башня: награда за первое прохождение этажа (+ бонус чекпоинта каждые 10).
      // Повтор пройденного этажа искр не даёт.
      const cleared = await towerProgressOf(store, playerId);
      if (tower.floor > cleared) {
        const amount = tower.reward + tower.checkpointBonus;
        await store.run(
          `INSERT INTO tower_progress (player_id, floor, updated_at) VALUES (?1, ?2, ?3)
           ON CONFLICT(player_id) DO UPDATE SET floor = MAX(floor, excluded.floor), updated_at = excluded.updated_at`,
          playerId,
          tower.floor,
          Date.now(),
        );
        await addSparks(store, playerId, amount, "tower", `tower-${tower.floor}`);
        rewards = { sparks: amount, firstClear: true };
        if (tower.checkpointBonus > 0) rewards.checkpointBonus = tower.checkpointBonus;
      } else {
        rewards = { sparks: 0 };
      }
    } else if (win) {
      // Первое прохождение сложности — полная награда; повтор — уменьшенная,
      // не больше DAILY_FARM_LIMIT раз в день по серверной дате.
      const cleared = await store.get(
        "SELECT 1 AS x FROM stage_clears WHERE player_id = ?1 AND stage_id = ?2 AND difficulty = ?3",
        playerId,
        stage.id,
        diff.id,
      );
      if (!cleared) {
        const amount = firstClearReward(stage.reward, diff.id);
        await store.run(
          "INSERT OR IGNORE INTO stage_clears (player_id, stage_id, difficulty, at) VALUES (?1, ?2, ?3, ?4)",
          playerId,
          stage.id,
          diff.id,
          Date.now(),
        );
        await addSparks(store, playerId, amount, "stage", `${stage.id}:${diff.id}`);
        rewards = { sparks: amount, firstClear: true };
      } else {
        const day = dayKey();
        const farm = await store.get<{ count: number }>(
          "SELECT count FROM pve_farm WHERE player_id = ?1 AND day = ?2 AND stage_id = ?3 AND difficulty = ?4",
          playerId,
          day,
          stage.id,
          diff.id,
        );
        if ((farm?.count ?? 0) < DAILY_FARM_LIMIT) {
          const amount = repeatReward(stage.reward, diff.id);
          await store.run(
            `INSERT INTO pve_farm (player_id, day, stage_id, difficulty, count) VALUES (?1, ?2, ?3, ?4, 1)
             ON CONFLICT(player_id, day, stage_id, difficulty) DO UPDATE SET count = count + 1`,
            playerId,
            day,
            stage.id,
            diff.id,
          );
          await addSparks(store, playerId, amount, "farm", `${stage.id}:${diff.id}`);
          rewards = { sparks: amount, repeat: true };
        } else {
          rewards = { sparks: 0, farmLimit: true };
        }
      }
    }
    if (win) {
      // XP выжившим героям команды (задача 2.1).
      const survivors = battleInstanceIds.filter((id, i) => {
        const u = state.units.find((x) => x.uid === `h${i}`);
        return u?.alive;
      });
      if (survivors.length > 0) await addBattleXp(store, playerId, survivors, stage.chapter);
      await questEvent(store, playerId, "win");
      await achievementEvent(store, playerId, "win");
      // Испытания персонажей: шаг каждой героини из отряда (задача 3.6).
      const instRows = await store.all<{ id: string; card_id: string }>(
        "SELECT id, card_id FROM instances WHERE player_id = ?1",
        playerId,
      );
      const cardById = new Map(instRows.map((r) => [r.id, r.card_id]));
      const winCardIds = battleInstanceIds.map((id) => cardById.get(id)).filter((c): c is string => !!c);
      // Бонд-чаты: победа с героиней в отряде приближает её следующую главу.
      await bondEvent(store, playerId, winCardIds);
      const teamUnits = state.units.filter((u) => u.side === "team");
      const noLoss = teamUnits.length > 0 && teamUnits.every((u) => u.alive);
      const isBoss = (tower ? towerEnemySpecs(tower) : enemySpecsFor(stage)).some((e) => e.kind === "boss");
      await trialEvent(store, playerId, {
        cardIds: winCardIds,
        difficulty: diff.id,
        isBoss,
        towerFloor: tower ? tower.floor : 0,
        noLoss,
      });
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
    // Строка героини на исход боя (итерация 5): говорит первая карточка отряда.
    let voice = null;
    const firstInstId = battleInstanceIds[0];
    if (firstInstId) {
      const inst = await store.get<{ card_id: string }>("SELECT card_id FROM instances WHERE id = ?1", firstInstId);
      const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
      voice = battleVoiceLine(card?.heroine, win);
    }
    return { battleId, stageId: parsed.stageId, status: state.status, state, events, rewards, voice };
  }

  return { battleId, stageId: parsed.stageId, status: state.status, state, events };
}

export interface BattleTurnResult {
  steps: BattleStepResult[];
}

// Один запрос на ход игрока: действие героини и все следующие ходы врагов
// (пока снова не наступит ход героини). Меньше круговых запросов — бой идёт быстрее.
export async function battleTurn(
  store: D1Store,
  playerId: string,
  battleId: string,
  action: BattleAction,
): Promise<BattleTurnResult> {
  const steps: BattleStepResult[] = [];
  let r = await battleAction(store, playerId, battleId, action);
  steps.push(r);
  for (let i = 0; i < 24 && r.status === "active"; i++) {
    const actor = r.state.units.find((u) => u.uid === r.state.order[r.state.cursor]);
    if (!actor || actor.side !== "enemy") break;
    r = await battleAction(store, playerId, battleId, {
      type: "basic",
      unitIdx: r.state.cursor,
      targetIdx: r.state.cursor,
    });
    steps.push(r);
  }
  return { steps };
}

export interface StageDifficultyView {
  id: DifficultyId;
  title: string;
  enemyMul: number;
  reward: number;
  repeatReward: number;
  repeatLeft: number;
  unlocked: boolean;
  cleared: boolean;
}

export interface ChaptersView {
  chapters: {
    id: string;
    title: string;
    stages: {
      id: string;
      index: number;
      title: string;
      enemyKinds: string[];
      reward: number;
      cleared: boolean;
      difficulties: StageDifficultyView[];
    }[];
  }[];
}

export async function chaptersView(store: D1Store, playerId: string): Promise<ChaptersView> {
  const rows = await store.all<{ stage_id: string; difficulty: string }>(
    "SELECT stage_id, difficulty FROM stage_clears WHERE player_id = ?1",
    playerId,
  );
  const cleared = new Set(rows.map((r) => `${r.stage_id}:${r.difficulty}`));
  const day = dayKey();
  const farmRows = await store.all<{ stage_id: string; difficulty: string; count: number }>(
    "SELECT stage_id, difficulty, count FROM pve_farm WHERE player_id = ?1 AND day = ?2",
    playerId,
    day,
  );
  const farm = new Map(farmRows.map((r) => [`${r.stage_id}:${r.difficulty}`, r.count]));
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
        reward: firstClearReward(s.reward, "normal"),
        cleared: cleared.has(`${s.id}:normal`),
        difficulties: DIFFICULTIES.map((d) => {
          const prev = DIFFICULTIES.find((x) => x.order === d.order - 1);
          const unlocked = !prev || cleared.has(`${s.id}:${prev.id}`);
          const used = farm.get(`${s.id}:${d.id}`) ?? 0;
          return {
            id: d.id,
            title: d.title,
            enemyMul: d.enemyMul,
            reward: firstClearReward(s.reward, d.id),
            repeatReward: repeatReward(s.reward, d.id),
            repeatLeft: Math.max(0, DAILY_FARM_LIMIT - used),
            unlocked,
            cleared: cleared.has(`${s.id}:${d.id}`),
          };
        }),
      })),
    })),
  };
}

/* ── башня испытаний (задача 3.5) ─────────────────────────── */

export async function towerProgressOf(store: D1Store, playerId: string): Promise<number> {
  const row = await store.get<{ floor: number }>("SELECT floor FROM tower_progress WHERE player_id = ?1", playerId);
  return row?.floor ?? 0;
}

export interface TowerFloorView {
  id: string;
  floor: number;
  title: string;
  enemyKinds: string[];
  statMul: number;
  reward: number;
  checkpointBonus: number;
  cleared: boolean;
  unlocked: boolean;
}

export interface TowerView {
  floors: TowerFloorView[];
  cleared: number;
  nextFloor: number | null;
  totalFloors: number;
  checkpointEvery: number;
}

export async function towerView(store: D1Store, playerId: string): Promise<TowerView> {
  const cleared = await towerProgressOf(store, playerId);
  const floors = towerFloors().map((f) => ({
    id: f.id,
    floor: f.floor,
    title: f.title,
    enemyKinds: towerEnemySpecs(f).map((e) => e.kind),
    statMul: f.statMul,
    reward: f.reward,
    checkpointBonus: f.checkpointBonus,
    cleared: f.floor <= cleared,
    unlocked: f.floor <= cleared + 1,
  }));
  return {
    floors,
    cleared,
    nextFloor: cleared < TOWER_FLOORS ? cleared + 1 : null,
    totalFloors: TOWER_FLOORS,
    checkpointEvery: TOWER_CHECKPOINT_EVERY,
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
