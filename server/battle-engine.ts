// Боевой движок NoYume: чистые детерминированные функции.
// Состояние — только JSON-типы (хранится в D1); RNG (mulberry32) живёт внутри состояния.
// Формулы — «Числа v1» из docs/superpowers/plans/2026-12-12-iteration-1-core.md.
// Правка чисел — только через задачи баланса (2.6/3.4).

export class BattleRuleError extends Error {}

export interface SkillDef {
  id: string;
  name: string;
  kind: "damage" | "heal" | "shield" | "taunt" | "buff" | "stun" | "charm" | "damageAll" | "healAll";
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
  // Для боевого экрана: арт героини и её карточка (у врагов арт берётся по uid на клиенте).
  art?: string;
  cardId?: string;
  heroineId?: string;
  stats: Stats;
  basic: SkillDef;
  active: SkillDef;
  active2?: SkillDef;
  active3?: SkillDef;
  phase3At?: number;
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
  stunTurns: number;
  charmTurns: number;
}

export interface BattleEvent {
  t: "damage" | "heal" | "shield" | "buff" | "taunt" | "stun" | "charm" | "phase" | "death" | "end";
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
    stunTurns: 0,
    charmTurns: 0,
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
  const needEnemy = skill.kind === "damage" || skill.kind === "taunt" || skill.kind === "stun" || skill.kind === "charm";
  if (needEnemy && target.side === actor.side) throw new BattleRuleError("Эта способность бьёт по врагу");
  if (!needEnemy && target.side !== actor.side) throw new BattleRuleError("Эта способность — для союзника");

  switch (skill.kind) {
    case "damage": {
      const { amount, crit } = calcDamage(state, effectiveAtk(actor, spec), spec.stats.crit, target, skill.power, isAbility);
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
    case "stun": {
      target.stunTurns = 1;
      events.push({ t: "stun", uid: actor.uid, target: target.uid, text: `${actor.name} оглушает ${target.name}` });
      break;
    }
    case "charm": {
      target.charmTurns = 1;
      events.push({ t: "charm", uid: actor.uid, target: target.uid, text: `${actor.name} берёт под контроль ${target.name}` });
      break;
    }
    case "damageAll": {
      const foes = state.units.filter((u) => u.side !== actor.side && u.alive);
      for (const foe of foes) {
        const { amount, crit } = calcDamage(state, effectiveAtk(actor, spec), spec.stats.crit, foe, skill.power, isAbility);
        applyDamage(state, foe, amount, crit, events);
      }
      break;
    }
    case "healAll": {
      const allies = state.units.filter((u) => u.side === actor.side && u.alive);
      for (const ally of allies) {
        const amount = Math.round(effectiveAtk(actor, spec) * skill.power);
        const healed = Math.min(amount, ally.maxHp - ally.hp);
        ally.hp += healed;
        events.push({ t: "heal", uid: actor.uid, target: ally.uid, amount: healed, text: `${actor.name} лечит ${ally.name} на ${healed}` });
      }
      break;
    }
  }
}

// Урон по формуле v1: max(1, round(atk × power × 100 / (100 + def))), резист делит на 200, крит ×1.75.
function calcDamage(
  state: EngineState,
  atk: number,
  critChance: number,
  target: UnitState,
  power: number,
  isAbility: boolean,
): { amount: number; crit: boolean } {
  const targetSpec = state.specs[target.uid];
  let amount = Math.max(1, Math.round((atk * power * 100) / (100 + targetSpec.stats.def)));
  if (isAbility) amount = Math.max(1, Math.round(amount * (1 - targetSpec.stats.res / RES_DIVISOR)));
  let crit = false;
  if (rngNext(state) * 100 < critChance) {
    amount = Math.round(amount * CRIT_MULT);
    crit = true;
  }
  return { amount, crit };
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

  // Фазы босса: hp ≤ 50% → фаза 2; hp ≤ phase3At (25%) и есть active3 → фаза 3.
  for (const u of state.units) {
    if (u.kind !== "boss" || !u.alive) continue;
    if (u.phase === 1 && u.hp <= u.maxHp / 2) {
      u.phase = 2;
      events.push({ t: "phase", uid: u.uid, text: `${u.name} переходит во вторую фазу` });
    }
    const spec = state.specs[u.uid];
    if (u.phase === 2 && spec?.active3 && u.hp <= u.maxHp * (spec.phase3At ?? 0.25)) {
      u.phase = 3;
      events.push({ t: "phase", uid: u.uid, text: `${u.name} переходит в третью фазу` });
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

  // Оглушение или контроль: враг пропускает ход.
  if ((actor.stunTurns ?? 0) > 0 || (actor.charmTurns ?? 0) > 0) {
    if ((actor.stunTurns ?? 0) > 0) actor.stunTurns -= 1;
    if ((actor.charmTurns ?? 0) > 0) actor.charmTurns -= 1;
    events.push({ t: "stun", uid: actor.uid, text: `${actor.name} пропускает ход` });
    endOfTurn(state, actor, events);
    return;
  }

  // Не-босс с active2 (элиты, часть обычных) копит энергию и бьёт усиленным ударом.
  if (actor.phase === 1 && actor.kind !== "boss" && spec.active2) {
    if (actor.energy >= spec.active2.cost) {
      actor.energy -= spec.active2.cost;
      resolveSkill(state, actor, spec, spec.active2, pickFoeTarget(state, actor), events, true);
    } else {
      resolveSkill(state, actor, spec, spec.basic, pickFoeTarget(state, actor), events, false);
    }
    endOfTurn(state, actor, events);
    return;
  }

  const skill =
    actor.phase >= 3 && spec.active3
      ? spec.active3
      : actor.phase === 2 && spec.active2
        ? spec.active2
        : spec.active;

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

  // Массовое лечение — когда ранен хотя бы один союзник.
  if (skill.kind === "healAll" && actor.energy >= skill.cost) {
    const injured = state.units.some((u) => u.side === actor.side && u.alive && u.hp < u.maxHp * 0.6);
    if (injured) {
      actor.energy -= skill.cost;
      resolveSkill(state, actor, spec, skill, actor, events, true);
      endOfTurn(state, actor, events);
      return;
    }
  }

  // Массовый урон по всем героиням.
  if (skill.kind === "damageAll" && actor.energy >= skill.cost) {
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, actor, events, true);
    endOfTurn(state, actor, events);
    return;
  }

  // Контроль: раз в 3 хода (cost 75) босс забирает героиню.
  if (skill.kind === "charm" && actor.energy >= skill.cost) {
    const foes = state.units
      .filter((u) => u.side !== actor.side && u.alive)
      .sort((a, b) => (a.uid < b.uid ? -1 : 1));
    if (foes.length > 0) {
      const target = foes[Math.floor(rngNext(state) * foes.length)];
      actor.energy -= skill.cost;
      resolveSkill(state, actor, spec, skill, target, events, true);
      endOfTurn(state, actor, events);
      return;
    }
  }

  if (skill.kind === "stun" && actor.energy >= skill.cost) {
    const target = pickFoeTarget(state, actor);
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, target, events, true);
    endOfTurn(state, actor, events);
    return;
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

  // Героиня под оглушением или контролем пропускает ход.
  if ((actor.stunTurns ?? 0) > 0 || (actor.charmTurns ?? 0) > 0) {
    if ((actor.stunTurns ?? 0) > 0) actor.stunTurns -= 1;
    if ((actor.charmTurns ?? 0) > 0) actor.charmTurns -= 1;
    events.push({ t: "charm", uid: actorUid, text: `${actor.name} не может действовать` });
    endOfTurn(state, actor, events);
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
