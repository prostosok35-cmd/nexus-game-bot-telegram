import { useEffect, useState } from "react";
import { api } from "../api";

interface AlbumCard {
  id: string;
  name: string;
  heroine: string;
  rarity: string;
  art: string;
  owned: boolean;
  copies: number;
  manifested: boolean;
}

// Заглушка v1: сетка альбома. Силуэты и статусы — итерация 2.
export function AlbumScreen() {
  const [cards, setCards] = useState<AlbumCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ cards: AlbumCard[] }>("/api/album")
      .then((r) => setCards(r.cards))
      .catch((e) => setError(String((e as Error).message ?? e)));
  }, []);

  if (error) return <div className="screen">Ошибка: {error}</div>;
  if (!cards) return <div className="screen">Альбом открывается…</div>;

  return (
    <section className="screen">
      <h2 className="screen-title">Альбом · {cards.filter((c) => c.owned).length}/{cards.length}</h2>
      <div className="album-grid">
        {cards.map((c) => (
          <div key={c.id} className={c.owned ? "album-cell owned" : "album-cell"}>
            {c.owned ? <img src={c.art} alt={c.name} loading="lazy" /> : <div className="silhouette" />}
            <span className="album-name">{c.owned ? c.name : "???"}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
