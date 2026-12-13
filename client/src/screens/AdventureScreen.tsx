// Приключения: этапы главы 1 и бой (задача 1.6).
// Клиент только показывает состояние и выбирает действия; вся логика — на сервере.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";

interface ChaptersView {
  chapters: {
    id: string;
    title: string;
    stages: { id: string; index: number; title: string; enemyKinds: string[]; reward: number; cleared: boolean }[];
  }[];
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
}

interface SkillInfo {
  name: string;
  kind: "damage" | "heal" | "shield" | "taunt" | "buff";
  power: number;
  cost: number;
}

interface EngineState {
  turn: number;
  units: UnitState[];
  specs: Record<string, { uid: string; name: string; side: "team" | "enemy"; kind: string; basic: SkillInfo; active: SkillInfo; active2?: SkillInfo }>;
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

interface BattleStepResult extends BattleView {
  events: { text: string }[];
  rewards?: { sparks: number };
}

const KIND_RU: Record<string, string> = {
  hero: "Героиня",
  normal: "Рядовой",
  guard: "Страж",
  support: "Поддержка",
  elite: "Элита",
  boss: "Босс",
};

interface StepAction {
  type: "basic" | "ability";
  unitIdx: number;
  targetIdx: number;
}

function actorOf(state: EngineState): UnitState | undefined {
  return state.units.find((u) => u.uid === state.order[state.cursor]);
}

export function AdventureScreen() {
  const [chapters, setChapters] = useState<ChaptersView | null>(null);
  const [battle, setBattle] = useState<BattleView | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [pending, setPending] = useState<{ type: "basic" | "ability"; targetSide: "team" | "enemy" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [rewards, setRewards] = useState<number | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    api
      .get<ChaptersView>("/api/chapters")
      .then(setChapters)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  }, []);

  const pushLog = (events: { text: string }[]) => {
    if (events.length === 0) return;
    setLog((prev) => [...events.map((e) => e.text).reverse(), ...prev].slice(0, 8));
  };

  const step = useCallback(async (view: BattleView, action: StepAction) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    try {
      // Ход героини, затем — автоматически все ходы врагов, пока не вернётся ход героини.
      let r: BattleStepResult = await api.post<BattleStepResult>("/api/battle/action", {
        battleId: view.battleId,
        action,
      });
      setBattle({ battleId: r.battleId, stageId: r.stageId, status: r.status, state: r.state });
      pushLog(r.events);
      if (r.rewards) setRewards(r.rewards.sparks);
      while (r.status === "active" && actorOf(r.state)?.side === "enemy") {
        r = await api.post<BattleStepResult>("/api/battle/action", {
          battleId: r.battleId,
          action: { type: "basic", unitIdx: r.state.cursor, targetIdx: r.state.cursor },
        });
        setBattle({ battleId: r.battleId, stageId: r.stageId, status: r.status, state: r.state });
        pushLog(r.events);
      }
      setPending(null);
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
      setPending(null);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const startStage = async (stageId: string) => {
    setMsg(null);
    setRewards(null);
    setLog([]);
    setPending(null);
    try {
      const r = await api.post<{ battleId: string; stageId: string; state: EngineState }>("/api/battle/start", { stageId });
      const view: BattleView = { battleId: r.battleId, stageId: r.stageId, status: "active", state: r.state };
      setBattle(view);
      // Если самый быстрый — враг, первый ход происходит сам.
      if (actorOf(r.state)?.side === "enemy") void step(view, { type: "basic", unitIdx: r.state.cursor, targetIdx: r.state.cursor });
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    }
  };

  const backToStages = () => {
    setBattle(null);
    setPending(null);
    setRewards(null);
    setChapters(null);
    api
      .get<ChaptersView>("/api/chapters")
      .then(setChapters)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  };

  const onUnitClick = (u: UnitState) => {
    if (!battle || !pending || busy || !u.alive || u.side !== pending.targetSide) return;
    void step(battle, { type: pending.type, unitIdx: battle.state.cursor, targetIdx: battle.state.order.indexOf(u.uid) });
  };

  if (battle) {
    const state = battle.state;
    const actor = actorOf(state);
    const spec = actor ? state.specs[actor.uid] : undefined;
    const skill = spec ? (actor!.phase === 2 && spec.active2 ? spec.active2 : spec.active) : undefined;
    const enemies = state.units.filter((u) => u.side === "enemy");
    const team = state.units.filter((u) => u.side === "team");
    const ended = state.status !== "active";
    const targeting = pending !== null && !busy;

    const unitCard = (u: UnitState) => {
      const isTarget = targeting && u.alive && u.side === pending!.targetSide;
      const hpPct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
      return (
        <button
          key={u.uid}
          className={
            "unit" +
            (u.alive ? "" : " dead") +
            (isTarget ? " clickable" : "") +
            (actor?.uid === u.uid ? " acting" : "")
          }
          onClick={() => onUnitClick(u)}
          disabled={!isTarget}
        >
          <span className="unit-top">
            <span className="unit-name">{u.name}</span>
            <span className="unit-badge">{KIND_RU[u.kind] ?? u.kind}</span>
          </span>
          <span className="hp-bar">
            <i style={{ width: `${hpPct}%` }} />
          </span>
          <span className="unit-nums">
            {u.hp}/{u.maxHp}
            {u.shield > 0 ? ` +🛡${u.shield}` : ""}
          </span>
          <span className="unit-buffs">
            {u.side === "team" ? `⚡${u.energy}` : ""}
            {u.tauntTurns > 0 ? " 😠" : ""}
            {u.atkBuffTurns > 0 ? " 💪" : ""}
            {u.phase === 2 ? " 🔥фаза 2" : ""}
          </span>
        </button>
      );
    };

    return (
      <section className="screen">
        <h2 className="screen-title">Бой</h2>
        <div className="battle-turn">Ход {state.turn} · {ended ? "" : `ходит: ${actor?.name ?? "…"}`}</div>
        <div className="battle-row">{enemies.map(unitCard)}</div>
        <div className="battle-row">{team.map(unitCard)}</div>

        {!ended && (
          <div className="battle-actions">
            {pending ? (
              <div className="note">
                Выбери цель: {pending.targetSide === "enemy" ? "врага" : "союзницу"}
                <button className="card-btn" onClick={() => setPending(null)} disabled={busy}>
                  Отмена
                </button>
              </div>
            ) : (
              actor?.side === "team" &&
              skill && (
                <>
                  <button className="card-btn" disabled={busy} onClick={() => setPending({ type: "basic", targetSide: "enemy" })}>
                    Базовая атака
                  </button>
                  <button
                    className="card-btn"
                    disabled={busy || actor.energy < skill.cost}
                    onClick={() =>
                      setPending({ type: "ability", targetSide: skill.kind === "heal" || skill.kind === "shield" || skill.kind === "buff" ? "team" : "enemy" })
                    }
                  >
                    {skill.name} (⚡{skill.cost})
                  </button>
                </>
              )
            )}
          </div>
        )}

        {log.length > 0 && (
          <div className="battle-log">
            {log.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}
        {msg && <div className="note error">{msg}</div>}

        {ended && (
          <div className="battle-end">
            {state.status === "win" ? "Победа!" : "Поражение…"}
            {state.status === "win" && rewards !== null && <div className="note">Награда: +{rewards} искр</div>}
            {state.status === "win" && rewards === null && <div className="note">Этап уже пройден — без награды.</div>}
            <button className="card-btn" onClick={backToStages}>
              К этапам
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="screen">
      <h2 className="screen-title">Приключения</h2>
      {!chapters && <div className="note">Открывается…</div>}
      {msg && <div className="note error">{msg}</div>}
      {chapters?.chapters.map((ch) => (
        <div key={ch.id}>
          <h3 className="chapter-title">{ch.title}</h3>
          <div className="stage-list">
            {ch.stages.map((s) => (
              <button key={s.id} className={s.cleared ? "stage-card cleared" : "stage-card"} onClick={() => startStage(s.id)} disabled={busy}>
                <span className="stage-name">{s.index + 1}. {s.title}</span>
                <span className="stage-kinds">{s.enemyKinds.map((k) => KIND_RU[k] ?? k).join(" · ")}</span>
                <span className="stage-reward">{s.cleared ? "✓ " : ""}+{s.reward} ✦</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="note">Состав отряда меняется на вкладке «Команда».</div>
    </section>
  );
}
