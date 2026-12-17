import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { initTelegram } from "./tg";
import { music, sfx, isMuted, setMuted } from "./sound";
import { AboutSheet } from "./AboutSheet";
import { Icon } from "./ui";

// Каждый экран — отдельный кусок кода: первый экран открывается сразу,
// остальные подгружаются в фоне и потом остаются в памяти (мгновенный переход).
const HomeScreen = lazy(() => import("./screens/HomeScreen").then((m) => ({ default: m.HomeScreen })));
const ShopScreen = lazy(() => import("./screens/ShopScreen").then((m) => ({ default: m.ShopScreen })));
const AlbumScreen = lazy(() => import("./screens/AlbumScreen").then((m) => ({ default: m.AlbumScreen })));
const TeamScreen = lazy(() => import("./screens/TeamScreen").then((m) => ({ default: m.TeamScreen })));
const AdventureScreen = lazy(() => import("./screens/AdventureScreen").then((m) => ({ default: m.AdventureScreen })));
const MemoryScreen = lazy(() => import("./screens/MemoryScreen").then((m) => ({ default: m.MemoryScreen })));
const ProfileScreen = lazy(() => import("./screens/ProfileScreen").then((m) => ({ default: m.ProfileScreen })));

const PRELOAD = [
  () => import("./screens/HomeScreen"),
  () => import("./screens/ShopScreen"),
  () => import("./screens/AlbumScreen"),
  () => import("./screens/TeamScreen"),
  () => import("./screens/AdventureScreen"),
  () => import("./screens/MemoryScreen"),
  () => import("./screens/ProfileScreen"),
];

export interface StateView {
  day: string;
  player: {
    id: string;
    name: string;
    photo: string | null;
    sparks: number;
    echo?: number;
    pigment: number;
    chests: number;
    createdAt: number;
  };
  theme: { id: string; title: string; line: string };
  featured: { id: string; name: string; title: string };
  seal: { available: boolean; amount: number };
  pity: { epic: number; legend: number; mythic: number; epicIn: number; legendIn: number; mythIn: number };
  night: null | { id: string; theme: { title: string }; hits: number; score: number; best: number };
  pendingOffer: null | { id: string; kind: string; cards: CardInfo[] };
  album: { owned: number; total: number };
  hallSeals: { used: number; limit: number };
  streak?: { current: number; best: number; lastDay: string | null; graceAvailable: boolean; graceDaysLeft: number; broken: boolean };
  birthdays?: Array<{ heroineId: string; name: string; title: string; kanji: string; claimed: boolean; sparks: number }>;
  lineOfNight?: { heroineId: string; name: string; line: string } | null;
  notify?: boolean;
  authMode: string;
  constants?: {
    chestSpark: number;
    manifestSparks: number;
    sealSparks: number;
    pityEpic: number;
    pityLegendary: number;
    pityMythic: number;
  };
}

export interface CardInfo {
  id: string;
  name: string;
  rarity: string;
  heroine: string;
  art: string;
  tags: string[];
}

type Tab = "home" | "shop" | "album" | "team" | "adventure" | "memory" | "profile";

interface AdventureGuard {
  active: boolean;
  leave: () => void;
}

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "home", label: "Шкатулка", icon: "chest" },
  { id: "shop", label: "Магазин", icon: "bag" },
  { id: "album", label: "Альбом", icon: "album" },
  { id: "team", label: "Команда", icon: "user" },
  { id: "adventure", label: "Приключения", icon: "star" },
  { id: "memory", label: "Память", icon: "moon" },
  { id: "profile", label: "Профиль", icon: "heart" },
];

function ScreenSkeleton() {
  return (
    <section className="screen" aria-busy="true">
      <div className="skeleton skeleton-title" />
      <div className="skeleton" />
      <div className="skeleton skeleton-short" />
    </section>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [visited, setVisited] = useState<Tab[]>(["home"]);
  const [state, setState] = useState<StateView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [soundReady, setSoundReady] = useState(false);
  const [leaveTo, setLeaveTo] = useState<Tab | null>(null);
  const adventureGuard = useRef<AdventureGuard | null>(null);

  useEffect(() => {
    initTelegram();
    const onMute = (e: Event) => setMutedState(!!(e as CustomEvent).detail);
    window.addEventListener("noyume:mute", onMute);
    // Музыка стартует после первого касания (браузеры не дают звук до жеста).
    const onFirst = () => setSoundReady(true);
    window.addEventListener("pointerdown", onFirst, { once: true });
    return () => {
      window.removeEventListener("noyume:mute", onMute);
      window.removeEventListener("pointerdown", onFirst);
    };
  }, []);

  // Фоновая подгрузка остальных экранов после первой отрисовки.
  useEffect(() => {
    if (!state) return;
    const t = window.setTimeout(() => {
      for (const load of PRELOAD) void load().catch(() => {});
    }, 350);
    return () => window.clearTimeout(t);
  }, [state]);

  // Меню — спокойная тема, «Приключения» (битвы и походы) — боевая.
  useEffect(() => {
    if (soundReady) music(tab === "adventure" ? "battle" : "theme");
  }, [soundReady, tab]);

  const reload = () => {
    api
      .get<StateView>("/api/state")
      .then(setState)
      .catch((e) => setError(String(e.message ?? e)));
  };

  useEffect(reload, []);

  if (error) {
    return <div className="boot">Не удалось загрузить: {error}</div>;
  }
  if (!state) {
    return <div className="boot">Ночь открывается…</div>;
  }

  const openTab = (next: Tab, force = false) => {
    sfx("tap");
    if (!force && next !== tab && adventureGuard.current?.active) {
      setLeaveTo(next);
      return;
    }
    setTab(next);
    setVisited((prev) => (prev.includes(next) ? prev : [...prev, next]));
  };

  const renderScreen = (id: Tab) => {
    if (id === "home") return <HomeScreen state={state} reload={reload} onOpenShop={() => openTab("shop")} />;
    if (id === "shop") return <ShopScreen reload={reload} />;
    if (id === "album") return <AlbumScreen />;
    if (id === "team") return <TeamScreen />;
    if (id === "adventure") return <AdventureScreen guardRef={adventureGuard} />;
    if (id === "memory") return <MemoryScreen />;
    return <ProfileScreen reload={reload} />;
  };

  return (
    <>
      <div className="ambient" aria-hidden="true" />
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <b>NoYume</b>
            <i>永暮</i>
          </div>
          <div className="top-actions">
            <button
              className="icon-btn"
              onClick={() => {
                setMuted(!muted);
                if (muted) sfx("tap");
              }}
              aria-label={muted ? "Включить звук" : "Выключить звук"}
              title={muted ? "Включить звук" : "Выключить звук"}
            >
              <Icon name={muted ? "mute" : "sound"} />
            </button>
            <button className="icon-btn" onClick={() => setAbout(true)} aria-label="Как сделана игра" title="Как сделана игра">
              <Icon name="info" />
            </button>
            <span className="sparks" title="Искры">
              <Icon name="spark" />
              {state.player.sparks}
            </span>
          </div>
        </header>
        <main className="view" tabIndex={-1}>
          {visited.map((id) => (
            <div key={id} className="tab-pane" hidden={tab !== id}>
              <Suspense fallback={<ScreenSkeleton />}>{renderScreen(id)}</Suspense>
            </div>
          ))}
        </main>
        <nav className="tabs" aria-label="Разделы">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tab ${tab === t.id ? "is-active" : ""}`}
              onClick={() => openTab(t.id)}
              aria-current={tab === t.id ? "page" : "false"}
            >
              <Icon name={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      </div>
      {about && <AboutSheet onClose={() => setAbout(false)} />}
      {leaveTo && (
        <div
          className="confirm-overlay"
          onClick={() => {
            sfx("tap");
            setLeaveTo(null);
          }}
        >
          <div
            className="confirm-card"
            role="dialog"
            aria-modal="true"
            aria-label="Выйти из боя?"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="confirm-mark" aria-hidden="true">
              ⚔
            </span>
            <h3>Бой ещё идёт</h3>
            <p>
              Если перейти на вкладку «{TABS.find((t) => t.id === leaveTo)?.label}», бой прервётся. Его прогресс и
              награды не сохранятся.
            </p>
            <div className="confirm-actions">
              <button
                className="btn btn-primary"
                onClick={() => {
                  sfx("tap");
                  setLeaveTo(null);
                }}
              >
                Остаться в бою
              </button>
              <button
                className="btn btn-ghost confirm-leave"
                onClick={() => {
                  sfx("tap");
                  const next = leaveTo;
                  setLeaveTo(null);
                  adventureGuard.current?.leave();
                  openTab(next, true);
                }}
              >
                Выйти из боя
              </button>
            </div>
          </div>
        </div>
      )}
      <div id="toasts" className="toasts" aria-live="polite" />
    </>
  );
}
