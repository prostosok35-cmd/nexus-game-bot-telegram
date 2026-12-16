// Мини-игра «Память ночи» (задача 2.7/2.8): панель четырёх лун, сервер показывает
// последовательность вспышками, игрок повторяет. Вся логика и награда — на сервере.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Icon, haptic, toast } from "./HomeScreen";
import { sfx } from "../sound";

interface MemoryStart {
  day: string;
  gameNo: number;
  moons: number[];
  hash: string;
  gamesLeft: number;
}

interface MemoryFinish {
  correct: boolean;
  score: number;
  sparks: number;
  totalSparks: number;
  gamesLeft: number;
}

type Phase = "idle" | "show" | "input" | "done";

const MOON_GLYPHS = ["🌑", "🌒", "🌓", "🌔"];
const MOON_TITLES = ["Новолуние", "Растущий серп", "Первая четверть", "Полнолуние"];

export function MemoryScreen() {
  const [gamesLeft, setGamesLeft] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [lit, setLit] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [result, setResult] = useState<MemoryFinish | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gameRef = useRef<MemoryStart | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => () => timersRef.current.forEach((t) => window.clearTimeout(t)), []);

  const clearTimers = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  };

  const showSequence = useCallback((moons: number[]) => {
    setPhase("show");
    setPicked([]);
    clearTimers();
    // Вспышка: 420 мс свет, 260 мс пауза.
    moons.forEach((moon, i) => {
      timersRef.current.push(
        window.setTimeout(() => {
          setLit(moon);
          haptic("light");
          sfx("heal");
        }, i * 680 + 400),
      );
      timersRef.current.push(window.setTimeout(() => setLit(null), i * 680 + 400 + 420));
    });
    timersRef.current.push(
      window.setTimeout(() => {
        setPhase("input");
      }, moons.length * 680 + 500),
    );
  }, []);

  const start = async () => {
    if (gamesLeft === 0) return;
    setError(null);
    setResult(null);
    try {
      const g = await api.post<MemoryStart>("/api/memory/start");
      gameRef.current = g;
      setGamesLeft(g.gamesLeft);
      showSequence(g.moons);
    } catch (e) {
      setError(String((e as Error).message ?? e));
      if (String((e as Error).message ?? "").includes("Лимит")) setGamesLeft(0);
    }
  };

  const pick = (moon: number) => {
    if (phase !== "input" || !gameRef.current) return;
    const next = [...picked, moon];
    setPicked(next);
    haptic("light");
    sfx("tap");
    const seq = gameRef.current.moons;
    if (next.length >= seq.length) {
      finish(next);
    }
  };

  const finish = async (input: number[]) => {
    const g = gameRef.current;
    if (!g) return;
    setPhase("done");
    try {
      // Пауза после ввода — чтобы финиш не ушёл раньше показа последней вспышки игроку.
      await new Promise((r) => setTimeout(r, 350));
      const res = await api.post<MemoryFinish>("/api/memory/finish", { gameNo: g.gameNo, seq: input });
      setResult(res);
      setGamesLeft(res.gamesLeft);
      if (res.correct) {
        haptic("success");
        sfx("win");
        toast(`В память ночи +${res.sparks} искр`, "good");
      } else {
        haptic("error");
        sfx("error");
      }
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  const reset = () => {
    clearTimers();
    gameRef.current = null;
    setPhase("idle");
    setPicked([]);
    setResult(null);
    setLit(null);
  };

  return (
    <section className="screen">
      <h2 className="screen-title">Память ночи</h2>
      <p className="muted center" style={{ marginTop: -6 }}>
        Луна покажет вспышки — повтори их порядок. 3 игры в день.
      </p>

      <div className={`memory-board ${phase === "show" ? "is-showing" : ""} ${phase === "input" ? "is-input" : ""}`}>
        {[1, 2, 3, 4].map((moon) => (
          <button
            key={moon}
            className={`memory-moon ${lit === moon ? "is-lit" : ""} ${picked.includes(moon) ? "is-picked" : ""}`}
            onClick={() => pick(moon)}
            disabled={phase !== "input"}
            aria-label={MOON_TITLES[moon - 1]}
          >
            <span className="memory-glyph">{MOON_GLYPHS[moon - 1]}</span>
          </button>
        ))}
      </div>

      <div className="memory-status">
        {phase === "idle" && <span className="muted">Готова к ночи?</span>}
        {phase === "show" && <span className="memory-hint">Смотри…</span>}
        {phase === "input" && (
          <span className="memory-hint">
            Повтори: {picked.length}/{gameRef.current?.moons.length ?? 0}
          </span>
        )}
        {phase === "done" && result && (
          <span className={result.correct ? "memory-good" : "memory-bad"}>
            {result.correct ? `Верно! +${result.score} очков, +${result.sparks} искр` : "Ночь запомнила не всё"}
          </span>
        )}
      </div>

      {error && <div className="note error">{error}</div>}

      <div className="memory-actions">
        {(phase === "idle" || phase === "done") && (
          <button className="btn btn-primary" onClick={phase === "done" ? reset : start} disabled={gamesLeft === 0}>
            <Icon name="moon" />
            {phase === "done" ? "Ещё раз" : "Начать игру"}
          </button>
        )}
        {phase === "input" && picked.length > 0 && (
          <button className="btn btn-ghost" onClick={() => finish(picked)}>
            Завершить
          </button>
        )}
      </div>

      {gamesLeft !== null && (
        <p className="muted center" style={{ fontSize: 12 }}>
          Игр осталось сегодня: {gamesLeft}
        </p>
      )}
    </section>
  );
}
