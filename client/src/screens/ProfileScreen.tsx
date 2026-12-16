// Итерация 6: вкладка «Профиль» — витрина и main, бонд-чаты, рейтинги, события недели и архив.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api } from "../api";
import { shareText } from "../tg";
import { sfx } from "../sound";
import { Icon, haptic, toast } from "./HomeScreen";

/* ── типы ответов сервера ─────────────────────────────────── */

interface ProfileCard {
  id: string;
  name: string;
  rarity: string;
  heroine: string;
  heroineName: string;
  art: string;
}

interface ProfileView {
  playerId: string;
  name: string;
  photo: string | null;
  main: ProfileCard | null;
  showcase: Array<ProfileCard | null>;
  stats: {
    albumOwned: number;
    albumTotal: number;
    wins: number;
    towerFloor: number;
    trialsDone: number;
    streakCurrent: number;
    streakBest: number;
    level: number;
    echo: number;
    createdAt: number;
  };
  ownedCards?: ProfileCard[];
}

interface BondChapterStatus {
  n: number;
  title: string;
  subtitle: string;
  needWins: number;
  sparks: number;
  echo: number;
  unlocked: boolean;
  read: boolean;
}

interface BondHeroineView {
  heroineId: string;
  name: string;
  title: string;
  kanji: string;
  accent: string;
  art: string;
  owned: boolean;
  wins: number;
  unread: number;
  chapters: BondChapterStatus[];
}

interface BondsView {
  heroines: BondHeroineView[];
  totalUnread: number;
  readCount: number;
  totalChapters: number;
}

interface OpenBondResult {
  heroineId: string;
  heroineName: string;
  chapter: number;
  title: string;
  firstRead: boolean;
  gained: { sparks: number; echo: number };
  sparks: number;
  echo: number;
  wins: number;
  messages: Array<{ from: "h" | "me" | "n"; text: string }>;
}

interface LeaderboardRow {
  rank: number;
  playerId: string;
  name: string;
  score: number;
  isMe: boolean;
  main: { id: string; name: string; art: string; heroineName: string } | null;
}

interface BoardSlice {
  top: LeaderboardRow[];
  me: { rank: number | null; score: number } | null;
  total: number;
}

type BoardId = "tower" | "sparks" | "trials";

interface LeaderboardsView {
  week: { key: string; label: string; start: number; end: number };
  cohort: { key: string; label: string; size: number };
  boards: Record<BoardId, { cohort: BoardSlice; all: BoardSlice }>;
}

interface EventGoalView {
  id: string;
  label: string;
  kind: string;
  goal: number;
  progress: number;
  sparks: number;
  echo: number;
  claimed: boolean;
  ready: boolean;
}

interface ActiveEventView {
  key: string;
  eventId: string;
  title: string;
  kanji: string;
  accent: string;
  line: string;
  story: string;
  weekKey: string;
  weekLabel: string;
  startsAt: number;
  endsAt: number;
  msLeft: number;
  goals: EventGoalView[];
  claimedCount: number;
  done: boolean;
}

interface ArchiveEventView {
  key: string;
  weekKey: string;
  weekLabel: string;
  startsAt: number;
  endsAt: number;
  eventId: string;
  title: string;
  kanji: string;
  accent: string;
  line: string;
  story: string;
  goals: Array<{ id: string; label: string; goal: number; progress: number; claimed: boolean }>;
  claimedCount: number;
  completed: boolean;
  top: Array<{ rank: number; name: string; score: number; main: { id: string; art: string } | null }>;
}

interface EventsView {
  current: ActiveEventView;
  archive: ArchiveEventView[];
}

/* ── вспомогательные элементы ─────────────────────────────── */

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="overlay sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={onClose} aria-label="Закрыть">
          <Icon name="close" />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Avatar({ photo, name, size = 46 }: { photo?: string | null; name: string; size?: number }) {
  const style = { width: size, height: size } as CSSProperties;
  if (photo) return <img className="pv-avatar" style={style} src={photo} alt="" />;
  return (
    <span className="pv-avatar pv-avatar-letter" style={style}>
      {name.trim().slice(0, 1).toUpperCase() || "?"}
    </span>
  );
}

function fmtDate(ms: number): string {
  const d = new Date(ms);
  const months = [
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря",
  ];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function timeLeft(ms: number): string {
  const totalH = Math.floor(ms / 3_600_000);
  const d = Math.floor(totalH / 24);
  const h = totalH % 24;
  if (d > 0) return `${d} дн. ${h} ч.`;
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h} ч. ${m} мин.`;
}

/* ── вкладка «Профиль» ────────────────────────────────────── */

function ShowcaseSheet({
  profile,
  onClose,
  onSaved,
}: {
  profile: ProfileView;
  onClose: () => void;
  onSaved: (p: ProfileView) => void;
}) {
  const [mainId, setMainId] = useState<string | null>(profile.main?.id ?? null);
  const [showIds, setShowIds] = useState<string[]>(
    profile.showcase.filter((c): c is ProfileCard => !!c).map((c) => c.id),
  );
  const [saving, setSaving] = useState(false);
  const owned = profile.ownedCards ?? [];

  const toggleShow = (id: string) => {
    sfx("tap");
    haptic("light");
    setShowIds((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (cur.length >= 3) {
        toast("В витрине не больше трёх карточек", "error");
        return cur;
      }
      return [...cur, id];
    });
  };

  const toggleMain = (id: string) => {
    sfx("tap");
    haptic("light");
    setMainId((cur) => (cur === id ? null : id));
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const p = await api.post<ProfileView>("/api/profile", { mainCardId: mainId, showcase: showIds });
      sfx("pick");
      haptic("success");
      toast("Профиль обновлён", "good");
      onSaved(p);
    } catch (e) {
      sfx("error");
      haptic("error");
      toast(String((e as Error).message ?? e), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title="Витрина профиля" onClose={onClose}>
      <h2>Витрина и main</h2>
      <p className="pv-sheet-hint">
        Нажми на карточку — поставишь её в витрину (до 3). Звезда выбирает «мой main» — большую карточку в профиле.
      </p>
      {owned.length === 0 ? (
        <p className="note">В альбоме пока нет карточек. Прояви первую — она появится здесь.</p>
      ) : (
        <div className="pick-grid">
          {owned.map((c) => {
            const inShow = showIds.includes(c.id);
            const isMain = mainId === c.id;
            return (
              <div
                key={c.id}
                className={`pick-card ${inShow ? "is-picked" : ""} ${isMain ? "is-main" : ""}`}
                onClick={() => toggleShow(c.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") toggleShow(c.id);
                }}
              >
                <img src={c.art} alt={c.name} loading="lazy" />
                <span className="pick-name">{c.name}</span>
                <button
                  className={`pick-star ${isMain ? "is-on" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMain(c.id);
                  }}
                  aria-label={isMain ? "Снять main" : "Сделать main"}
                  title="Мой main"
                >
                  ★
                </button>
                {inShow && <span className="pick-check">✓</span>}
              </div>
            );
          })}
        </div>
      )}
      <div className="pv-sheet-foot">
        <span className="pv-sheet-count">
          Витрина: {showIds.length}/3 · main: {mainId ? owned.find((c) => c.id === mainId)?.name ?? "—" : "не выбран"}
        </span>
        <div className="btn-row">
          <button className="btn btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Сохраняю…" : "Сохранить"}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function ProfileTab({
  profile,
  onRefresh,
  onEdit,
  reload,
}: {
  profile: ProfileView;
  onRefresh: () => void;
  onEdit: () => void;
  reload: () => void;
}) {
  const s = profile.stats;
  const share = async () => {
    const main = profile.main;
    const text = main
      ? `Мой main в NoYume — ${main.name} (${main.heroineName}). Альбом: ${s.albumOwned}/${s.albumTotal}, башня: этаж ${s.towerFloor}.`
      : `Мой ночной альбом NoYume: карточек ${s.albumOwned}/${s.albumTotal}, башня: этаж ${s.towerFloor}.`;
    try {
      const how = await shareText(text, location.origin);
      if (how === "copied") toast("Текст профиля скопирован", "good");
      else if (how === "shared") toast("Поделились", "good");
      sfx("tap");
    } catch {
      toast("Не удалось поделиться", "error");
    }
  };

  return (
    <div className="pv-tab">
      <div className="pv-hero">
        <Avatar photo={profile.photo} name={profile.name} size={58} />
        <div className="pv-hero-info">
          <b>{profile.name}</b>
          <span>
            Уровень {s.level} · в альбоме с {fmtDate(s.createdAt)}
          </span>
        </div>
        {s.streakCurrent > 0 && <span className="pv-streak">серия {s.streakCurrent} дн.</span>}
      </div>

      {profile.main ? (
        <div className="pv-main">
          <div className="pv-main-art" style={{ borderColor: "var(--gold)" }}>
            <img src={profile.main.art} alt={profile.main.name} />
            <div className="pv-main-veil" />
            <span className="pv-main-tag">Мой main</span>
            <div className="pv-main-bottom">
              <b>{profile.main.name}</b>
              {profile.main.heroineName !== profile.main.name && <span>{profile.main.heroineName}</span>}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm pv-main-edit" onClick={onEdit}>
            Сменить main и витрину
          </button>
        </div>
      ) : (
        <button className="pv-main-empty" onClick={onEdit}>
          <span className="pv-main-empty-star">★</span>
          <b>Выбери свой main</b>
          <span>Любимая карточка станет лицом профиля</span>
        </button>
      )}

      <div className="pv-section-row">
        <span className="pv-section-title">Витрина</span>
        <button className="pv-link" onClick={onEdit}>
          Изменить
        </button>
      </div>
      <div className="pv-showcase">
        {profile.showcase.map((c, i) => (
          <button
            key={i}
            className={`pv-slot ${c ? "has-card" : ""}`}
            onClick={onEdit}
            aria-label={c ? c.name : "Пустой слот витрины"}
          >
            {c ? (
              <>
                <img src={c.art} alt={c.name} loading="lazy" />
                <span>{c.name}</span>
              </>
            ) : (
              <span className="pv-slot-plus">+</span>
            )}
          </button>
        ))}
      </div>

      <div className="pv-stats">
        <div>
          <b>
            {s.albumOwned}/{s.albumTotal}
          </b>
          <span>карточек в альбоме</span>
        </div>
        <div>
          <b>{s.wins}</b>
          <span>побед в боях</span>
        </div>
        <div>
          <b>{s.towerFloor}</b>
          <span>этаж башни</span>
        </div>
        <div>
          <b>{s.trialsDone}</b>
          <span>шагов испытаний</span>
        </div>
        <div>
          <b>{s.streakBest}</b>
          <span>лучшая серия, дн.</span>
        </div>
        <div>
          <b>{s.echo}</b>
          <span>эха судьбы</span>
        </div>
      </div>

      <div className="btn-row pv-actions">
        <button className="btn btn-primary" onClick={onEdit}>
          Изменить витрину
        </button>
        <button className="btn btn-ghost" onClick={share}>
          <Icon name="share" cls="btn-ico" /> Поделиться
        </button>
      </div>
      <p className="note pv-note">
        Побеждай с героиней в отряде — она будет писать тебе в «Связях». Искры за неделю и место в рейтинге считаются
        по понедельникам.
      </p>
      <button className="pv-refresh" onClick={() => { onRefresh(); reload(); }}>
        Обновить данные
      </button>
    </div>
  );
}

/* ── вкладка «Связи» ──────────────────────────────────────── */

function BondChat({
  data,
  art,
  title,
  onClose,
}: {
  data: OpenBondResult;
  art: string;
  title: string;
  onClose: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  return (
    <Sheet title={`Чат с ${data.heroineName}`} onClose={onClose}>
      <div className="bond-chat-head">
        <img src={art} alt={data.heroineName} />
        <div>
          <b>{data.heroineName}</b>
          <span>{data.title}</span>
        </div>
      </div>
      <div className="bond-chat-scroll" ref={scrollRef}>
        <div className="bond-chat-intro">{title}</div>
        {data.messages.map((m, i) =>
          m.from === "n" ? (
            <div key={i} className="bond-msg-note">
              {m.text}
            </div>
          ) : (
            <div key={i} className={`bond-msg ${m.from === "me" ? "is-me" : "is-her"}`}>
              {m.from === "h" && <img className="bond-msg-ava" src={art} alt="" />}
              <div className="bond-bubble">{m.text}</div>
            </div>
          ),
        )}
      </div>
      {data.firstRead && (
        <div className="bond-reward">
          <span>Награда за первую встречу</span>
          <b>
            +{data.gained.sparks} искр
            {data.gained.echo > 0 ? ` · +${data.gained.echo} эхо` : ""}
          </b>
        </div>
      )}
      {!data.firstRead && <p className="note bond-reread">Ты перечитываешь эту главу. Награда уже получена.</p>}
      <button className="btn btn-primary bond-close" onClick={onClose}>
        Закрыть
      </button>
    </Sheet>
  );
}

function BondsTab({
  bonds,
  onOpen,
  opening,
}: {
  bonds: BondsView;
  onOpen: (heroineId: string, chapter: number) => void;
  opening: string | null;
}) {
  const pct = bonds.totalChapters ? Math.round((bonds.readCount / bonds.totalChapters) * 100) : 0;
  return (
    <div className="pv-tab">
      <div className="pv-bond-sum">
        <div>
          <b>Связи с героинями</b>
          <span>
            Прочитано {bonds.readCount} из {bonds.totalChapters} глав
            {bonds.totalUnread > 0 ? ` · новых: ${bonds.totalUnread}` : ""}
          </span>
        </div>
        <div className="pv-bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="note">
          Побеждай в боях с карточкой героини в отряде. 1 победа открывает первую главу, 5 — вторую, 12 — третью.
          Первая глава даёт 40 искр, вторая — 60 искр и эхо, третья — 100 искр и 2 эха.
        </p>
      </div>
      {bonds.heroines.length === 0 ? (
        <p className="note pv-empty">Пока ни одна героиня не написала. Прояви карточку в альбоме и выиграй с ней бой.</p>
      ) : (
        <div className="pv-bond-list">
          {bonds.heroines.map((h) => (
            <div key={h.heroineId} className="pv-bond-hero" style={{ "--acc": h.accent } as CSSProperties}>
              <div className="pv-bond-top">
                <img src={h.art} alt={h.name} loading="lazy" />
                <div className="pv-bond-who">
                  <b>
                    {h.name} <i>{h.kanji}</i>
                  </b>
                  <span>{h.title}</span>
                  <small>
                    Побед: {h.wins}
                    {h.unread > 0 ? ` · новых глав: ${h.unread}` : ""}
                  </small>
                </div>
              </div>
              <div className="pv-bond-chapters">
                {h.chapters.map((ch) => {
                  const busy = opening === `${h.heroineId}:${ch.n}`;
                  return (
                    <button
                      key={ch.n}
                      className={`pv-bond-ch ${ch.unlocked ? "" : "is-locked"} ${ch.read ? "is-read" : ""} ${
                        ch.unlocked && !ch.read ? "is-unread" : ""
                      }`}
                      onClick={() => onOpen(h.heroineId, ch.n)}
                      disabled={busy}
                    >
                      <span className="pv-bond-ch-n">{ch.read ? "✓" : ch.n}</span>
                      <span className="pv-bond-ch-body">
                        <b>{ch.unlocked ? ch.title : `Глава ${ch.n}`}</b>
                        <i>
                          {ch.unlocked
                            ? ch.read
                              ? "Прочитано"
                              : ch.subtitle
                            : `Закрыто · нужно побед: ${ch.needWins}`}
                        </i>
                      </span>
                      <span className="pv-bond-ch-reward">
                        {ch.read ? "" : ch.unlocked ? `+${ch.sparks} искр${ch.echo ? ` +${ch.echo} эхо` : ""}` : `${ch.needWins} побед`}
                      </span>
                      {ch.unlocked && !ch.read && <span className="pv-bond-dot" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── вкладка «Рейтинг» ────────────────────────────────────── */

const BOARD_LABELS: Record<BoardId, string> = {
  tower: "Башня",
  sparks: "Искры",
  trials: "Испытания",
};

function scoreText(board: BoardId, score: number): string {
  if (board === "tower") return `этаж ${score}`;
  if (board === "sparks") return `${score} искр`;
  return `${score} шагов`;
}

function RatingTab({ view }: { view: LeaderboardsView }) {
  const [board, setBoard] = useState<BoardId>("tower");
  const [scope, setScope] = useState<"cohort" | "all">("all");
  const slice = view.boards[board][scope];
  const inTop = slice.me?.rank != null && slice.top.some((r) => r.isMe);
  const msLeft = view.week.end - Date.now();
  return (
    <div className="pv-tab">
      <div className="sub-tabs pv-seg">
        {(Object.keys(BOARD_LABELS) as BoardId[]).map((b) => (
          <button key={b} className={`sub-tab ${board === b ? "active" : ""}`} onClick={() => { sfx("tap"); setBoard(b); }}>
            {BOARD_LABELS[b]}
          </button>
        ))}
      </div>
      <div className="sub-tabs pv-seg pv-seg-scope">
        <button className={`sub-tab ${scope === "cohort" ? "active" : ""}`} onClick={() => { sfx("tap"); setScope("cohort"); }}>
          Моя неделя
        </button>
        <button className={`sub-tab ${scope === "all" ? "active" : ""}`} onClick={() => { sfx("tap"); setScope("all"); }}>
          Все игроки
        </button>
      </div>
      <div className="pv-lb-info">
        <span>
          Неделя {view.week.label} · осталось {timeLeft(Math.max(0, msLeft))}
        </span>
        <span>
          {scope === "cohort"
            ? `Когорта ${view.cohort.label}: ${view.cohort.size} игроков`
            : `Участников: ${slice.total}`}
        </span>
      </div>
      {slice.top.length === 0 ? (
        <p className="note pv-empty">
          {scope === "cohort"
            ? "В твоей когорте пока пусто. Стань первым на этой доске!"
            : "Пока никто не набрал очков на этой доске."}
        </p>
      ) : (
        <div className="pv-lb-list">
          {slice.top.map((r) => (
            <div key={r.playerId} className={`pv-lb-row ${r.isMe ? "is-me" : ""} ${r.rank <= 3 ? `top-${r.rank}` : ""}`}>
              <span className="pv-lb-rank">{r.rank <= 3 ? ["✦", "✦", "✦"][r.rank - 1] : r.rank}</span>
              {r.main ? (
                <img className="pv-lb-art" src={r.main.art} alt="" loading="lazy" />
              ) : (
                <span className="pv-lb-art pv-lb-initial">{r.name.slice(0, 1).toUpperCase()}</span>
              )}
              <div className="pv-lb-who">
                <b>
                  {r.name}
                  {r.isMe && <em>ты</em>}
                </b>
                {r.main && <span>{r.main.heroineName}</span>}
              </div>
              <span className="pv-lb-score">{scoreText(board, r.score)}</span>
            </div>
          ))}
        </div>
      )}
      {!inTop && (
        <div className="pv-lb-me">
          {slice.me && slice.me.rank ? (
            <>
              <b>Твоё место: #{slice.me.rank}</b>
              <span>{scoreText(board, slice.me.score)}</span>
            </>
          ) : (
            <span>
              {board === "tower"
                ? "Пройди первый этаж башни — и попадёшь на доску."
                : board === "sparks"
                  ? "Заработай искры на этой неделе — и попадёшь на доску."
                  : "Забери первый шаг испытания — и попадёшь на доску."}
            </span>
          )}
        </div>
      )}
      <p className="note pv-note">
        {board === "tower"
          ? "Башня: чем выше этаж, тем выше место. При равенстве — кто раньше в игре."
          : board === "sparks"
            ? "Искры за неделю: только положительные начисления с понедельника по UTC. Стартовые искры не считаются."
            : "Испытания: число забранных шагов по всем героиням."}
        {" "}«Моя неделя» показывает игроков, впервые зашедших на той же неделе, что и ты.
      </p>
    </div>
  );
}

/* ── вкладка «События» ────────────────────────────────────── */

function EventsTab({
  view,
  claimedBusy,
  onClaim,
}: {
  view: EventsView;
  claimedBusy: string | null;
  onClaim: (goalId: string) => void;
}) {
  const c = view.current;
  return (
    <div className="pv-tab">
      <div className="pv-event-hero" style={{ "--ev-acc": c.accent } as CSSProperties}>
        <span className="pv-event-kanji" aria-hidden="true">
          {c.kanji}
        </span>
        <span className="pv-event-eyebrow">Событие недели · {c.weekLabel}</span>
        <h2>{c.title}</h2>
        <p className="pv-event-line">{c.line}</p>
        <p className="pv-event-story">{c.story}</p>
        <div className="pv-event-timer">До конца события: {timeLeft(c.msLeft)}</div>
      </div>

      <div className="pv-section-row">
        <span className="pv-section-title">
          Задания · выполнено {c.claimedCount} из {c.goals.length}
        </span>
        {c.done && <span className="pv-done-tag">Событие пройдено</span>}
      </div>
      <div className="pv-event-goals">
        {c.goals.map((g) => {
          const pct = g.goal > 0 ? Math.min(100, Math.round((g.progress / g.goal) * 100)) : 0;
          const busy = claimedBusy === g.id;
          return (
            <div key={g.id} className={`pv-goal ${g.claimed ? "is-claimed" : ""} ${g.ready ? "is-ready" : ""}`}>
              <div className="pv-goal-top">
                <b>{g.label}</b>
                <span>
                  {g.progress}/{g.goal}
                </span>
              </div>
              <div className="pv-bar">
                <i style={{ width: `${pct}%` }} />
              </div>
              <div className="pv-goal-foot">
                <span className="pv-goal-reward">
                  +{g.sparks} искр{g.echo > 0 ? ` · +${g.echo} эхо` : ""}
                </span>
                {g.claimed ? (
                  <span className="pv-goal-claimed">Получено ✓</span>
                ) : (
                  <button
                    className={`btn btn-sm ${g.ready ? "btn-primary" : "btn-ghost"}`}
                    disabled={!g.ready || busy}
                    onClick={() => onClaim(g.id)}
                  >
                    {busy ? "…" : g.ready ? "Забрать" : "Идёт"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="pv-section-row">
        <span className="pv-section-title">Архив недель</span>
      </div>
      <p className="note pv-arch-note">
        Восемь прошлых событий. Награды за них уже не начисляются — здесь остаётся летопись, твой след и топ недели по
        искрам.
      </p>
      <div className="pv-arch-list">
        {view.archive.map((a) => (
          <details key={a.key} className="pv-arch-item" style={{ "--ev-acc": a.accent } as CSSProperties}>
            <summary>
              <span className="pv-arch-kanji">{a.kanji}</span>
              <span className="pv-arch-title">
                <b>{a.title}</b>
                <i>
                  {a.weekLabel} · заданий {a.claimedCount}/{a.goals.length}
                </i>
              </span>
              {a.completed && <span className="pv-arch-done">Пройдено</span>}
            </summary>
            <div className="pv-arch-body">
              <p className="pv-event-line">{a.line}</p>
              <p>{a.story}</p>
              <div className="pv-arch-goals">
                {a.goals.map((g) => (
                  <div key={g.id}>
                    <span>
                      {g.label}
                      {g.claimed ? " ✓" : ""}
                    </span>
                    <b>
                      {g.progress}/{g.goal}
                    </b>
                  </div>
                ))}
              </div>
              {a.top.length > 0 ? (
                <div className="pv-arch-top">
                  <b>Топ недели по искрам</b>
                  {a.top.map((t) => (
                    <div key={t.rank}>
                      <span>
                        #{t.rank} · {t.name}
                      </span>
                      <span>{t.score} искр</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="note">Топ недели ещё не сохранён.</p>
              )}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

/* ── главный экран вкладки ────────────────────────────────── */

type Sub = "profile" | "bonds" | "rating" | "events";

const SUBS: Array<{ id: Sub; label: string }> = [
  { id: "profile", label: "Профиль" },
  { id: "bonds", label: "Связи" },
  { id: "rating", label: "Рейтинг" },
  { id: "events", label: "События" },
];

export function ProfileScreen({ reload }: { reload: () => void }) {
  const [sub, setSub] = useState<Sub>("profile");
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [bonds, setBonds] = useState<BondsView | null>(null);
  const [boards, setBoards] = useState<LeaderboardsView | null>(null);
  const [events, setEvents] = useState<EventsView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [chat, setChat] = useState<{ data: OpenBondResult; art: string; title: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [claimedBusy, setClaimedBusy] = useState<string | null>(null);

  const loadProfile = async () => {
    try {
      setProfile(await api.get<ProfileView>("/api/profile"));
      setErr(null);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
  };
  const loadBonds = async () => {
    try {
      setBonds(await api.get<BondsView>("/api/bonds"));
      setErr(null);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
  };
  const loadBoards = async () => {
    try {
      setBoards(await api.get<LeaderboardsView>("/api/leaderboards"));
      setErr(null);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
  };
  const loadEvents = async () => {
    try {
      setEvents(await api.get<EventsView>("/api/events"));
      setErr(null);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
  };

  // Бонды подгружаем сразу — для счётчика новых глав на подвкладке.
  useEffect(() => {
    void loadBonds();
  }, []);

  useEffect(() => {
    if (sub === "profile" && !profile) void loadProfile();
    if (sub === "bonds" && !bonds) void loadBonds();
    if (sub === "rating" && !boards) void loadBoards();
    if (sub === "events" && !events) void loadEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub]);

  const openBond = async (heroineId: string, chapter: number) => {
    const h = bonds?.heroines.find((x) => x.heroineId === heroineId);
    const ch = h?.chapters.find((x) => x.n === chapter);
    if (!h || !ch) return;
    if (!ch.unlocked) {
      sfx("error");
      haptic("error");
      toast(`Глава откроется после ${ch.needWins} побед с ${h.name}. Сейчас побед: ${h.wins}.`, "error");
      return;
    }
    if (opening) return;
    setOpening(`${heroineId}:${chapter}`);
    try {
      const data = await api.post<OpenBondResult>("/api/bonds/open", { heroineId, chapter });
      sfx("tap");
      haptic("success");
      setChat({ data, art: h.art, title: `${h.name} · ${h.title}` });
      await loadBonds();
      if (data.firstRead) reload();
    } catch (e) {
      sfx("error");
      haptic("error");
      toast(String((e as Error).message ?? e), "error");
      await loadBonds();
    } finally {
      setOpening(null);
    }
  };

  const claim = async (goalId: string) => {
    if (claimedBusy) return;
    setClaimedBusy(goalId);
    try {
      const res = await api.post<{ gained: { sparks: number; echo: number } }>("/api/events/claim", { goalId });
      sfx("coin");
      haptic("success");
      toast(
        `Награда получена: +${res.gained.sparks} искр${res.gained.echo ? ` и +${res.gained.echo} эхо` : ""}`,
        "good",
      );
      await loadEvents();
      reload();
    } catch (e) {
      sfx("error");
      haptic("error");
      toast(String((e as Error).message ?? e), "error");
      await loadEvents();
    } finally {
      setClaimedBusy(null);
    }
  };

  return (
    <section className="screen pv-screen">
      <div className="sub-tabs pv-subs">
        {SUBS.map((s) => (
          <button
            key={s.id}
            className={`sub-tab ${sub === s.id ? "active" : ""}`}
            onClick={() => {
              sfx("tap");
              setSub(s.id);
            }}
          >
            {s.label}
            {s.id === "bonds" && bonds && bonds.totalUnread > 0 && <span className="pv-sub-dot">{bonds.totalUnread}</span>}
          </button>
        ))}
      </div>

      {err && (
        <div className="pv-error">
          <span>{err}</span>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setErr(null);
              if (sub === "profile") void loadProfile();
              if (sub === "bonds") void loadBonds();
              if (sub === "rating") void loadBoards();
              if (sub === "events") void loadEvents();
            }}
          >
            Повторить
          </button>
        </div>
      )}

      {sub === "profile" &&
        (profile ? (
          <ProfileTab
            profile={profile}
            onRefresh={() => void loadProfile()}
            onEdit={() => {
              sfx("tap");
              setEditOpen(true);
            }}
            reload={reload}
          />
        ) : (
          !err && <div className="pv-loading">Загружаю профиль…</div>
        ))}

      {sub === "bonds" &&
        (bonds ? (
          <BondsTab bonds={bonds} onOpen={openBond} opening={opening} />
        ) : (
          !err && <div className="pv-loading">Загружаю связи…</div>
        ))}

      {sub === "rating" &&
        (boards ? <RatingTab view={boards} /> : !err && <div className="pv-loading">Считаю рейтинг…</div>)}

      {sub === "events" &&
        (events ? (
          <EventsTab view={events} claimedBusy={claimedBusy} onClaim={claim} />
        ) : (
          !err && <div className="pv-loading">Открываю летопись…</div>
        ))}

      {editOpen && profile && (
        <ShowcaseSheet
          profile={profile}
          onClose={() => setEditOpen(false)}
          onSaved={(p) => {
            setProfile(p);
            setEditOpen(false);
            reload();
          }}
        />
      )}
      {chat && <BondChat data={chat.data} art={chat.art} title={chat.title} onClose={() => setChat(null)} />}
    </section>
  );
}
