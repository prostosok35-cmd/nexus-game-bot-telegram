import { useEffect, useState } from "react";
import { api } from "./api";
import { initTelegram } from "./tg";
import { HomeScreen } from "./screens/HomeScreen";
import { AlbumScreen } from "./screens/AlbumScreen";
import { TeamScreen } from "./screens/TeamScreen";
import { AdventureScreen } from "./screens/AdventureScreen";

export interface StateView {
  day: string;
  player: {
    id: string;
    name: string;
    photo: string | null;
    sparks: number;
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
  authMode: string;
}

export interface CardInfo {
  id: string;
  name: string;
  rarity: string;
  heroine: string;
  art: string;
  tags: string[];
}

type Tab = "home" | "album" | "team" | "adventure";

const TABS: { id: Tab; title: string }[] = [
  { id: "home", title: "Домой" },
  { id: "album", title: "Альбом" },
  { id: "team", title: "Команда" },
  { id: "adventure", title: "Приключения" },
];

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [state, setState] = useState<StateView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    initTelegram();
  }, []);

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
    <div className="app">
      <main className="app-body">
        {tab === "home" && <HomeScreen state={state} reload={reload} />}
        {tab === "album" && <AlbumScreen />}
        {tab === "team" && <TeamScreen />}
        {tab === "adventure" && <AdventureScreen />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "tab active" : "tab"} onClick={() => setTab(t.id)}>
            {t.title}
          </button>
        ))}
      </nav>
    </div>
  );
}
