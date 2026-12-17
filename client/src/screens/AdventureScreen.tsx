// Приключения (итерация 3): главы 1–4 со сложностями, башня 50 этажей,
// испытания 12 героинь и бой. Клиент только показывает; вся логика — на сервере.
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { api } from "../api";
import { addToHomeScreenOnce, shareText } from "../tg";
import { sfx } from "../sound";
import { haptic, toast } from "../ui";
import { enemyArt, enemyFilter, sceneForBattle, stageLabel } from "../battle-scenes";

type DifficultyId = "normal" | "hard" | "expert" | "master";

interface StageDifficulty {
  id: DifficultyId;
  title: string;
  enemyMul: number;
  reward: number;
  repeatReward: number;
  repeatLeft: number;
  unlocked: boolean;
  cleared: boolean;
}

interface StageInfo {
  id: string;
  index: number;
  title: string;
  enemyKinds: string[];
  reward: number;
  cleared: boolean;
  difficulties: StageDifficulty[];
}

interface ChaptersView {
  chapters: {
    id: string;
    title: string;
    stages: StageInfo[];
  }[];
}

interface TowerFloor {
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

interface TowerView {
  floors: TowerFloor[];
  cleared: number;
  nextFloor: number | null;
  totalFloors: number;
  checkpointEvery: number;
}

interface TrialStep {
  step: number;
  title: string;
  metric: string;
  goal: number;
  progress: number;
  sparks: number;
  claimed: boolean;
  unlocked: boolean;
}

interface TrialInfo {
  heroineId: string;
  name: string;
  role: string;
  theme: string;
  steps: TrialStep[];
  done: boolean;
}

interface TrialsView {
  trials: TrialInfo[];
  done: number;
}

interface UnitState {
  uid: string;
  side: "team" | "enemy";
  kind: string;
  name: string;
  maxHp: number;
  hp: number;
  energy: number;
  shield: number;
  tauntTurns: number;
  atkBuffTurns: number;
  alive: boolean;
  phase: number;
  stunTurns?: number;
  charmTurns?: number;
}

type SkillKind = "damage" | "heal" | "shield" | "taunt" | "buff" | "stun" | "charm" | "damageAll" | "healAll";

interface SkillInfo {
  name: string;
  kind: SkillKind;
  power: number;
  cost: number;
}

interface EngineState {
  turn: number;
  units: UnitState[];
  specs: Record<
    string,
    {
      uid: string;
      name: string;
      side: "team" | "enemy";
      kind: string;
      art?: string;
      cardId?: string;
      heroineId?: string;
      basic: SkillInfo;
      active: SkillInfo;
      active2?: SkillInfo;
      active3?: SkillInfo;
    }
  >;
  order: string[];
  cursor: number;
  status: "active" | "win" | "lose";
}

interface BattleView {
  battleId: string;
  stageId: string;
  status: EngineState["status"];
  state: EngineState;
}

interface BattleRewards {
  sparks: number;
  firstClear?: boolean;
  repeat?: boolean;
  farmLimit?: boolean;
  checkpointBonus?: number;
}

interface VoiceLine {
  heroineId: string;
  name: string;
  line: string;
}

interface BattleEvent {
  t?: string;
  crit?: boolean;
  text: string;
  uid?: string;
  target?: string;
  amount?: number;
}

interface BattleStepResult extends BattleView {
  events: BattleEvent[];
  rewards?: BattleRewards;
  voice?: VoiceLine | null;
}

interface UnitFx {
  id: number;
  kind: "attack" | "cast" | "hit" | "crit" | "heal" | "shield" | "buff" | "debuff" | "down";
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

// Процедурные звуки боя по событиям шага: замах, удар/крит, лечение, чары, уход.
function soundsForStep(events: BattleEvent[]) {
  if (events.length === 0) return;
  const kinds = new Set(events.map((e) => e.t));
  if (kinds.has("damage")) sfx("slash");
  if (events.some((e) => e.t === "damage" && e.crit)) sfx("crit");
  else if (kinds.has("damage")) sfx("hit");
  if (kinds.has("heal")) sfx("heal");
  if (kinds.has("shield") || kinds.has("buff") || kinds.has("taunt")) sfx("ability");
  if (kinds.has("stun") || kinds.has("charm") || kinds.has("phase")) sfx("debuff");
  if (kinds.has("death")) sfx("down");
}

// Какие карточки и как дёргаются на этом шаге: атакующий делает выпад,
// цель получает отдачу/вспышку, лечение и щиты светятся.
function buildFx(events: BattleEvent[], actorUid: string | undefined, fxId: number): Record<string, UnitFx> {
  const out: Record<string, UnitFx> = {};
  let actorKind: UnitFx["kind"] | null = null;
  let hadDamage = false;
  for (const e of events) {
    const targetUid = e.target ?? e.uid;
    if (e.t === "damage") {
      hadDamage = true;
      if (targetUid) out[targetUid] = { id: fxId, kind: e.crit ? "crit" : "hit" };
    } else if (e.t === "heal") {
      if (targetUid) out[targetUid] = { id: fxId, kind: "heal" };
      actorKind ??= "cast";
    } else if (e.t === "shield") {
      if (targetUid) out[targetUid] = { id: fxId, kind: "shield" };
      actorKind ??= "cast";
    } else if (e.t === "buff" || e.t === "taunt") {
      if (targetUid) out[targetUid] = { id: fxId, kind: "buff" };
      actorKind ??= "cast";
    } else if (e.t === "stun" || e.t === "charm" || e.t === "phase") {
      if (targetUid) out[targetUid] = { id: fxId, kind: "debuff" };
      actorKind ??= "cast";
    } else if (e.t === "death") {
      if (e.target) out[e.target] = { id: fxId, kind: "down" };
    }
  }
  if (actorUid && !out[actorUid]) {
    if (hadDamage) actorKind = "attack";
    if (actorKind) out[actorUid] = { id: fxId, kind: actorKind };
  }
  return out;
}

const SKILL_KIND_RU: Record<string, string> = {
  damage: "урон по цели",
  damageAll: "урон по всем врагам",
  heal: "лечит союзницу",
  healAll: "лечит весь отряд",
  shield: "щит союзнице",
  buff: "усиление союзнице",
  taunt: "вызывает огонь на себя",
  stun: "оглушает врага",
  charm: "подчиняет врага",
};

const KIND_RU: Record<string, string> = {
  hero: "Героиня",
  normal: "Рядовой",
  guard: "Страж",
  support: "Поддержка",
  elite: "Элита",
  boss: "Босс",
};

const ROLE_RU: Record<string, string> = {
  guard: "Страж",
  striker: "Боец",
  support: "Поддержка",
  controller: "Контролёр",
  sniper: "Снайпер",
  summoner: "Призыватель",
};

interface StepAction {
  type: "basic" | "ability";
  unitIdx: number;
  targetIdx: number;
}

type SubTab = "chapters" | "tower" | "trials";

function actorOf(state: EngineState): UnitState | undefined {
  return state.units.find((u) => u.uid === state.order[state.cursor]);
}

interface BattleResult {
  win: boolean;
  rewards: BattleRewards | null;
  voice: VoiceLine | null;
}

export function AdventureScreen({
  guardRef,
}: {
  guardRef?: MutableRefObject<{ active: boolean; leave: () => void } | null>;
} = {}) {
  const [subTab, setSubTab] = useState<SubTab>("chapters");
  const [chapters, setChapters] = useState<ChaptersView | null>(null);
  const [tower, setTower] = useState<TowerView | null>(null);
  const [trials, setTrials] = useState<TrialsView | null>(null);
  const [diffChoice, setDiffChoice] = useState<Record<string, DifficultyId>>({});
  const [battle, setBattle] = useState<BattleView | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [pending, setPending] = useState<{ type: "basic" | "ability"; targetSide: "team" | "enemy" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BattleResult | null>(null);
  const startCfgRef = useRef<{ stageId: string; difficulty: DifficultyId } | null>(null);
  const startSeqRef = useRef(0);
  const [floats, setFloats] = useState<Array<{ id: number; uid: string; text: string; kind: string }>>([]);
  const [fx, setFx] = useState<Record<string, UnitFx>>({});
  const [shake, setShake] = useState(false);
  const floatIdRef = useRef(0);
  const fxIdRef = useRef(0);
  const shakeTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const loadChapters = useCallback(() => {
    api
      .get<ChaptersView>("/api/chapters")
      .then(setChapters)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  }, []);

  const loadTower = useCallback(() => {
    api
      .get<TowerView>("/api/tower")
      .then(setTower)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  }, []);

  const loadTrials = useCallback(() => {
    api
      .get<TrialsView>("/api/trials")
      .then(setTrials)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  }, []);

  // Каждая подвкладка грузится при первом открытии, а не все сразу.
  useEffect(() => {
    if (subTab === "chapters" && !chapters) loadChapters();
    if (subTab === "tower" && !tower) loadTower();
    if (subTab === "trials" && !trials) loadTrials();
  }, [subTab, chapters, tower, trials, loadChapters, loadTower, loadTrials]);

  const pushLog = (events: BattleEvent[]) => {
    if (events.length === 0) return;
    setLog((prev) => [...events.map((e) => e.text).reverse(), ...prev].slice(0, 8));
  };

  // Всплывающие числа урона/лечения над карточкой юнита + короткий толчок арены.
  const showFloats = (events: BattleEvent[]) => {
    const next: Array<{ uid: string; text: string; kind: string }> = [];
    let damage = false;
    for (const e of events) {
      const amount = e.amount ?? 0;
      if (amount <= 0) continue;
      const uid = e.target ?? e.uid;
      if (!uid) continue;
      if (e.t === "damage") {
        next.push({ uid, text: `-${amount}${e.crit ? "!" : ""}`, kind: e.crit ? "crit" : "dmg" });
        damage = true;
      } else if (e.t === "heal") {
        next.push({ uid, text: `+${amount}`, kind: "heal" });
      } else if (e.t === "shield") {
        next.push({ uid, text: `◈${amount}`, kind: "shield" });
      }
    }
    if (next.length === 0) return;
    const base = floatIdRef.current;
    floatIdRef.current += next.length;
    const withIds = next.map((f, i) => ({ ...f, id: base + i + 1 }));
    setFloats((prev) => [...prev.slice(-10), ...withIds]);
    const ids = new Set(withIds.map((f) => f.id));
    window.setTimeout(() => setFloats((prev) => prev.filter((f) => !ids.has(f.id))), 1050);
    if (damage) {
      setShake(true);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = window.setTimeout(() => setShake(false), 280);
    }
  };

  const applyEvents = (events: BattleEvent[]) => {
    pushLog(events);
    showFloats(events);
  };

  const step = useCallback(async (view: BattleView, action: StepAction) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    try {
      // Один запрос на весь ход: действие героини + автоходы врагов на сервере.
      // Шаги проигрываются по очереди с короткими анимациями.
      const res = await api.post<{ steps: BattleStepResult[] }>("/api/battle/turn", {
        battleId: view.battleId,
        action,
      });
      const steps = res.steps ?? [];
      let prevState = view.state;
      let last: BattleStepResult = { ...view, events: [] };
      let lastRewards: BattleRewards | null = null;
      for (let i = 0; i < steps.length; i++) {
        const r = steps[i];
        last = r;
        setBattle({ battleId: r.battleId, stageId: r.stageId, status: r.status, state: r.state });
        const actorUid = prevState.order[prevState.cursor];
        fxIdRef.current += 1;
        setFx(buildFx(r.events, actorUid, fxIdRef.current));
        applyEvents(r.events);
        if (r.rewards) lastRewards = r.rewards;
        soundsForStep(r.events);
        prevState = r.state;
        if (i < steps.length - 1) {
          const crit = r.events.some((e) => e.t === "damage" && e.crit);
          await sleep(crit ? 430 : 315);
          setFx({});
          await sleep(30);
        }
      }
      if (last.status !== "active") {
        const win = last.status === "win";
        await sleep(420);
        setFx({});
        sfx(win ? "win" : "lose");
        haptic(win ? "success" : "error");
        await sleep(180);
        setResult({ win, rewards: win ? lastRewards : null, voice: last.voice ?? null });
      }
      setPending(null);
    } catch (e) {
      sfx("error");
      setMsg(String((e as Error).message ?? e));
      setPending(null);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const startStage = async (stageId: string, difficulty: DifficultyId = "normal") => {
    const seq = ++startSeqRef.current;
    setStarting(true);
    setMsg(null);
    setResult(null);
    setLog([]);
    setPending(null);
    setFloats([]);
    setFx({});
    setShake(false);
    try {
      const r = await api.post<{ battleId: string; stageId: string; state: EngineState }>("/api/battle/start", {
        stageId,
        difficulty,
      });
      // Пока шёл запрос, игрок мог подтвердить выход — тогда бой не начинаем.
      if (seq !== startSeqRef.current) return;
      const view: BattleView = { battleId: r.battleId, stageId: r.stageId, status: "active", state: r.state };
      startCfgRef.current = { stageId, difficulty };
      setBattle(view);
      setStarting(false);
      // Если самый быстрый — враг, первый ход происходит сам.
      if (actorOf(r.state)?.side === "enemy") void step(view, { type: "basic", unitIdx: r.state.cursor, targetIdx: r.state.cursor });
    } catch (e) {
      if (seq !== startSeqRef.current) return;
      setStarting(false);
      setMsg(String((e as Error).message ?? e));
    }
  };

  const backToStages = () => {
    startSeqRef.current += 1;
    setStarting(false);
    setBattle(null);
    setResult(null);
    setPending(null);
    setFx({});
    setMsg(null);
    loadChapters();
    loadTower();
    loadTrials();
  };

  const inBattle = starting || (!!battle && battle.status === "active");
  const leaveRef = useRef<() => void>(() => {});
  leaveRef.current = backToStages;
  useEffect(() => {
    if (guardRef) guardRef.current = { active: inBattle, leave: () => leaveRef.current() };
    return () => {
      if (guardRef) guardRef.current = null;
    };
  }, [guardRef, inBattle]);

  // Закрытие или перезагрузка страницы посреди боя тоже требует подтверждения.
  useEffect(() => {
    if (!inBattle) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [inBattle]);

  const onUnitClick = (u: UnitState) => {
    if (!battle || !pending || busy || !u.alive || u.side !== pending.targetSide) return;
    const action = { type: pending.type, unitIdx: battle.state.cursor, targetIdx: battle.state.order.indexOf(u.uid) };
    setPending(null);
    void step(battle, action);
  };

  const claimStep = async (heroineId: string, stepNo: number) => {
    setMsg(null);
    try {
      await api.post<{ sparks: number }>("/api/trials/claim", { heroineId, step: stepNo });
      loadTrials();
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    }
  };

  if (battle) {
    const state = battle.state;
    const actor = actorOf(state);
    const spec = actor ? state.specs[actor.uid] : undefined;
    const skill = spec
      ? actor!.phase >= 3 && spec.active3
        ? spec.active3
        : actor!.phase === 2 && spec.active2
          ? spec.active2
          : spec.active
      : undefined;
    const enemies = state.units.filter((u) => u.side === "enemy");
    const team = state.units.filter((u) => u.side === "team");
    const ended = state.status !== "active";
    const targeting = pending !== null && !busy;

    const scene = sceneForBattle(battle.stageId, battle.battleId);
    const orderUnits = state.order
      .map((uid) => state.units.find((u) => u.uid === uid))
      .filter((u): u is UnitState => !!u);
    const unitArt = (u: UnitState) =>
      u.side === "team" ? state.specs[u.uid]?.art || "/art/backdrop.jpg" : enemyArt(u.uid);

    const unitCard = (u: UnitState) => {
      const isTarget = targeting && u.alive && u.side === pending!.targetSide;
      const hpPct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
      const acting = actor?.uid === u.uid;
      const myFloats = floats.filter((f) => f.uid === u.uid);
      const myFx = fx[u.uid];
      return (
        <button
          key={u.uid}
          className={
            `au ${u.side} ${u.kind}` +
            (u.alive ? "" : " is-dead") +
            (isTarget ? " is-target" : "") +
            (acting ? " is-acting" : "") +
            (myFx ? ` fx-${myFx.kind}` : "")
          }
          onClick={() => onUnitClick(u)}
          disabled={!isTarget}
          aria-label={`${u.name}, ${u.hp} из ${u.maxHp}`}
        >
          <span className="au-art">
            <img
              src={unitArt(u)}
              alt={u.name}
              style={u.side === "enemy" ? { filter: enemyFilter(u.uid) } : undefined}
            />
            {acting && <span className="au-turn-glow" aria-hidden="true" />}
            {myFloats.map((f) => (
              <span key={f.id} className={`au-float is-${f.kind}`}>
                {f.text}
              </span>
            ))}
          </span>
          <span className="au-plate">
            <span className="au-name">{u.name}</span>
            <span className="hp-bar">
              <i style={{ width: `${hpPct}%` }} />
            </span>
            <span className="au-nums">
              <span>
                {u.hp}/{u.maxHp}
              </span>
              {u.shield > 0 && <span className="au-shield">◈{u.shield}</span>}
            </span>
            {u.side === "team" ? (
              <span className="au-energy-bar" title={`Энергия ${u.energy}/100`}>
                <i style={{ width: `${Math.max(0, Math.min(100, u.energy))}%` }} />
              </span>
            ) : (
              <span className="au-kind">{KIND_RU[u.kind] ?? u.kind}</span>
            )}
            <span className="au-tags">
              {u.tauntTurns > 0 && <span title="Провокация">😠</span>}
              {u.atkBuffTurns > 0 && <span title="Усиление атаки">💪</span>}
              {((u.stunTurns ?? 0) > 0 || (u.charmTurns ?? 0) > 0) && <span title="Контроль">💫</span>}
              {u.phase === 2 && <span className="au-phase">фаза 2</span>}
              {u.phase === 3 && <span className="au-phase">фаза 3</span>}
            </span>
          </span>
        </button>
      );
    };

    const isMass = skill?.kind === "damageAll" || skill?.kind === "healAll";
    const abilitySide: "team" | "enemy" =
      skill && (skill.kind === "heal" || skill.kind === "shield" || skill.kind === "buff" || skill.kind === "healAll")
        ? "team"
        : "enemy";

    return (
      <>
      <section className="screen battle-screen">
        <div
          className={`arena weather-${scene.weather} ${
            state.status === "win" ? "is-win" : state.status === "lose" ? "is-lose" : ""
          } ${shake ? "is-shake" : ""}`}
          style={{ backgroundImage: `url(${scene.bg})` }}
        >
          <div className="arena-shade" />
          {scene.weather !== "none" && <div className={`arena-weather w-${scene.weather}`} aria-hidden="true" />}
          <div className="arena-top">
            <span className="arena-loc">
              <b>{scene.name}</b>
              <i>{stageLabel(battle.stageId)}</i>
            </span>
            <span className="arena-turn">Ход {state.turn}</span>
          </div>
          <div className="arena-order" aria-label="Очередь хода">
            {orderUnits.map((u) => (
              <span
                key={u.uid}
                className={`ao ${u.side} ${actor?.uid === u.uid ? "is-now" : ""} ${u.alive ? "" : "is-dead"}`}
              >
                <img
                  src={unitArt(u)}
                  alt=""
                  style={u.side === "enemy" ? { filter: enemyFilter(u.uid) } : undefined}
                />
              </span>
            ))}
          </div>
          <div className="arena-side arena-enemies">{enemies.map(unitCard)}</div>
          <div className="arena-side arena-team">{team.map(unitCard)}</div>
          <div className="arena-intro" key={battle.battleId}>
            <b>{scene.name}</b>
            <span>{stageLabel(battle.stageId)}</span>
          </div>
        </div>

        {!ended && (
          <div className="battle-dock">
            {pending ? (
              <div className="dock-target">
                <span>
                  Выбери цель: <b>{pending.targetSide === "enemy" ? "врага" : "союзницу"}</b>
                </span>
                <button className="btn btn-ghost btn-sm" onClick={() => setPending(null)} disabled={busy}>
                  Отмена
                </button>
              </div>
            ) : actor?.side === "team" && skill ? (
              <>
                <div className="dock-actor">
                  {state.specs[actor.uid]?.art && <img src={state.specs[actor.uid].art} alt="" />}
                  <div className="dock-info">
                    <b>{actor.name}</b>
                    <span>
                      ⚡ {actor.energy}/100 · {skill.name}
                    </span>
                  </div>
                </div>
                <div className="dock-actions">
                  <button
                    className="dock-btn"
                    disabled={busy}
                    onClick={() => setPending({ type: "basic", targetSide: "enemy" })}
                  >
                    <b>Атака</b>
                    <i>обычный удар</i>
                  </button>
                  <button
                    className="dock-btn is-skill"
                    disabled={busy || actor.energy < skill.cost}
                    onClick={() => {
                      if (isMass) {
                        // Массовые способности не требуют выбора цели.
                        void step(battle, { type: "ability", unitIdx: state.cursor, targetIdx: state.cursor });
                      } else {
                        setPending({ type: "ability", targetSide: abilitySide });
                      }
                    }}
                  >
                    <b>{skill.name}</b>
                    <i>
                      ⚡{skill.cost} · {SKILL_KIND_RU[skill.kind] ?? "приём"}
                    </i>
                  </button>
                </div>
              </>
            ) : (
              <div className="dock-wait">
                <span className="dock-wait-dot" />
                Ходит {actor?.name ?? "…"}…
              </div>
            )}
          </div>
        )}

        {log.length > 0 && (
          <div className="battle-log arena-log">
            {log.slice(0, 3).map((line, i) => (
              <div key={i} className={i === 0 ? "is-last" : ""}>
                {line}
              </div>
            ))}
          </div>
        )}
        {msg && <div className="note error">{msg}</div>}

      </section>
      {result &&
        createPortal(
          <div className={`reward-overlay ${result.win ? "is-win" : "is-lose"}`}>
            <div
              className="reward-card"
              role="dialog"
              aria-modal="true"
              aria-label={result.win ? "Награды за победу" : "Итоги боя"}
            >
              <div className="reward-crest" aria-hidden="true">
                {result.win ? "✦" : "☾"}
              </div>
              <span className="reward-eyebrow">Бой завершён · {stageLabel(battle.stageId)}</span>
              <h2 className="reward-title">{result.win ? "Победа!" : "Поражение…"}</h2>
              {result.voice && (
                <blockquote className="voice-line">
                  «{result.voice.line}»<cite>— {result.voice.name}</cite>
                </blockquote>
              )}
              <div className="reward-box">
                <span className="reward-box-title">Награда</span>
                {result.win ? (
                  result.rewards ? (
                    <>
                      <div className="reward-main">
                        <b>+{result.rewards.sparks}</b>
                        <span>искр</span>
                      </div>
                      <div className="reward-tags">
                        {result.rewards.firstClear && <span className="reward-tag is-good">Первое прохождение</span>}
                        {result.rewards.repeat && <span className="reward-tag">Повторный бой</span>}
                        {!!result.rewards.checkpointBonus && (
                          <span className="reward-tag is-good">
                            Чекпоинт башни +{result.rewards.checkpointBonus} ✦
                          </span>
                        )}
                        {result.rewards.farmLimit && (
                          <span className="reward-tag is-warn">Лимит наград на сегодня исчерпан</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="reward-note">Этап уже пройден — без награды.</p>
                  )
                ) : (
                  <>
                    <div className="reward-main is-empty">
                      <b>+0</b>
                      <span>искр</span>
                    </div>
                    <p className="reward-note">
                      В этот раз без награды. Улучши карточки в «Команде» или выбери сложность полегче.
                    </p>
                  </>
                )}
              </div>
              <div className="reward-actions">
                <button
                  className="reward-btn is-primary"
                  onClick={() => {
                    sfx("tap");
                    const cfg = startCfgRef.current;
                    if (cfg) void startStage(cfg.stageId, cfg.difficulty);
                  }}
                >
                  <b>Ещё бой</b>
                  <i>тот же этап</i>
                </button>
                <button
                  className="reward-btn"
                  onClick={() => {
                    sfx("tap");
                    backToStages();
                  }}
                >
                  <b>К этапам</b>
                  <i>выбрать другой бой</i>
                </button>
              </div>
              {result.win && (
                <div className="battle-share reward-share">
                  <button
                    className="card-btn"
                    onClick={async () => {
                      const res = await shareText(
                        result.voice
                          ? `Отряд победил в NoYume. ${result.voice.name}: «${result.voice.line}»`
                          : "Отряд победил в NoYume. Собери свой ночной альбом!",
                        window.location.origin,
                      );
                      sfx("tap");
                      if (res === "copied") toast("Ссылка скопирована", "good");
                    }}
                  >
                    Поделиться победой
                  </button>
                  <button
                    className="card-btn"
                    onClick={() => {
                      const r = addToHomeScreenOnce();
                      sfx("tap");
                      if (r === "done") toast("NoYume теперь на главном экране", "good");
                      else if (r === "already") toast("Иконка уже добавлена", "good");
                      else toast("Кнопка «Добавить на главный экран» есть в меню Telegram", "good");
                    }}
                  >
                    Добавить на главный экран
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
      </>
    );
  }

  return (
    <section className="screen">
      <h2 className="screen-title">Приключения</h2>
      <div className="sub-tabs">
        <button className={"sub-tab" + (subTab === "chapters" ? " active" : "")} onClick={() => setSubTab("chapters")}>
          Главы
        </button>
        <button className={"sub-tab" + (subTab === "tower" ? " active" : "")} onClick={() => setSubTab("tower")}>
          Башня
        </button>
        <button className={"sub-tab" + (subTab === "trials" ? " active" : "")} onClick={() => setSubTab("trials")}>
          Испытания
        </button>
      </div>
      {msg && <div className="note error">{msg}</div>}

      {subTab === "chapters" && (
        <>
          {!chapters && <div className="note">Открывается…</div>}
          {chapters?.chapters.map((ch) => (
            <div key={ch.id}>
              <h3 className="chapter-title">{ch.title}</h3>
              <div className="stage-list">
                {ch.stages.map((s) => {
                  const chosen = diffChoice[s.id] ?? "normal";
                  const diff = s.difficulties.find((d) => d.id === chosen) ?? s.difficulties[0];
                  return (
                    <div key={s.id} className={s.cleared ? "stage-card cleared" : "stage-card"}>
                      <span className="stage-name">{s.index}. {s.title}</span>
                      <span className="stage-kinds">{s.enemyKinds.map((k) => KIND_RU[k] ?? k).join(" · ")}</span>
                      <div className="diff-row">
                        {s.difficulties.map((d) => (
                          <button
                            key={d.id}
                            className={"diff-btn" + (d.id === diff.id ? " active" : "") + (d.cleared ? " done" : "")}
                            disabled={!d.unlocked || busy}
                            onClick={() => setDiffChoice((prev) => ({ ...prev, [s.id]: d.id }))}
                            title={d.unlocked ? `Враги ×${d.enemyMul}` : "Сначала пройди предыдущую сложность"}
                          >
                            {d.title}
                            {d.cleared ? " ✓" : ""}
                          </button>
                        ))}
                      </div>
                      <span className="stage-reward">
                        {s.cleared ? "✓ " : ""}+{diff.reward} ✦{diff.cleared ? ` · повтор +${diff.repeatReward} ✦ (осталось ${diff.repeatLeft}/5)` : ""}
                      </span>
                      <button className="card-btn" onClick={() => startStage(s.id, diff.id)} disabled={busy || !diff.unlocked}>
                        В бой · {diff.title}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="note">Состав отряда меняется на вкладке «Команда».</div>
        </>
      )}

      {subTab === "tower" && (
        <>
          {!tower && <div className="note">Открывается…</div>}
          {tower && (
            <>
              <div className="note">
                Пройдено этажей: <b>{tower.cleared}</b> из {tower.totalFloors}. Чекпоинт каждые {tower.checkpointEvery} этажей даёт бонус искр.
              </div>
              <div className="tower-list">
                {tower.floors.map((f) => (
                  <div
                    key={f.id}
                    className={"tower-floor" + (f.cleared ? " cleared" : "") + (f.unlocked ? "" : " locked")}
                  >
                    <span className="tower-no">{f.floor}</span>
                    <span className="tower-info">
                      <span className="tower-title">{f.title}</span>
                      <span className="stage-kinds">
                        {f.enemyKinds.map((k) => KIND_RU[k] ?? k).join(" · ")} · враги ×{f.statMul.toFixed(2)}
                      </span>
                      <span className="stage-reward">
                        +{f.reward} ✦{f.checkpointBonus > 0 ? ` · чекпоинт +${f.checkpointBonus} ✦` : ""}
                      </span>
                    </span>
                    {f.unlocked && (
                      <button className="card-btn" disabled={busy} onClick={() => startStage(f.id)}>
                        {f.cleared ? "Повтор" : "В бой"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {subTab === "trials" && (
        <>
          {!trials && <div className="note">Открывается…</div>}
          {trials && (
            <>
              <div className="note">
                Испытания персонажей: цепочки из 5 заданий. Пройдено цепочек: <b>{trials.done}</b> из {trials.trials.length}.
                Героиня должна быть в отряде.
              </div>
              <div className="trials-list">
                {trials.trials.map((t) => (
                  <div key={t.heroineId} className={"trial-card" + (t.done ? " done" : "")}>
                    <div className="trial-head">
                      <span className="trial-name">{t.name}</span>
                      <span className="trial-theme">{t.theme} · {ROLE_RU[t.role] ?? t.role}</span>
                    </div>
                    {t.steps.map((st) => {
                      const pct = Math.min(100, Math.round((st.progress / st.goal) * 100));
                      const ready = st.unlocked && !st.claimed && st.progress >= st.goal;
                      return (
                        <div
                          key={st.step}
                          className={
                            "trial-step" + (st.claimed ? " claimed" : "") + (st.unlocked ? "" : " locked")
                          }
                        >
                          <span className="trial-step-title">
                            {st.step}. {st.title}
                          </span>
                          <span className="trial-bar">
                            <i style={{ width: `${st.claimed ? 100 : pct}%` }} />
                          </span>
                          <span className="trial-nums">
                            {Math.min(st.progress, st.goal)}/{st.goal}
                          </span>
                          {st.claimed ? (
                            <span className="trial-done">✓</span>
                          ) : ready ? (
                            <button className="card-btn" onClick={() => claimStep(t.heroineId, st.step)}>
                              +{st.sparks} ✦
                            </button>
                          ) : (
                            <span className="trial-reward">+{st.sparks} ✦</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
