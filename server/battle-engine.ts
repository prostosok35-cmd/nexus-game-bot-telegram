// Боевой движок NoYume: чистые детерминированные функции.
// Состояние — только JSON-типы (хранится в D1); RNG (mulberry32) живёт внутри состояния.
// Формулы — «Числа v1» из docs/superpowers/plans/2026-12-12-iteration-1-core.md.
// Правка чисел — только через задачи баланса (2.6/3.4).

export class BattleRuleError extends Error {}

export interface SkillDef {
  id: string;
  name: string;
  kind: "damage" | "heal" | "shield" | "taunt" | "buff";
  power: number;
  cost: number;
}

export interface Stats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  res: number;
}

export interface UnitSpec {
  uid: string;
  name: string;
  side: "team" | "enemy";
  kind: "hero" | "normal" | "guard" | "support" | "elite" | "boss";
  stats: Stats;
  basic: SkillDef;
  active: SkillDef;
  active2?: SkillDef;
}

export interface UnitState {
  uid: string;
  side: "team" | "enemy";
  kind: UnitSpec["kind"];
  name: string;
  maxHp: number;
  hp: number;
  energy: number;
  shield: number;
  tauntTurns: number;
  atkBuffTurns: number;
  alive: boolean;
  phase: number;
}

export interface BattleEvent {
  t: "damage" | "heal" | "shield" | "buff" | "taunt" | "phase" | "death" | "end";
  uid?: string;
  target?: string;
  amount?: number;
  crit?: boolean;
  text: string;
}

export interface EngineState {
  seed: number;
  rngState: number;
  turn: number;
  units: UnitState[];
  specs: Record<string, UnitSpec>;
  order: string[];
  cursor: number;
  status: "active" | "win" | "lose";
}

export interface BattleAction {
  type: "basic" | "ability";
  unitIdx: number;
  targetIdx: number;
}

// Синергии отряда (считает battle-worker по ролям/тегам/сериям карточек).
export interface SynergyMul {
  atk: number;
  hp: number;
}

export interface BattleConfig {
  seed: number;
  team: UnitSpec[];
  enemies: UnitSpec[];
  synergy?: SynergyMul;
}

// ── числа v1 ────────────────────────────────────────────────

const START_ENERGY = 50;
const ENERGY_PER_TURN = 25;
const MAX_ENERGY = 100;
const CRIT_MULT = 1.75;
const BUFF_MULT = 1.25;
const RES_DIVISOR = 200; // резист: урон активки × (1 − res/200)

// ── RNG (mulberry32, состояние внутри EngineState) ─────────

function rngNext(state: EngineState): number {
  let a = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  state.rngState = t >>> 0;
  return state.rngState / 4294967296;
}

// ── синергии (числа v1, правка — только через задачу баланса) ──

export interface SynergyMember {
  role: string;
  series: string;
  tags: string[];
}

const SYN_ROLE2_ATK = 0.08;
const SYN_ROLE3_ATK = 0.15;
const SYN_ROLE3_HP = 0.05;
const SYN_SERIES3_ATK = 0.1;
const SYN_TAGS2_HP = 0.05;

// Множители статов ОТРЯДА: каждый герой получает одинаковые atk/hp-множители.
export function synergyStatsMul(members: SynergyMember[]): SynergyMul {
  let atk = 1;
  let hp = 1;
  const byRole = new Map<string, number>();
  for (const m of members) byRole.set(m.role, (byRole.get(m.role) ?? 0) + 1);
  for (const n of byRole.values()) {
    if (n >= 3) {
      atk += SYN_ROLE3_ATK;
      hp += SYN_ROLE3_HP;
    } else if (n === 2) {
      atk += SYN_ROLE2_ATK;
    }
  }
  const bySeries = new Map<string, number>();
  for (const m of members) bySeries.set(m.series, (bySeries.get(m.series) ?? 0) + 1);
  for (const n of bySeries.values()) {
    if (n >= 3) atk += SYN_SERIES3_ATK;
  }
  // Общие теги: пары «карта A × карта B» с 2+ общими тегами.
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const shared = members[i].tags.filter((t) => members[j].tags.includes(t)).length;
      if (shared >= 2) hp += SYN_TAGS2_HP;
    }
  }
  return { atk, hp };
}

// ── старт боя ───────────────────────────────────────────────

export function startBattle(cfg: BattleConfig): EngineState {
  const syn = cfg.synergy ?? { atk: 1, hp: 1 };
  const scaled = (stats: Stats, side: "team" | "enemy"): Stats => {
    if (side !== "team") return stats;
    return {
      ...stats,
      hp: Math.round(stats.hp * syn.hp),
      atk: Math.round(stats.atk * syn.atk),
    };
  };

  const all = [...cfg.team, ...cfg.enemies].map((u) =>
    u.side === "team" ? { ...u, stats: scaled(u.stats, "team") } : u,
  );
  const specs: Record<string, UnitSpec> = {};
  for (const spec of all) specs[spec.uid] = spec;

  const units: UnitState[] = all.map((u) => ({
    uid: u.uid,
    side: u.side,
    kind: u.kind,
    name: u.name,
    maxHp: u.stats.hp,
    hp: u.stats.hp,
    energy: START_ENERGY,
    shield: 0,
    tauntTurns: 0,
    atkBuffTurns: 0,
    alive: true,
    phase: 1,
  }));

  // Порядок ходов: SPD по убыванию; ничья — команда раньше врага, затем по uid.
  const order = [...all]
    .sort(
      (a, b) =>
        b.stats.spd - a.stats.spd ||
        (a.side === "team" ? -1 : 1) - (b.side === "team" ? -1 : 1) ||
        (a.uid < b.uid ? -1 : 1),
    )
    .map((u) => u.uid);

  return {
    seed: cfg.seed,
    rngState: cfg.seed >>> 0,
    turn: 0,
    units,
    specs,
    order,
    cursor: 0,
    status: "active",
  };
}

// ── helpers ─────────────────────────────────────────────────

function unitOf(state: EngineState, uid: string): UnitState {
  const u = state.units.find((x) => x.uid === uid);
  if (!u) throw new BattleRuleError("Юнит не найден");
  return u;
}

function effectiveAtk(actor: UnitState, spec: UnitSpec): number {
  return Math.round(spec.stats.atk * (actor.atkBuffTurns > 0 ? BUFF_MULT : 1));
}

function pickFoeTarget(state: EngineState, actor: UnitState): UnitState {
  const foes = state.units.filter((u) => u.side !== actor.side && u.alive);
  if (foes.length === 0) throw new BattleRuleError("Нет живых целей");
  const taunter = foes.find((u) => u.tauntTurns > 0);
  if (taunter) return taunter;
  return [...foes].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
}

// ── скилл ───────────────────────────────────────────────────

function resolveSkill(
  state: EngineState,
  actor: UnitState,
  spec: UnitSpec,
  skill: SkillDef,
  target: UnitState,
  events: BattleEvent[],
  isAbility: boolean,
) {
  const needEnemy = skill.kind === "damage" || skill.kind === "taunt";
  if (needEnemy && target.side === actor.side) throw new BattleRuleError("Эта способность бьёт по врагу");
  if (!needEnemy && target.side !== actor.side) throw new BattleRuleError("Эта способность — для союзника");

  switch (skill.kind) {
    case "damage": {
      const buff = actor.atkBuffTurns > 0 ? BUFF_MULT : 1;
      const atk = Math.round(spec.stats.atk * buff);
      const targetSpec = state.specs[target.uid];
      let amount = Math.max(1, Math.round((atk * skill.power * 100) / (100 + targetSpec.stats.def)));
      if (isAbility) amount = Math.max(1, Math.round(amount * (1 - targetSpec.stats.res / RES_DIVISOR)));
      let crit = false;
      if (rngNext(state) * 100 < spec.stats.crit) {
        amount = Math.round(amount * CRIT_MULT);
        crit = true;
      }
      applyDamage(state, target, amount, crit, events);
      break;
    }
    case "heal": {
      const amount = Math.round(effectiveAtk(actor, spec) * skill.power);
      const healed = Math.min(amount, target.maxHp - target.hp);
      target.hp += healed;
      events.push({ t: "heal", uid: actor.uid, target: target.uid, amount: healed, text: `${actor.name} лечит ${target.name} на ${healed}` });
      break;
    }
    case "shield": {
      const amount = Math.round(effectiveAtk(actor, spec) * skill.power * 1.2);
      target.shield += amount;
      events.push({ t: "shield", uid: actor.uid, target: target.uid, amount, text: `${actor.name} ставит щит ${amount} на ${target.name}` });
      break;
    }
    case "taunt": {
      target.tauntTurns = 2;
      events.push({ t: "taunt", uid: actor.uid, target: target.uid, text: `${actor.name} провоцирует ${target.name}` });
      break;
    }
    case "buff": {
      target.atkBuffTurns = 2;
      events.push({ t: "buff", uid: actor.uid, target: target.uid, amount: 25, text: `${actor.name} усиливает ${target.name} (+25% атаки)` });
      break;
    }
  }
}

function applyDamage(state: EngineState, target: UnitState, amount: number, crit: boolean, events: BattleEvent[]) {
  let rest = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, rest);
    target.shield -= absorbed;
    rest -= absorbed;
    events.push({ t: "shield", target: target.uid, amount: -absorbed, text: `Щит ${target.name} поглощает ${absorbed}` });
  }
  if (rest > 0) {
    target.hp = Math.max(0, target.hp - rest);
    events.push({ t: "damage", target: target.uid, amount: rest, crit, text: `${target.name} получает ${rest}` });
  }
  if (target.hp === 0 && target.alive) {
    target.alive = false;
    events.push({ t: "death", target: target.uid, text: `${target.name} уходит в темноту` });
  }
}

// ── конец хода ──────────────────────────────────────────────

function endOfTurn(state: EngineState, actor: UnitState, events: BattleEvent[]) {
  state.turn += 1;
  actor.energy = Math.min(MAX_ENERGY, actor.energy + ENERGY_PER_TURN);
  if (actor.tauntTurns > 0) actor.tauntTurns -= 1;
  if (actor.atkBuffTurns > 0) actor.atkBuffTurns -= 1;

  // Фаза босса: hp ≤ 50% → фаза 2.
  for (const u of state.units) {
    if (u.kind === "boss" && u.alive && u.phase === 1 && u.hp <= u.maxHp / 2) {
      u.phase = 2;
      events.push({ t: "phase", uid: u.uid, text: `${u.name} переходит во вторую фазу` });
    }
  }

  const enemiesAlive = state.units.some((u) => u.side === "enemy" && u.alive);
  const teamAlive = state.units.some((u) => u.side === "team" && u.alive);
  if (!enemiesAlive) {
    state.status = "win";
    events.push({ t: "end", text: "Победа" });
  } else if (!teamAlive) {
    state.status = "lose";
    events.push({ t: "end", text: "Поражение" });
  }

  advanceCursor(state);
}

function advanceCursor(state: EngineState) {
  if (state.status !== "active") return;
  for (let i = 0; i < state.order.length; i++) {
    const next = (state.cursor + 1 + i) % state.order.length;
    if (unitOf(state, state.order[next]).alive) {
      state.cursor = next;
      return;
    }
  }
}

// ── ИИ врага ────────────────────────────────────────────────

function enemyTurn(state: EngineState, events: BattleEvent[]) {
  const actor = unitOf(state, state.order[state.cursor]);
  const spec = state.specs[actor.uid];
  const skill = actor.phase === 2 && spec.active2 ? spec.active2 : spec.active;

  // Поддержка лечит раненого союзника (<60% hp), если есть кому лечить.
  if (skill.kind === "heal" && actor.energy >= skill.cost) {
    const injured = state.units
      .filter((u) => u.side === actor.side && u.alive && u.hp < u.maxHp * 0.6)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (injured) {
      resolveSkill(state, actor, spec, skill, injured, events, true);
      endOfTurn(state, actor, events);
      return;
    }
  }

  const target = pickFoeTarget(state, actor);
  if (actor.energy >= skill.cost && skill.kind === "damage") {
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, target, events, true);
  } else {
    resolveSkill(state, actor, spec, spec.basic, target, events, false);
  }
  endOfTurn(state, actor, events);
}

// ── ход команды ─────────────────────────────────────────────

export function applyAction(
  state: EngineState,
  action: BattleAction,
): { state: EngineState; events: BattleEvent[] } {
  if (state.status !== "active") throw new BattleRuleError("Бой уже завершён");

  const events: BattleEvent[] = [];
  const actorUid = state.order[state.cursor];
  const actor = unitOf(state, actorUid);

  // Ход врага — автомат: параметры действия игнорируются.
  if (actor.side === "enemy") {
    enemyTurn(state, events);
    return { state, events };
  }

  const claimed = state.order[action.unitIdx];
  if (claimed !== actorUid) throw new BattleRuleError("Сейчас ход другого юнита");

  const targetUid = state.order[action.targetIdx];
  if (!targetUid) throw new BattleRuleError("Неверная цель");
  const target = unitOf(state, targetUid);
  if (!target.alive) throw new BattleRuleError("Цель мертва");

  const spec = state.specs[actorUid];
  if (action.type === "ability") {
    const skill = actor.phase === 2 && spec.active2 ? spec.active2 : spec.active;
    if (actor.energy < skill.cost) throw new BattleRuleError("Не хватает энергии");
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, target, events, true);
  } else {
    resolveSkill(state, actor, spec, spec.basic, target, events, false);
  }

  endOfTurn(state, actor, events);
  return { state, events };
}
