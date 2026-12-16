// Команда: выбор до трёх карточек в отряд (слоты серверные, 1.5) + прокачка
// карточки и синергии (задача 2.8). Логика — на сервере: /api/cards/*.
import { useEffect, useState } from "react";
import { api } from "../api";
import { haptic, toast } from "./HomeScreen";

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

interface ProgressEntry {
  cardId: string;
  instanceId: string;
  level: number;
  xp: number;
  xpNext: number | null;
  rank: number;
  copies: number;
  copiesForNextRank: number | null;
}

interface SynergyPreview {
  members: { instanceId: string; cardId: string; name: string; role: string }[];
  atk: number;
  hp: number;
  lines: string[];
}

const RARITY_RU: Record<string, string> = {
  common: "C",
  rare: "R",
  epic: "E",
  legendary: "L",
  mythic: "M",
};

const ROLE_RU: Record<string, string> = {
  guard: "страж",
  striker: "удар",
  support: "поддержка",
  controller: "контроль",
  sniper: "снайпер",
  summoner: "призыв",
};

export function TeamScreen() {
  const [cards, setCards] = useState<AlbumCard[] | null>(null);
  const [slots, setSlots] = useState<(string | null)[]>([null, null, null]);
  const [progress, setProgress] = useState<Map<string, ProgressEntry>>(new Map());
  const [syn, setSyn] = useState<SynergyPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = () => {
    api
      .get<{ cards: AlbumCard[] }>("/api/album")
      // Сервер отдаёт статус альбома (owned/registered), а не булев owned: берём карточки с копиями.
      .then((r) => setCards(r.cards.filter((c) => (c.instanceIds?.length ?? 0) > 0)))
      .catch((e) => setMsg(String((e as Error).message ?? e)));
    api
      .get<TeamView>("/api/battle/team")
      .then((r) => setSlots(r.slots))
      .catch((e) => setMsg(String((e as Error).message ?? e)));
    api
      .get<{ cards: ProgressEntry[] }>("/api/cards/progress")
      .then((r) => setProgress(new Map(r.cards.map((c) => [c.instanceId, c]))))
      .catch(() => {});
    api
      .get<SynergyPreview>("/api/synergies")
      .then(setSyn)
      .catch(() => setSyn(null));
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
      api
        .get<SynergyPreview>("/api/synergies")
        .then(setSyn)
        .catch(() => {});
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const merge = async (cardId: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.post<{ rank: number; consumed: string[] }>("/api/cards/merge", { cardId });
      haptic("success");
      toast(`Слияние: ранг ★${r.rank}`, "good");
      reload();
    } catch (e) {
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!cards)
    return (
      <section className="screen">
        <h2 className="screen-title">Команда</h2>
        <div className="note">Открывается…</div>
      </section>
    );

  return (
    <section className="screen">
      <h2 className="screen-title">Команда</h2>
      <div className="team-slots">
        {slots.map((s, i) => {
          const c = cardByInstance(s);
          const p = s ? progress.get(s) : undefined;
          return (
            <div key={i} className={c ? "slot filled" : "slot"}>
              {c ? (
                <>
                  <img src={c.art} alt={c.name} />
                  <span className="slot-name">{c.name}</span>
                  {p && <span className="slot-prog">ур. {p.level} · ★{p.rank}</span>}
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

      {syn && syn.members.length > 0 && (
        <div className="pity synergy-panel">
          <div className="row-between">
            <span className="eyebrow">Синергии</span>
            <span className="muted" style={{ fontSize: 11 }}>
              атака ×{(1 + syn.atk / 100).toFixed(2)} · здоровье ×{(1 + syn.hp / 100).toFixed(2)}
            </span>
          </div>
          {syn.lines.length === 0 ? (
            <span className="muted" style={{ fontSize: 12 }}>
              Пока нет: собери отряд из одной роли или серии.
            </span>
          ) : (
            syn.lines.map((line, i) => (
              <div className="row-between" key={i}>
                <span style={{ fontSize: 12 }}>{line}</span>
              </div>
            ))
          )}
          {syn.members.length > 0 && (
            <div className="row-between">
              <span className="muted" style={{ fontSize: 11 }}>
                {syn.members.map((m) => `${m.name} (${ROLE_RU[m.role] ?? m.role})`).join(" · ")}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="pick-grid">
        {cards.map((c) => {
          const picked = slots.some((s) => s && c.instanceIds.includes(s));
          // Прокачка по главной копии: серверная запись прогресса на копию.
          const p = progress.get(c.unmanifestedIds[0] ?? c.instanceIds[0]) ?? progress.get(c.instanceIds[0]);
          const canMerge = p?.copiesForNextRank != null && (p.copies ?? 0) >= (p.copiesForNextRank ?? 0);
          return (
            <div key={c.id} className={picked ? "pick-card picked pick-wrap" : "pick-card pick-wrap"}>
              <button className="pick-hit" onClick={() => toggle(c)}>
                <img src={c.art} alt={c.name} loading="lazy" />
                <span className="pick-name">{c.name}</span>
                <span className="pick-rarity">{RARITY_RU[c.rarity] ?? "?"}</span>
              </button>
              {p && (
                <div className="pick-prog">
                  <span className="pick-stars">{"★".repeat(p.rank)}</span>
                  <span className="pick-level">ур. {p.level}</span>
                  <span className="xp-bar">
                    <i style={{ width: p.xpNext ? `${Math.min(100, Math.round((p.xp / p.xpNext) * 100))}%` : "100%" }} />
                  </span>
                  <span className="pick-copies">
                    копий: {p.copies}
                    {p.copiesForNextRank ? ` → ★${p.rank + 1} за ${p.copiesForNextRank}` : " (макс)"}
                  </span>
                  {canMerge && (
                    <button className="quest-claim" disabled={busy} onClick={() => merge(c.id)}>
                      Слить в ★{p.rank + 1}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
