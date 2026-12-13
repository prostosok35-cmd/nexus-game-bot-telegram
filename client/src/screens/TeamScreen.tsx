// Команда: выбор до трёх карточек в отряд (слоты серверные, 1.5).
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
  instanceIds: string[];
  unmanifestedIds: string[];
}

interface TeamView {
  slots: (string | null)[];
}

const RARITY_RU: Record<string, string> = {
  common: "C",
  rare: "R",
  epic: "E",
  legendary: "L",
  mythic: "M",
};

export function TeamScreen() {
  const [cards, setCards] = useState<AlbumCard[] | null>(null);
  const [slots, setSlots] = useState<(string | null)[]>([null, null, null]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = () => {
    api
      .get<{ cards: AlbumCard[] }>("/api/album")
      .then((r) => setCards(r.cards.filter((c) => c.owned)))
      .catch((e) => setMsg(String((e as Error).message ?? e)));
    api
      .get<TeamView>("/api/battle/team")
      .then((r) => setSlots(r.slots))
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  };

  useEffect(reload, []);

  const cardByInstance = (instanceId: string | null): AlbumCard | null => {
    if (!instanceId || !cards) return null;
    return cards.find((c) => c.instanceIds.includes(instanceId)) ?? null;
  };

  const toggle = (card: AlbumCard) => {
    const copy = card.unmanifestedIds[0] ?? card.instanceIds[0];
    setSlots((prev) => {
      const at = prev.indexOf(copy);
      if (at >= 0) {
        const next = [...prev];
        next[at] = null;
        return next;
      }
      const free = prev.indexOf(null);
      if (free < 0) return prev; // слотов 3
      const next = [...prev];
      // Карточка той же героини уже в отряде — заменяем её копию.
      const same = prev.findIndex((s) => s && card.instanceIds.includes(s));
      if (same >= 0) {
        next[same] = copy;
        return next;
      }
      next[free] = copy;
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.post<TeamView>("/api/battle/team", { instanceIds: slots.filter((s): s is string => !!s) });
      setSlots(r.slots);
      setMsg("Отряд сохранён");
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  if (!cards) return <section className="screen"><h2 className="screen-title">Команда</h2><div className="note">Открывается…</div></section>;

  return (
    <section className="screen">
      <h2 className="screen-title">Команда</h2>
      <div className="team-slots">
        {slots.map((s, i) => {
          const c = cardByInstance(s);
          return (
            <div key={i} className={c ? "slot filled" : "slot"}>
              {c ? (
                <>
                  <img src={c.art} alt={c.name} />
                  <span className="slot-name">{c.name}</span>
                </>
              ) : (
                <span className="slot-empty">Слот {i + 1}</span>
              )}
            </div>
          );
        })}
      </div>
      <button className="card-btn" disabled={busy || slots.every((s) => !s)} onClick={save}>
        Сохранить отряд
      </button>
      {msg && <div className="note">{msg}</div>}
      <div className="pick-grid">
        {cards.map((c) => {
          const picked = slots.some((s) => s && c.instanceIds.includes(s));
          return (
            <button key={c.id} className={picked ? "pick-card picked" : "pick-card"} onClick={() => toggle(c)}>
              <img src={c.art} alt={c.name} loading="lazy" />
              <span className="pick-name">{c.name}</span>
              <span className="pick-rarity">{RARITY_RU[c.rarity] ?? "?"}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
