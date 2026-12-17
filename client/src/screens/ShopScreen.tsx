import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { tg } from "../tg";
import { Icon, haptic, toast } from "../ui";
import { sfx } from "../sound";

interface ShopCard {
  id: string;
  name: string;
  rarity: string;
  heroine: string;
  art: string;
  tags: string[];
  lines: string[] | null;
}

interface ShopView {
  day: string;
  sparks: number;
  echo: number;
  dailyLimit: number;
  cards: Array<{ cardId: string; price: number; card: ShopCard; bought: boolean }>;
  bundles: Array<{
    id: string;
    title: string;
    subtitle: string;
    line: string;
    price: number;
    sumPrice: number;
    cards: ShopCard[];
    bought: boolean;
  }>;
  archive: Array<{ id: string; price: number; line: string; card: ShopCard; bought: boolean }>;
}

interface StarsProduct {
  id: string;
  title: string;
  description: string;
  price: number;
  kind: "pass" | "portrait" | "cosmetic";
  rarity?: string;
  note: string;
  owned: boolean;
  cards?: Array<ShopCard & { bought: boolean }>;
}

interface StarsPayment {
  chargeId: string;
  productId: string;
  cardId: string | null;
  title: string;
  stars: number;
  status: string;
  at: number;
  refundedAt: number | null;
}

interface StarsOfferView {
  daily: {
    cardId: string;
    card: ShopCard;
    price: number;
    basePrice: number;
    discount: number;
    endsAt: number;
    bought: boolean;
  };
  packs: Array<{
    id: string;
    title: string;
    subtitle: string;
    line: string;
    badge: string;
    price: number;
    comparePrice: number;
    cards: ShopCard[];
    bought: boolean;
  }>;
}

interface StarsView {
  pass: {
    active: boolean;
    until: number;
    daysLeft: number;
    claimedToday: boolean;
    dailySparks: number;
    dailyEcho: number;
    price?: number;
  };
  products: StarsProduct[];
  offers?: StarsOfferView;
  payments: StarsPayment[];
}

interface LedgerEntry {
  id: number;
  delta: number;
  source: string;
  sourceTitle: string;
  ref: string;
  balanceAfter: number;
  at: number;
}

interface HistoryView {
  ledger: LedgerEntry[];
  payments: StarsPayment[];
}

const RARITY_TITLES: Record<string, string> = {
  common: "Обычная",
  rare: "Редкая",
  epic: "Эпическая",
  legendary: "Легендарная",
  mythic: "Мифическая",
};

type SubTab = "stars" | "sparks" | "archive" | "history";

function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function lookClass(cardId: string) {
  const n = Number(String(cardId).split("-").pop());
  return Number.isFinite(n) ? `look-${((n - 1) % 4) + 1}` : "look-1";
}

function when(ts: number): string {
  try {
    return new Date(ts).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function StarsBadge({ price }: { price: number }) {
  return (
    <span className="stars-price">
      <Icon name="star" /> {price}
    </span>
  );
}

function ShopCardFace({ card, cls = "" }: { card: ShopCard; cls?: string }) {
  return (
    <div className={`shop-card r-${card.rarity} ${cls}`}>
      <div className={`shop-card-art ${lookClass(card.id)}`}>
        <img src={card.art} alt={card.name} loading="lazy" />
      </div>
      <span className="shop-card-name">{card.name}</span>
      <span className="shop-card-rarity">{RARITY_TITLES[card.rarity] ?? card.rarity}</span>
    </div>
  );
}

export function ShopScreen({ reload }: { reload: () => void }) {
  const [subTab, setSubTab] = useState<SubTab>("stars");
  const [shop, setShop] = useState<ShopView | null>(null);
  const [stars, setStars] = useState<StarsView | null>(null);
  const [history, setHistory] = useState<HistoryView | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ title: string; cards: ShopCard[] } | null>(null);
  const [openBundle, setOpenBundle] = useState<string | null>(null);
  const [openRarity, setOpenRarity] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const loadShop = useCallback(() => {
    api
      .get<ShopView>("/api/shop")
      .then(setShop)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  }, []);
  const loadStars = useCallback(() => {
    api
      .get<StarsView>("/api/shop/stars")
      .then(setStars)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  }, []);
  const loadHistory = useCallback(() => {
    api
      .get<HistoryView>("/api/shop/history")
      .then(setHistory)
      .catch((e) => setMsg(String((e as Error).message ?? e)));
  }, []);
  const loadAll = useCallback(() => {
    loadShop();
    loadStars();
    loadHistory();
  }, [loadShop, loadStars, loadHistory]);

  // Витрина — сразу; акции и история — следом и только когда нужны.
  useEffect(() => {
    loadShop();
    const t = window.setTimeout(loadStars, 250);
    return () => window.clearTimeout(t);
  }, [loadShop, loadStars]);

  useEffect(() => {
    if (subTab === "stars" && !stars) loadStars();
    if (subTab === "history" && !history) loadHistory();
  }, [subTab, stars, history, loadStars, loadHistory]);

  useEffect(() => {
    if (subTab !== "stars") return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [subTab]);

  const afterPurchase = (title: string, cards: ShopCard[]) => {
    haptic("success");
    sfx("buy");
    if (cards.length > 0) setReveal({ title, cards });
    else toast(title, "good");
    loadAll();
    reload();
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      haptic("error");
      sfx("error");
      const text = String((e as Error).message ?? e);
      setMsg(text);
      toast(text, "error");
    } finally {
      setBusy(false);
    }
  };

  const buySpark = (kind: "card" | "bundle", itemId: string, title: string) =>
    run(async () => {
      const res = await api.post<{ cards: ShopCard[] }>("/api/shop/buy", { kind, itemId });
      setOpenBundle(null);
      afterPurchase(title, res.cards);
    });

  const buyArchive = (itemId: string, title: string) =>
    run(async () => {
      const res = await api.post<{ card: ShopCard }>("/api/shop/archive/buy", { itemId });
      afterPurchase(title, [res.card]);
    });

  const claimPass = () =>
    run(async () => {
      const res = await api.post<{ gained: number; echoGained: number }>("/api/shop/stars/claim");
      afterPurchase(`Пропуск: +${res.gained} искр и +${res.echoGained} эхо`, []);
    });

  const buyStars = (productId: string, cardId?: string) =>
    run(async () => {
      const inv = await api.post<{ dev: boolean; invoiceId?: string; url?: string; title: string }>(
        "/api/shop/stars/invoice",
        { productId, cardId },
      );
      if (inv.dev && inv.invoiceId) {
        // Локальный режим: оплата без Telegram, тот же путь зачисления на сервере.
        await api.post("/api/shop/stars/dev-pay", { invoiceId: inv.invoiceId });
        haptic("success");
        sfx("buy");
        toast(`Оплата (тест): ${inv.title}`, "good");
        setOpenRarity(null);
        setTimeout(() => {
          loadAll();
          reload();
        }, 100);
        reload();
        return;
      }
      const app = tg() as unknown as { openInvoice?: (url: string, cb?: (status: string) => void) => void } | null;
      if (app?.openInvoice && inv.url) {
        app.openInvoice(inv.url, (status: string) => {
          if (status === "paid") {
            haptic("success");
            sfx("buy");
            toast("Оплачено — спасибо! Товар уже твой", "good");
            // Вебхук Telegram может прийти на пару секунд позже — обновляем ещё раз.
            setTimeout(loadAll, 1200);
            setTimeout(() => {
              loadAll();
              reload();
            }, 3500);
            setOpenRarity(null);
            reload();
          } else if (status === "failed") {
            haptic("error");
            sfx("error");
            toast("Оплата не прошла", "error");
          }
        });
      } else if (inv.url) {
        window.open(inv.url, "_blank");
      }
    });

  if (!shop) {
    return (
      <section className="screen">
        <h2 className="screen-title">Магазин</h2>
        {msg && <div className="note error">{msg}</div>}
        {!msg && (
          <>
            <div className="skeleton" />
            <div className="skeleton skeleton-short" />
          </>
        )}
      </section>
    );
  }

  return (
    <section className="screen shop-screen">
      <h2 className="screen-title">Магазин</h2>
      <div className="sub-tabs">
        <button className={"sub-tab" + (subTab === "stars" ? " active" : "")} onClick={() => setSubTab("stars")}>
          Stars и акции
        </button>
        <button className={"sub-tab" + (subTab === "sparks" ? " active" : "")} onClick={() => setSubTab("sparks")}>
          Витрина
        </button>
        <button className={"sub-tab" + (subTab === "archive" ? " active" : "")} onClick={() => setSubTab("archive")}>
          Архив
        </button>
        <button className={"sub-tab" + (subTab === "history" ? " active" : "")} onClick={() => setSubTab("history")}>
          История
        </button>
      </div>
      {msg && <div className="note error">{msg}</div>}

      {subTab === "sparks" && (
        <>
          <div className="shop-wallet">
            <span className="sparks">
              <Icon name="spark" /> {shop.sparks}
            </span>
            <span className="muted">Витрина дня · {shop.day}</span>
          </div>

          <h3 className="chapter-title">Карточки дня</h3>
          <div className="shop-cards">
            {shop.cards.map((o) => (
              <div className="shop-offer" key={o.cardId}>
                <ShopCardFace card={o.card} />
                {o.card.lines && <p className="shop-line">«{o.card.lines[0]}»</p>}
                {o.bought ? (
                  <span className="shop-bought">Куплено сегодня</span>
                ) : (
                  <button
                    className="shop-buy"
                    disabled={busy || shop.sparks < o.price}
                    onClick={() => buySpark("card", o.cardId, `Получено: ${o.card.name}`)}
                  >
                    <Icon name="spark" /> {o.price}
                  </button>
                )}
              </div>
            ))}
          </div>

          <h3 className="chapter-title">Наборы</h3>
          <div className="shop-bundles">
            {shop.bundles.map((b) => (
              <div className="shop-bundle" key={b.id}>
                <div className="shop-bundle-head">
                  <div>
                    <b>{b.title}</b>
                    <span className="shop-bundle-sub">{b.subtitle}</span>
                  </div>
                  <button
                    className="shop-buy"
                    disabled={busy || b.bought || shop.sparks < b.price}
                    onClick={() => buySpark("bundle", b.id, `Набор: ${b.title}`)}
                  >
                    {b.bought ? "Куплен сегодня" : (
                      <>
                        <Icon name="spark" /> {b.price}
                      </>
                    )}
                  </button>
                </div>
                <p className="shop-line">{b.line}</p>
                <button className="linkish" onClick={() => setOpenBundle(openBundle === b.id ? null : b.id)}>
                  {openBundle === b.id ? "Свернуть состав" : `Состав: ${b.cards.map((c) => c.name).join(" · ")}`}
                </button>
                {openBundle === b.id && (
                  <div className="shop-bundle-cards">
                    {b.cards.map((c) => (
                      <ShopCardFace card={c} key={c.id} />
                    ))}
                    <div className="shop-sum">
                      Сумма по одной: {b.sumPrice} <Icon name="spark" /> · в наборе: {b.price} <Icon name="spark" />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {subTab === "archive" && (
        <>
          <div className="shop-wallet">
            <span className="sparks is-echo">
              <Icon name="moon" /> {shop.echo} эхо
            </span>
            <span className="muted">Эхо дают события; пока +1 за дневную печать</span>
          </div>
          <div className="shop-cards">
            {shop.archive.map((a) => (
              <div className="shop-offer" key={a.id}>
                <ShopCardFace card={a.card} />
                <p className="shop-line">{a.line}</p>
                {a.bought ? (
                  <span className="shop-bought">Куплено сегодня</span>
                ) : (
                  <button
                    className="shop-buy is-echo"
                    disabled={busy || shop.echo < a.price}
                    onClick={() => buyArchive(a.id, `Из архива: ${a.card.name}`)}
                  >
                    <Icon name="moon" /> {a.price} эхо
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {subTab === "stars" && !stars && <div className="note">Акции открываются…</div>}
      {subTab === "stars" && stars && (
        <>
          {stars.offers && (
            <div className="stars-offers">
              <div className="offer-day">
                <div className="offer-day-head">
                  <span className="offer-badge">−{stars.offers.daily.discount}%</span>
                  <span className="offer-timer">только сегодня · {countdown(stars.offers.daily.endsAt - now)}</span>
                </div>
                <div className="offer-day-body">
                  <ShopCardFace card={stars.offers.daily.card} />
                  <div className="offer-day-info">
                    <span className="eyebrow">Предложение дня</span>
                    <b>{stars.offers.daily.card.name}</b>
                    <span className="offer-old">обычно {stars.offers.daily.basePrice}⭐</span>
                    {stars.offers.daily.bought ? (
                      <span className="shop-bought">Куплено сегодня</span>
                    ) : (
                      <button
                        className="shop-buy is-stars offer-cta"
                        disabled={busy}
                        onClick={() => buyStars("offer-daily", stars.offers!.daily.cardId)}
                      >
                        <StarsBadge price={stars.offers.daily.price} />
                        <span>забрать</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {stars.offers.packs.map((p) => (
                <div className="offer-pack" key={p.id}>
                  <div className="offer-pack-head">
                    <div>
                      <span className="offer-badge">{p.badge}</span>
                      <b>{p.title}</b>
                      <span className="offer-pack-sub">{p.subtitle}</span>
                    </div>
                    {p.bought ? (
                      <span className="shop-bought">Куплено</span>
                    ) : (
                      <button className="shop-buy is-stars offer-pack-buy" disabled={busy} onClick={() => buyStars(p.id)}>
                        <StarsBadge price={p.price} />
                        <span className="offer-was">было {p.comparePrice}⭐</span>
                      </button>
                    )}
                  </div>
                  <p className="shop-line">{p.line}</p>
                  <div className="offer-pack-cards">
                    {p.cards.map((c) => (
                      <ShopCardFace card={c} key={c.id} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pass-card">
            <div className="pass-orb" />
            <div className="pass-info">
              <b>Лунный пропуск</b>
              {stars.pass.active ? (
                <span className="pass-status">
                  Активен · ещё {stars.pass.daysLeft} дн. · ежедневно +{stars.pass.dailySparks} искр и +{stars.pass.dailyEcho} эхо
                </span>
              ) : (
                <span className="pass-status">{stars.pass.price ?? 79}⭐ · 28 дней: каждый день +{stars.pass.dailySparks} искр и +{stars.pass.dailyEcho} эхо</span>
              )}
            </div>
            {stars.pass.active && !stars.pass.claimedToday ? (
              <button className="shop-buy" disabled={busy} onClick={claimPass}>
                Забрать +{stars.pass.dailySparks} <Icon name="spark" />
              </button>
            ) : stars.pass.active ? (
              <span className="shop-bought">Сегодня получено</span>
            ) : (
              <button className="shop-buy is-stars" disabled={busy} onClick={() => buyStars("pass")}>
                <StarsBadge price={stars.pass.price ?? 79} />
              </button>
            )}
          </div>

          <div className="shop-stars-list">
            {stars.products
              .filter((p) => p.kind !== "pass")
              .map((p) => (
                <div className="shop-star-item" key={p.id}>
                  <div className="shop-star-head">
                    <div>
                      <b>{p.title}</b>
                      <p className="shop-line">{p.note}</p>
                    </div>
                    {p.kind === "portrait" ? (
                      <button
                        className="shop-buy is-stars"
                        onClick={() => setOpenRarity(openRarity === p.id ? null : p.id)}
                      >
                        <StarsBadge price={p.price} />
                      </button>
                    ) : p.owned ? (
                      <span className="shop-bought">Куплено</span>
                    ) : (
                      <button className="shop-buy is-stars" disabled={busy} onClick={() => buyStars(p.id)}>
                        <StarsBadge price={p.price} />
                      </button>
                    )}
                  </div>
                  {p.kind === "portrait" && openRarity === p.id && (
                    <div className="portrait-grid">
                      {(p.cards ?? []).map((c) => (
                        <button
                          className="portrait-pick"
                          key={c.id}
                          disabled={busy || c.bought}
                          onClick={() => buyStars(p.id, c.id)}
                        >
                          <ShopCardFace card={c} />
                          <span className="portrait-price">{c.bought ? "Куплено" : `${p.price}⭐`}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
          </div>
          <p className="muted shop-note">
            За Stars — только известное содержимое: никаких случайных шкатулок. Искры за Stars не продаются —
            только ежедневный бонус пропуска.
          </p>
        </>
      )}

      {subTab === "history" && !history && <div className="note">История открывается…</div>}
      {subTab === "history" && history && (
        <>
          <h3 className="chapter-title">Операции с искрами</h3>
          <div className="history-list">
            {history.ledger.length === 0 && <div className="note">Пока пусто — всё появится после первых действий.</div>}
            {history.ledger.map((e) => (
              <div className="history-row" key={e.id}>
                <span className="history-src">
                  <b>{e.sourceTitle}</b>
                  <i>{when(e.at)}</i>
                </span>
                <span className={"history-delta" + (e.delta >= 0 ? " is-plus" : " is-minus")}>
                  {e.delta >= 0 ? "+" : ""}
                  {e.delta}
                </span>
                <span className="history-bal">{e.balanceAfter}</span>
              </div>
            ))}
          </div>

          <h3 className="chapter-title">Покупки за Stars</h3>
          <div className="history-list">
            {history.payments.length === 0 && <div className="note">Покупок ещё не было.</div>}
            {history.payments.map((p) => (
              <div className="history-row" key={p.chargeId}>
                <span className="history-src">
                  <b>{p.title}</b>
                  <i>
                    {when(p.at)}
                    {p.status === "refunded" ? ` · возврат ${p.refundedAt ? when(p.refundedAt) : ""}` : ""}
                  </i>
                </span>
                <span className={"history-delta" + (p.status === "refunded" ? "" : " is-minus")}>
                  {p.status === "refunded" ? `↩ ${p.stars}` : `−${p.stars}`}
                </span>
                <span className="history-bal">{p.status === "refunded" ? "возврат" : "оплачено"}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {reveal && (
        <div className="overlay" onClick={() => setReveal(null)}>
          <div className="shop-reveal" onClick={(e) => e.stopPropagation()}>
            <h2>{reveal.title}</h2>
            <div className="shop-reveal-cards">
              {reveal.cards.map((c) => (
                <ShopCardFace card={c} key={c.id + (c as unknown as { instanceId?: string }).instanceId} />
              ))}
            </div>
            <button className="btn btn-primary" onClick={() => setReveal(null)}>
              Отлично
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
