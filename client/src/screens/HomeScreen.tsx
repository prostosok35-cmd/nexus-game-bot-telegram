import { api } from "../api";
import { requestWriteAccess, tg } from "../tg";
import { sfx } from "../sound";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { StateView, CardInfo } from "../App";

const CHEST_COST_FALLBACK = 200;

const RARITY_TITLES: Record<string, string> = {
  common: "Обычная",
  rare: "Редкая",
  epic: "Эпическая",
  legendary: "Легендарная",
  mythic: "Мифическая",
};

// Фолбэк шансов — те же числа, что в server/content.ts (RARITIES).
// Живые значения подтягиваются из /api/meta.
const ODDS_FALLBACK: Array<[string, number]> = [
  ["common", 62],
  ["rare", 25],
  ["epic", 10],
  ["legendary", 2.5],
  ["mythic", 0.5],
];

const PITY_ROWS: Array<{
  key: "epic" | "legend" | "mythic";
  label: string;
  maxKey: "pityEpic" | "pityLegendary" | "pityMythic";
  color: string;
}> = [
  { key: "epic", label: "Эпическая", maxKey: "pityEpic", color: "#b06bff" },
  { key: "legend", label: "Легендарная", maxKey: "pityLegendary", color: "#f0a636" },
  { key: "mythic", label: "Мифическая", maxKey: "pityMythic", color: "#ff4f7d" },
];

const ICONS: Record<string, string> = {
  spark: '<path d="M12 3l2.1 6.4L20.5 11l-6.4 2.1L12 19.5l-2.1-6.4L3.5 11l6.4-1.6Z"/>',
  moon: '<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11Z"/>',
  chest:
    '<path d="M3.5 8.5h17V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M3.5 8.5A3.5 3.5 0 0 1 7 5h10a3.5 3.5 0 0 1 3.5 3.5"/><path d="M12 8.5v5"/>',
  album:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 15l4.5-4.5 3.5 3.5 3-3 5.5 5.5"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.8 20.5a7.2 7.2 0 0 1 14.4 0"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8Z"/>',
  bag: '<path d="M5 8.5h14l-1 11a2 2 0 0 1-2 1.8H8a2 2 0 0 1-2-1.8Z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="M4.5 12.5l5 5L19.5 6.5"/>',
  sound:
    '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.6 7.6 0 0 1 0 11"/>',
  mute:
    '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.6v.4"/>',
  bell: '<path d="M6 16.5h12l-1.5-2.2V11a4.5 4.5 0 0 0-9 0v3.3Z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
  share: '<path d="M12 15V4"/><path d="M8 8l4-4 4 4"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>',
  heart: '<path d="M12 20.3 4.8 13.4a4.6 4.6 0 0 1 6.5-6.5l.7.7.7-.7a4.6 4.6 0 0 1 6.5 6.5Z"/>',
};

export function Icon({ name, cls = "" }: { name: string; cls?: string }) {
  return (
    <svg
      className={cls}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? ICONS.spark }}
    />
  );
}

export function haptic(kind: "light" | "success" | "error" = "light") {
  const app = tg() as unknown as
    | { HapticFeedback?: { impactOccurred?(s: string): void; notificationOccurred?(s: string): void } }
    | null;
  try {
    if (kind === "success") app?.HapticFeedback?.notificationOccurred?.("success");
    else if (kind === "error") app?.HapticFeedback?.notificationOccurred?.("error");
    else app?.HapticFeedback?.impactOccurred?.("light");
  } catch {
    /* не в Telegram */
  }
}

export function toast(message: string, kind: "" | "good" | "error" = "") {
  const layer = document.getElementById("toasts");
  if (!layer) return;
  const el = document.createElement("div");
  el.className = `toast ${kind ? `is-${kind}` : ""}`;
  el.textContent = message;
  layer.append(el);
  setTimeout(() => {
    el.style.transition = "opacity 240ms, transform 240ms";
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

function pluralDays(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "день";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "дня";
  return "дней";
}

function lookClass(cardId: string) {
  const n = Number(String(cardId).split("-").pop());
  return Number.isFinite(n) ? `look-${((n - 1) % 4) + 1}` : "look-1";
}

function CardFace({
  card,
  heroineName,
  rarityTitle,
  stateClass = "",
  onClick,
}: {
  card: CardInfo;
  heroineName: string;
  rarityTitle: string;
  stateClass?: string;
  onClick?: () => void;
}) {
  return (
    <article
      className={`card r-${card.rarity} offer-card ${stateClass}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
    >
      <div className={`card-art ${lookClass(card.id)}`}>
        <img src={card.art} alt={card.name} loading="lazy" />
        <div className="veil" />
      </div>
      <span className="rarity-chip">{rarityTitle}</span>
      <div className="card-meta">
        <span className="card-name">{card.name}</span>
        <span className="card-sub">{heroineName}</span>
      </div>
    </article>
  );
}

/* ── проявка: стираем туман с портрета ─────────────────── */

function ManifestOverlay({
  instanceId,
  card,
  onClose,
}: {
  instanceId: string;
  card: CardInfo;
  onClose: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meterRef = useRef<HTMLElement>(null);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [gift, setGift] = useState<{ name: string; line: string } | null>(null);
  const [gained, setGained] = useState<number | null>(null);
  const engine = useRef({
    grid: new Uint8Array(18 * 26),
    marks: 0,
    last: null as null | { x: number; y: number },
    drawing: false,
    done: false,
    width: 0,
    height: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;
    const st = engine.current;

    const paintFog = () => {
      const g = ctx2d.createLinearGradient(0, 0, st.width * 0.6, st.height);
      g.addColorStop(0, "rgba(9, 8, 16, 0.985)");
      g.addColorStop(0.55, "rgba(14, 12, 26, 0.965)");
      g.addColorStop(1, "rgba(7, 6, 12, 0.99)");
      ctx2d.globalCompositeOperation = "source-over";
      ctx2d.fillStyle = g;
      ctx2d.fillRect(0, 0, st.width, st.height);
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * st.width;
        const y = Math.random() * st.height;
        ctx2d.fillStyle = `rgba(231, 192, 124, ${Math.random() * 0.06})`;
        ctx2d.fillRect(x, y, 1, 1);
      }
      ctx2d.globalCompositeOperation = "destination-out";
    };

    let tries = 0;
    const start = () => {
      const rect = stage.getBoundingClientRect();
      if ((!rect.width || !rect.height) && tries++ < 30) {
        requestAnimationFrame(start);
        return;
      }
      st.width = rect.width;
      st.height = rect.height;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintFog();
    };
    requestAnimationFrame(start);

    const RADIUS = 46;
    const COLS = 18;
    const ROWS = 26;
    const TARGET = 0.6;

    const finish = () => {
      if (st.done) return;
      st.done = true;
      haptic("success");
      sfx("manifest");
      setFinished(true);
      canvas.style.transition = "opacity 700ms ease";
      canvas.style.opacity = "0";
      if (meterRef.current) meterRef.current.style.width = "100%";
    };

    const brush = (x: number, y: number) => {
      if (st.done) return;
      ctx2d.globalCompositeOperation = "destination-out";
      ctx2d.lineWidth = RADIUS * 2;
      ctx2d.lineCap = "round";
      ctx2d.lineJoin = "round";
      ctx2d.strokeStyle = "rgba(0,0,0,1)";
      ctx2d.fillStyle = "rgba(0,0,0,1)";
      if (st.last) {
        ctx2d.beginPath();
        ctx2d.moveTo(st.last.x, st.last.y);
        ctx2d.lineTo(x, y);
        ctx2d.stroke();
      }
      ctx2d.beginPath();
      ctx2d.arc(x, y, RADIUS, 0, Math.PI * 2);
      ctx2d.fill();
      st.last = { x, y };

      const cw = st.width / COLS;
      const chh = st.height / ROWS;
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          const idx = row * COLS + col;
          if (st.grid[idx]) continue;
          const cx = (col + 0.5) * cw;
          const cy = (row + 0.5) * chh;
          if ((cx - x) ** 2 + (cy - y) ** 2 < RADIUS * RADIUS * 0.85) {
            st.grid[idx] = 1;
            st.marks += 1;
          }
        }
      }
      const pct = st.marks / (COLS * ROWS);
      if (meterRef.current)
        meterRef.current.style.width = `${Math.min(100, Math.round((pct / TARGET) * 100))}%`;
      if (pct >= TARGET) finish();
    };

    const pointFrom = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const down = (event: PointerEvent) => {
      if (st.done) return;
      st.drawing = true;
      st.last = null;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* ок */
      }
      const p = pointFrom(event);
      brush(p.x, p.y);
    };
    const move = (event: PointerEvent) => {
      if (!st.drawing || st.done) return;
      const p = pointFrom(event);
      brush(p.x, p.y);
    };
    const stop = () => {
      st.drawing = false;
      st.last = null;
    };

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
    canvas.addEventListener("pointerleave", stop);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", stop);
      canvas.removeEventListener("pointercancel", stop);
      canvas.removeEventListener("pointerleave", stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    if (!finished || saving) return;
    setSaving(true);
    try {
      const res = await api.post<{
        card?: { lines?: string[] };
        gained?: number;
        gift?: { name: string; line: string } | null;
      }>("/api/manifest", { instanceId });
      setLines(res.card?.lines ?? []);
      setGained(res.gained ?? 0);
      setGift(res.gift ?? null);
      setSaved(true);
      sfx("pick");
      if (res.gained) toast(`+${res.gained} искр за проявку`, "good");
    } catch (e) {
      sfx("error");
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setSaving(false);
    }
  };

    return createPortal(
    <div className={`manifest${finished ? " is-done" : ""}`}>
      <div className="manifest-top">
        <span className="eyebrow">Проявка · {card.name}</span>
        <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
          <Icon name="close" />
        </button>
      </div>
      <div className="manifest-stage" ref={stageRef}>
        <img src={card.art} alt={card.name} />
        <canvas ref={canvasRef} />
        <div className="manifest-glow" />
      </div>
      <div className="manifest-bottom">
        <h2>{card.name}</h2>
        <div className="brush-meter">
          <i ref={meterRef} />
        </div>
        <p className="manifest-hint">{finished ? "Проявлено" : "Проведи по портрету — туман сойдёт"}</p>
        <div className="manifest-lines">
          {lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {gift && (
            <p className="manifest-gift">
              <b>{gift.name}:</b> «{gift.line}»
            </p>
          )}
        </div>
        <button className="btn btn-primary" disabled={!finished || saving} onClick={saved ? onClose : save}>
          {saving ? "Записываю в альбом…" : saved ? (gained ? `Готово · +${gained} искр` : "Готово") : "В альбом"}
        </button>
      </div>
    </div>,
    document.body,
  );
}

/* ── главный экран: шкатулка ───────────────────────────── */

type Overlay = { kind: "offer" } | { kind: "manifest"; instanceId: string; card: CardInfo } | null;

interface QuestRow {
  id: string;
  title: string;
  goal: number;
  progress: number;
  claimed: boolean;
  sparks: number;
}

interface AchieveRow {
  id: string;
  title: string;
  goal: number;
  progress: number;
  claimed: boolean;
  sparks: number;
}

function QuestsPanel({ reload }: { reload: () => void }) {
  const [quests, setQuests] = useState<QuestRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get<{ quests: QuestRow[] }>("/api/quests")
      .then((r) => setQuests(r.quests))
      .catch(() => setQuests([]));
  }, []);

  const claim = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ sparks: number }>("/api/quests/claim", { questId: id });
      haptic("success");
      sfx("coin");
      toast(`+${r.sparks} искр`, "good");
      reload();
      api
        .get<{ quests: QuestRow[] }>("/api/quests")
        .then((x) => setQuests(x.quests))
        .catch(() => {});
    } catch (e) {
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!quests || quests.every((q) => q.claimed)) return null;
  return (
    <div className="pity">
      <span className="eyebrow">Задания дня</span>
      {quests.map((q) => {
        const pct = Math.min(100, Math.round((q.progress / q.goal) * 100));
        const ready = q.progress >= q.goal && !q.claimed;
        return (
          <div className="row-between quest-row" key={q.id}>
            <span style={{ color: q.claimed ? "var(--muted-2)" : "var(--text)" }}>
              {q.title}
              {!q.claimed && (
                <i className="muted" style={{ marginLeft: 6, fontStyle: "normal", fontSize: 11 }}>
                  {q.progress}/{q.goal}
                </i>
              )}
            </span>
            {q.claimed ? (
              <span className="muted">
                <Icon name="check" />
              </span>
            ) : ready ? (
              <button className="quest-claim" disabled={busy} onClick={() => claim(q.id)}>
                +{q.sparks}
              </button>
            ) : (
              <span className="muted" style={{ fontSize: 11 }}>
                <Icon name="spark" /> {q.sparks}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function AchievementsPanel({ reload }: { reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<AchieveRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || list) return;
    api
      .get<{ list: AchieveRow[] }>("/api/achievements")
      .then((r) => setList(r.list))
      .catch(() => setList([]));
  }, [open, list]);

  const claim = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ sparks: number }>("/api/achievements/claim", { id });
      haptic("success");
      sfx("coin");
      toast(`+${r.sparks} искр`, "good");
      setList(null);
      reload();
    } catch (e) {
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button className="linkish achievements-toggle" onClick={() => setOpen(true)}>
        Достижения
      </button>
    );
  }
  return (
    <div className="pity">
      <div className="row-between">
        <span className="eyebrow">Достижения</span>
        <button className="linkish" onClick={() => setOpen(false)}>
          свернуть
        </button>
      </div>
      {!list && <span className="muted">Открывается…</span>}
      {list?.map((a) => {
        const pct = Math.min(100, Math.round((a.progress / a.goal) * 100));
        const ready = a.progress >= a.goal && !a.claimed;
        return (
          <div className="achieve-row" key={a.id}>
            <div className="row-between">
              <span style={{ color: a.claimed ? "var(--muted-2)" : "var(--text)" }}>{a.title}</span>
              {a.claimed ? (
                <span className="muted">
                  <Icon name="check" />
                </span>
              ) : ready ? (
                <button className="quest-claim" disabled={busy} onClick={() => claim(a.id)}>
                  +{a.sparks}
                </button>
              ) : (
                <span className="muted" style={{ fontSize: 11 }}>
                  <Icon name="spark" /> {a.sparks}
                </span>
              )}
            </div>
            {!a.claimed && (
              <div className="pity-track">
                <i style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface MetaLite {
  heroines: Record<string, string>;
  rarities: Record<string, { title: string; chance: number }>;
}

export function HomeScreen({ state, reload, onOpenShop }: { state: StateView; reload: () => void; onOpenShop?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [meta, setMeta] = useState<MetaLite | null>(null);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [bdayBusy, setBdayBusy] = useState(false);

  const econ = state.constants ?? {
    chestSpark: CHEST_COST_FALLBACK,
    pityEpic: 10,
    pityLegendary: 40,
    pityMythic: 120,
  };
  const cost = econ.chestSpark ?? CHEST_COST_FALLBACK;
  const sparks = state.player.sparks;
  const canPay = sparks >= cost;
  const offer = state.pendingOffer;

  useEffect(() => {
    api
      .get<{ heroines: Array<{ id: string; name: string }>; rarities: Record<string, { title: string; chance: number }> }>(
        "/api/meta",
      )
      .then((m) =>
        setMeta({
          heroines: Object.fromEntries(m.heroines.map((h) => [h.id, h.name])),
          rarities: m.rarities,
        }),
      )
      .catch(() => {});
  }, []);

  const openChest = async () => {
    if (busy || offer) return;
    if (!canPay) {
      toast("Не хватает искр", "error");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/chest/open", { kind: "spark" });
      haptic("success");
      sfx("chest");
      reload();
      setOverlay({ kind: "offer" });
    } catch (e) {
      sfx("error");
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setBusy(false);
    }
  };

  const pickCard = async (card: CardInfo) => {
    if (!offer || pickedId || busy) return;
    setPickedId(card.id);
    setBusy(true);
    try {
      const res = await api.post<{
        converted?: boolean;
        pigment?: number;
        instanceId?: string | null;
      }>("/api/chest/pick", { offerId: offer.id, cardId: card.id });
      haptic("success");
      sfx("pick");
      reload();
      if (res.converted) {
        toast(`Лимит копий — +${res.pigment} пигмента`, "good");
        setOverlay(null);
        setPickedId(null);
      } else if (res.instanceId) {
        setOverlay({ kind: "manifest", instanceId: res.instanceId, card });
      } else {
        setOverlay(null);
        setPickedId(null);
      }
    } catch (e) {
      sfx("error");
      toast(String((e as Error).message ?? e), "error");
      setPickedId(null);
    } finally {
      setBusy(false);
    }
  };

  const seal = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ gained: number; streak?: { current: number; bonus: number; milestone: number } }>("/api/seal");
      haptic("success");
      sfx("seal");
      if (r.streak?.bonus) {
        sfx("coin");
        toast(`Серия ${r.streak.current} дн. · +${r.streak.bonus} искр`, "good");
      }
      reload();
    } catch (e) {
      sfx("error");
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setBusy(false);
    }
  };

  const claimBirthday = async (heroineId: string) => {
    if (bdayBusy) return;
    setBdayBusy(true);
    try {
      const r = await api.post<{ gained: number; echoLine?: { name: string; line: string } | null }>("/api/birthday/claim", {
        heroineId,
      });
      haptic("success");
      sfx("birthday");
      toast(r.echoLine ? `${r.echoLine.name}: «${r.echoLine.line}»` : `+${r.gained} искр`, "good");
      reload();
    } catch (e) {
      sfx("error");
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setBdayBusy(false);
    }
  };

  const toggleNotify = async () => {
    if (notifyBusy) return;
    const enable = !state.notify;
    setNotifyBusy(true);
    try {
      if (enable && state.authMode !== "dev") {
        const granted = await requestWriteAccess();
        if (!granted) {
          toast("Без разрешения бот не сможет написать первым", "error");
          return;
        }
      }
      await api.post("/api/notify", { enabled: enable });
      sfx(enable ? "seal" : "tap");
      toast(enable ? "Напоминания включены: один раз вечером" : "Напоминания выключены", "good");
      reload();
    } catch (e) {
      sfx("error");
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setNotifyBusy(false);
    }
  };

  const odds: Array<[string, number]> = meta
    ? Object.entries(meta.rarities)
        .sort((a, b) => b[1].chance - a[1].chance)
        .map(([id, r]) => [id, r.chance])
    : ODDS_FALLBACK;

  const rarityTitle = (id: string) => meta?.rarities?.[id]?.title ?? RARITY_TITLES[id] ?? id;

  return (
    <section className="screen">
      <div className="chest-stage">
        <div className="chest-glow" />
        <div className="chest">
          <div className="chest-lid" />
          <div className="chest-body">
            <div className="chest-crest">月</div>
          </div>
        </div>
      </div>

      <div className="center">
        <h1 style={{ fontSize: 30 }}>Шкатулка</h1>
        <p className="muted" style={{ margin: "6px 0 0" }}>
          Сначала вспышка, потом выбор одной карты из трёх.
        </p>
      </div>

      {offer ? (
        <button className="btn btn-primary" onClick={() => setOverlay({ kind: "offer" })}>
          Продолжить открытие
        </button>
      ) : (
        <button className="btn btn-primary" disabled={busy || !canPay} onClick={openChest}>
          Открыть шкатулку{" "}
          <span className="count">
            <Icon name="spark" /> {cost}
          </span>
        </button>
      )}
      {!canPay && !offer && (
        <p className="muted center">Не хватает {cost - sparks} искр. Печать и ночь добавят.</p>
      )}

      {state.seal.available ? (
        <button className="btn btn-ghost" disabled={busy} onClick={seal}>
          <Icon name="moon" /> Забрать печать <span className="count">+{state.seal.amount}</span>
        </button>
      ) : (
        <div className="row-between" style={{ padding: "4px 2px" }}>
          <span className="muted">Печать сегодня уже стоит</span>
          <span className="muted">
            <Icon name="check" />
          </span>
        </div>
      )}

      {state.birthdays
        ?.filter((b) => !b.claimed)
        .map((b) => (
          <div className="birthday-card" key={b.heroineId}>
            <span className="birthday-kanji">{b.kanji}</span>
            <div className="birthday-text">
              <b>Сегодня день рождения {b.name}</b>
              <i>
                {b.title} · подарок +{b.sparks} искр
              </i>
            </div>
            <button className="quest-claim" disabled={bdayBusy} onClick={() => claimBirthday(b.heroineId)}>
              +{b.sparks}
            </button>
          </div>
        ))}
      {state.birthdays
        ?.filter((b) => b.claimed)
        .map((b) => (
          <p className="muted center" key={b.heroineId}>
            Подарок ко дню рождения {b.name} уже получен
          </p>
        ))}

      {state.streak && (
        <div className="pity streak-card">
          <div className="row-between">
            <span className="eyebrow">Серия печатей</span>
            <span className="muted" style={{ fontSize: 11 }}>
              лучшая — {state.streak.best} дн.
            </span>
          </div>
          <div className="streak-main">
            <b>{state.streak.current || 0}</b>
            <span>{pluralDays(state.streak.current || 0)} подряд</span>
          </div>
          <p className="streak-hint">
            {state.streak.current > 0
              ? state.streak.graceAvailable
                ? "Один пропуск в неделю не сломает серию."
                : `Прощающий день вернётся через ${state.streak.graceDaysLeft} дн.`
              : "Забирай печать каждый день — на 3, 7, 14 и 28 день ждут бонусы искр."}
          </p>
        </div>
      )}

      <button
        className={"btn btn-ghost notify-row" + (state.notify ? " is-on" : "")}
        disabled={notifyBusy}
        onClick={toggleNotify}
      >
        <Icon name="bell" /> {state.notify ? "Напоминания вечером включены" : "Напоминать вечером о печати"}
      </button>

      <div className="pity">
        <div className="row-between" style={{ marginBottom: 2 }}>
          <span className="eyebrow">Шкала гарантий</span>
          <span className="muted" style={{ fontSize: 11 }}>
            не сбрасывается
          </span>
        </div>
        {PITY_ROWS.map((row) => {
          const value = state.pity[row.key];
          const max = (econ as unknown as Record<string, number>)[row.maxKey] ?? 1;
          const pct = Math.min(100, Math.round((value / max) * 100));
          return (
            <div className="pity-row" key={row.key}>
              <span>{row.label}</span>
              <div className="pity-track">
                <i style={{ width: `${pct}%`, ["--pity-color" as string]: row.color }} />
              </div>
              <b>{Math.max(1, max - value)}</b>
            </div>
          );
        })}
      </div>

      <div className="pity">
        <span className="eyebrow">Шансы до оплаты</span>
        {odds.map(([id, chance]) => (
          <div className="row-between" key={id}>
            <span style={{ color: `var(--r-${id})` }}>{rarityTitle(id)}</span>
            <b>{chance}%</b>
          </div>
        ))}
        <div className="hr" />
        <div className="row-between">
          <span className="muted">Героиня луны</span>
          <b style={{ color: "var(--gold-2)" }}>{state.featured.name}</b>
        </div>
      </div>

      {state.lineOfNight && (
        <div className="line-of-night">
          <span className="eyebrow">Строка ночи</span>
          <p>«{state.lineOfNight.line}»</p>
          <i>— {state.lineOfNight.name}</i>
        </div>
      )}

      <QuestsPanel reload={reload} />
      <AchievementsPanel reload={reload} />

      <button className="shop-promo" onClick={onOpenShop}>
        <span className="shop-promo-icon">
          <Icon name="bag" />
        </span>
        <span className="shop-promo-text">
          <b>Магазин</b>
          <i>Карточки дня за искры, наборы, архив и лунный пропуск</i>
        </span>
        <span className="shop-promo-go">→</span>
      </button>

      <p className="muted">
        Случайность остаётся, но выбор — за тобой. Поэтому «мне выпал мусор» здесь не бывает.
      </p>

      {overlay?.kind === "offer" && offer &&
        createPortal(
          <div className="overlay">
            <div className="offer">
              <h2>Вспышка</h2>
              <p className="offer-sub">Выбери одну карточку. Остальные вернутся в пул.</p>
              <div className="offer-cards">
                {offer.cards.map((c) => (
                  <CardFace
                    key={c.id}
                    card={c}
                    heroineName={meta?.heroines?.[c.heroine] ?? c.heroine}
                    rarityTitle={rarityTitle(c.rarity)}
                    stateClass={pickedId == null ? "" : pickedId === c.id ? "is-picked" : "is-faded"}
                    onClick={() => pickCard(c)}
                  />
                ))}
              </div>
              <button
                className="linkish"
                onClick={() => {
                  setOverlay(null);
                  setPickedId(null);
                }}
              >
                вернуться позже
              </button>
            </div>
          </div>,
          document.body,
        )}

      {overlay?.kind === "manifest" && (
        <ManifestOverlay
          instanceId={overlay.instanceId}
          card={overlay.card}
          onClose={() => {
            setOverlay(null);
            setPickedId(null);
            reload();
          }}
        />
      )}
    </section>
  );
}
