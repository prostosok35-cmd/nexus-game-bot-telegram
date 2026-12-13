import { useEffect, useState } from "react";
import { api } from "../api";

interface AlbumCard {
  id: string;
  name: string;
  rarity: string;
  art: string;
  status: "unknown" | "known" | "owned" | "registered";
  sources: string[];
  copies: number;
  manifested: boolean;
  series: string | null;
  rank: number;
  level: number | null;
}

interface AlbumView {
  total: number;
  owned: number;
  series: { id: string; title: string; accent: string }[];
  cards: AlbumCard[];
}

const STATUS_LABEL: Record<AlbumCard["status"], string> = {
  unknown: "неизвестна",
  known: "известна",
  owned: "получена",
  registered: "зарегистрирована",
};

const RARITY_RU: Record<string, string> = {
  common: "C",
  rare: "R",
  epic: "E",
  legendary: "L",
  mythic: "M",
};

export function AlbumScreen() {
  const [view, setView] = useState<AlbumView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seriesFilter, setSeriesFilter] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<AlbumView>("/api/album")
      .then(setView)
      .catch((e) => setError(String((e as Error).message ?? e)));
  }, []);

  if (error) return <div className="screen">Ошибка: {error}</div>;
  if (!view) return <div className="screen">Альбом открывается…</div>;

  const cards = seriesFilter ? view.cards.filter((c) => c.series === seriesFilter) : view.cards;

  return (
    <section className="screen">
      <h2 className="screen-title">
        Альбом · {view.owned}/{view.total}
      </h2>
      <div className="album-filters" role="group" aria-label="Фильтр по сериям">
        <button
          className={`chip ${seriesFilter === null ? "is-active" : ""}`}
          onClick={() => setSeriesFilter(null)}
        >
          Все
        </button>
        {view.series.map((s) => (
          <button
            key={s.id}
            className={`chip ${seriesFilter === s.id ? "is-active" : ""}`}
            style={seriesFilter === s.id ? { borderColor: s.accent, color: s.accent } : undefined}
            onClick={() => setSeriesFilter(seriesFilter === s.id ? null : s.id)}
          >
            {s.title}
          </button>
        ))}
      </div>
      <div className="album-grid">
        {cards.map((c) => (
          <div
            key={c.id}
            className={`album-cell st-${c.status}`}
            title={c.sources.length > 0 ? `Источник: ${c.sources.join(", ")}` : undefined}
          >
            {c.status === "unknown" || c.status === "known" ? (
              <div className="silhouette" aria-hidden="true" />
            ) : (
              <img src={c.art} alt={c.name} loading="lazy" className={c.status === "registered" ? "is-registered" : ""} />
            )}
            <span className="album-name">{c.status === "unknown" ? "???" : c.name}</span>
            <span className="album-meta">
              {c.status === "known" && c.sources.length > 0 ? c.sources[0] : null}
              {c.status === "unknown" ? STATUS_LABEL.unknown : null}
              {c.status === "owned" || c.status === "registered" ? (
                <>
                  {"★".repeat(c.rank)}
                  {c.level ? ` · ур. ${c.level}` : ""}
                  {c.copies > 1 ? ` · ×${c.copies}` : ""}
                </>
              ) : null}
            </span>
            {c.status === "registered" ? <span className="album-flag">в зале</span> : null}
            {c.status === "known" ? <span className="album-flag known">известна</span> : null}
          </div>
        ))}
      </div>
    </section>
  );
}
