import { useEffect, useState } from "react";
import { api } from "./api";
import { initTelegram } from "./tg";
import { music, sfx, isMuted, setMuted } from "./sound";
import { AboutSheet } from "./AboutSheet";
import { HomeScreen, Icon } from "./screens/HomeScreen";
import { AlbumScreen } from "./screens/AlbumScreen";
import { TeamScreen } from "./screens/TeamScreen";
import { AdventureScreen } from "./screens/AdventureScreen";
import { MemoryScreen } from "./screens/MemoryScreen";
import { ShopScreen } from "./screens/ShopScreen";
import { ProfileScreen } from "./screens/ProfileScreen";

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

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "home", label: "Шкатулка", icon: "chest" },
  { id: "shop", label: "Магазин", icon: "bag" },
  { id: "album", label: "Альбом", icon: "album" },
  { id: "team", label: "Команда", icon: "user" },
  { id: "adventure", label: "Приключения", icon: "star" },
  { id: "memory", label: "Память", icon: "moon" },
  { id: "profile", label: "Профиль", icon: "heart" },
];

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [state, setState] = useState<StateView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [soundReady, setSoundReady] = useState(false);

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
          {tab === "home" && <HomeScreen state={state} reload={reload} onOpenShop={() => setTab("shop")} />}
          {tab === "shop" && <ShopScreen reload={reload} />}
          {tab === "album" && <AlbumScreen />}
          {tab === "team" && <TeamScreen />}
          {tab === "adventure" && <AdventureScreen />}
          {tab === "memory" && <MemoryScreen />}
          {tab === "profile" && <ProfileScreen reload={reload} />}
        </main>
        <nav className="tabs" aria-label="Разделы">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tab ${tab === t.id ? "is-active" : ""}`}
              onClick={() => {
                sfx("tap");
                setTab(t.id);
              }}
              aria-current={tab === t.id ? "page" : "false"}
            >
              <Icon name={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      </div>
      {about && <AboutSheet onClose={() => setAbout(false)} />}
      <div id="toasts" className="toasts" aria-live="polite" />
    </>
  );
}
