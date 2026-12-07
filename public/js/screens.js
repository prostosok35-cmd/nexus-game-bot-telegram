import { cardHTML, esc, icon, lookClass, num, tagChip } from "./ui.js";

const MONTHS = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

export function prettyDate(dayKey) {
  const [y, m, d] = String(dayKey).split("-").map(Number);
  if (!y || !m || !d) return dayKey;
  return `${d} ${MONTHS[m - 1]}`;
}

export function nightSparks(hits, economy) {
  if (hits >= 6) return economy.nightCap;
  return Math.min(economy.nightCap, economy.nightBase + hits * economy.nightPerHit);
}

export function instanceCard(S, instanceId) {
  if (!instanceId) return null;
  for (const card of S.album.cards) {
    if (card.instanceIds.includes(instanceId)) return card;
  }
  return null;
}

export function hitsFor(cards, theme) {
  let hits = 0;
  for (const card of cards) {
    if (!card) continue;
    for (const tag of theme.tags) if (card.tags.includes(tag)) hits += 1;
  }
  return hits;
}

export function topbarHTML(S) {
  return `
    <div class="brand"><b>NoYume</b><i>永暮</i></div>
    <div class="top-actions">
      <span class="sparks" title="Искры">${icon("spark")}${num(S.state.player.sparks)}</span>
    </div>`;
}

export function tabsHTML(S) {
  const tabs = [
    ["night", "Ночь", "moon"],
    ["chest", "Шкатулка", "chest"],
    ["album", "Альбом", "album"],
    ["shop", "Лавка", "shop"],
  ];
  return tabs
    .map(
      ([id, label, ic]) => `
      <button class="tab ${S.tab === id ? "is-active" : ""}" data-act="tab" data-tab="${id}" aria-current="${S.tab === id ? "page" : "false"}">
        ${icon(ic)}<span>${label}</span>
        ${id === "chest" && S.state.pendingOffer ? '<i class="dot"></i>' : ""}
      </button>`,
    )
    .join("");
}

/* ── ночь ─────────────────────────────────────────────── */

export function homeScreen(S) {
  const { theme } = S.state;
  const econ = S.state.constants;
  const chosen = S.sel.map((id) => instanceCard(S, id)).filter(Boolean);
  const hits = hitsFor(chosen, theme);
  const gain = nightSparks(hits, econ);
  const published = S.state.night;

  const slots = Array.from({ length: 3 })
    .map((_, i) => {
      const card = instanceCard(S, S.sel[i]);
      if (!card) {
        return `<button class="slot slot-empty" data-act="slot-open" data-slot="${i}">
            ${icon("plus")}<span>поставить<br />карточку</span>
          </button>`;
      }
      return `<button class="slot" data-act="slot-remove" data-slot="${i}">
          <img src="${esc(card.art)}" alt="${esc(card.name)}" class="${lookClass(card.id)}" />
          <span class="slot-fill">${esc(card.name)}</span>
          <span class="remove">${icon("close")}</span>
        </button>`;
    })
    .join("");

  const pips = Array.from({ length: 6 })
    .map((_, i) => `<i class="pip ${i < hits ? "on" : ""}"></i>`)
    .join("");

  const sealBlock = S.state.seal.available
    ? `<button class="btn btn-ghost" data-act="seal">
         ${icon("moon")} Забрать печать <span class="count">+${S.state.seal.amount}</span>
       </button>`
    : `<div class="row-between" style="padding:4px 2px">
         <span class="muted">Печать сегодня уже стоит</span>
         <span class="muted">${icon("check")}</span>
       </div>`;

  const halls = S.halls.halls
    .map(
      (hall) => `
      <div class="hall-tile">
        <div class="hall-tile-top">
          <span class="hall-author">${esc(hall.author)}</span>
          <span class="hall-score">${hall.hits}/6 · +${hall.score}</span>
        </div>
        <div class="hall-strip">
          ${hall.cards
            .map(
              (c) =>
                `<img src="${esc(c.art)}" class="${lookClass(c.id)}" alt="${esc(c.name)}" loading="lazy" />`,
            )
            .join("")}
        </div>
        <button class="stamp ${hall.sealed ? "is-done" : ""}" data-act="hall-seal" data-hall="${esc(hall.id)}" ${hall.sealed ? "disabled" : ""}>
          ${hall.sealed ? "печать стоит" : `оставить печать +${S.state.constants.hallSealSparks}`}
        </button>
      </div>`,
    )
    .join("");

  return `
  <section class="screen">
    <div class="theme">
      <div class="theme-top">
        <span class="eyebrow">Ночь · ${esc(prettyDate(S.state.day))}</span>
        <span class="eyebrow">${theme.tags.length ? "тема дня" : ""}</span>
      </div>
      <h1>${esc(theme.title)}</h1>
      <p class="theme-line">«${esc(theme.line)}»</p>
      <div class="tag-row">
        ${theme.tags.map((t) => tagChip(t, S.meta, true)).join("")}
      </div>
    </div>

    <div class="hall">
      <div class="section-head">
        <h2>Твой зал</h2>
        <span>${published ? `сегодня: ${published.hits}/6 · ${published.best} искр` : "три карточки"}</span>
      </div>
      <div class="slots">${slots}</div>
      <div class="hall-meter">
        <div class="pips">${pips}</div>
        <b>+${gain}</b>
        <span>метки темы</span>
      </div>
      <button class="btn btn-primary" data-act="publish" ${S.sel.length === 3 ? "" : "aria-disabled='true'"}>
        ${published ? "Пересобрать ночь" : "Опубликовать ночь"}
      </button>
      ${
        published
          ? `<p class="muted center" style="margin:10px 0 0">Опубликовано. Искры начисляются только за улучшение — сейчас ${published.best}.</p>`
          : ""
      }
    </div>

    ${sealBlock}

    <div class="section-head">
      <h2>Чужие залы</h2>
      <span>печати ${S.state.hallSeals.used}/${S.state.hallSeals.limit}</span>
    </div>
    <div class="halls">${halls}</div>
    <p class="muted">Печать — это не лайк. Её ставят раз в сутки и только в три зала.</p>
  </section>`;
}

/* ── шкатулка ─────────────────────────────────────────── */

export function chestScreen(S) {
  const econ = S.state.constants;
  const pity = S.state.pity;
  const canPay = S.state.player.sparks >= econ.chestSpark;
  const pending = S.state.pendingOffer;

  const pityRow = (label, value, max, color) => {
    const pct = Math.min(100, Math.round((value / max) * 100));
    return `<div class="pity-row">
        <span>${label}</span>
        <div class="pity-track"><i style="width:${pct}%;--pity-color:${color}"></i></div>
        <b>${Math.max(1, max - value)}</b>
      </div>`;
  };

  const odds = Object.entries(S.meta.rarities)
    .sort((a, b) => b[1].chance - a[1].chance)
    .map(
      ([id, r]) =>
        `<div class="row-between"><span style="color:var(--r-${id})">${esc(r.title)}</span><b>${r.chance}%</b></div>`,
    )
    .join("");

  return `
  <section class="screen">
    <div class="chest-stage">
      <div class="chest-glow"></div>
      <div class="chest">
        <div class="chest-lid"></div>
        <div class="chest-body"><div class="chest-crest">月</div></div>
      </div>
    </div>

    <div class="center">
      <h1 style="font-size:30px">Шкатулка</h1>
      <p class="muted" style="margin:6px 0 0">Сначала вспышка, потом выбор одной карты из трёх.</p>
    </div>

    ${
      pending
        ? `<button class="btn btn-primary" data-act="resume-offer">Продолжить открытие</button>`
        : `<button class="btn btn-primary" data-act="open-chest" ${canPay ? "" : "aria-disabled='true'"}>
             Открыть шкатулку <span class="count">${icon("spark")} ${econ.chestSpark}</span>
           </button>`
    }
    ${canPay ? "" : `<p class="muted center">Не хватает ${econ.chestSpark - S.state.player.sparks} искр. Печать и ночь добавят.</p>`}

    <div class="pity">
      <div class="row-between" style="margin-bottom:2px">
        <span class="eyebrow">Шкала гарантий</span>
        <span class="muted" style="font-size:11px">не сбрасывается</span>
      </div>
      ${pityRow("Эпическая", pity.epic, econ.pityEpic, "#b06bff")}
      ${pityRow("Легендарная", pity.legend, econ.pityLegendary, "#f0a636")}
      ${pityRow("Мифическая", pity.mythic, econ.pityMythic, "#ff4f7d")}
    </div>

    <div class="pity">
      <span class="eyebrow" style="margin-bottom:4px">Шансы до оплаты</span>
      ${odds}
      <div class="hr"></div>
      <div class="row-between"><span class="muted">Героиня луны</span><b style="color:var(--gold-2)">${esc(S.state.featured.name)}</b></div>
    </div>

    <div class="pity">
      <div class="row-between">
        <div>
          <h3 style="font-family:var(--font-ui);font-size:13px;font-weight:700">Шкатулка за Stars</h3>
          <p class="muted" style="margin:2px 0 0">75 Stars · тот же пул и та же шкала. Не больше трёх в сутки.</p>
        </div>
        <span class="price is-off">через бота</span>
      </div>
    </div>

    <p class="muted">Случайность остаётся, но выбор — за тобой. Поэтому «мне выпал мусор» здесь не бывает.</p>
  </section>`;
}

/* ── альбом ───────────────────────────────────────────── */

export function albumScreen(S) {
  const wallpapersOn = S.albumView === "wallpapers";
  const filters = wallpapersOn
    ? ""
    : [
        `<button class="chip ${S.filter === "all" ? "is-active" : ""}" data-act="filter" data-filter="all">Все</button>`,
        ...(S.meta.series ?? []).map(
          (s) =>
            `<button class="chip ${S.filter === s.id ? "is-active" : ""}" data-act="filter" data-filter="${s.id}">${esc(s.title)}</button>`,
        ),
      ].join("");

  const seriesOf = (heroineId) => S.meta.heroines.find((h) => h.id === heroineId)?.series;
  const cards = S.album.cards.filter(
    (c) => S.filter === "all" || seriesOf(c.heroine) === S.filter,
  );
  const grid = cards
    .map((card) =>
      cardHTML(card, S, {
        locked: !card.owned,
        unmanifested: card.owned && !card.manifested,
        copies: card.copies,
        action: "card-open",
      }),
    )
    .join("");

  const pct = Math.round((S.album.owned / S.album.total) * 100);

  return `
  <section class="screen">
    <div class="row-between">
      <h1 style="font-size:32px">Альбом</h1>
      <span class="muted">${S.album.owned} / ${S.album.total}</span>
    </div>
    <div class="progress"><i style="width:${pct}%"></i></div>
    <div class="album-switch">
      <button class="chip ${wallpapersOn ? "" : "is-active"}" data-act="album-view" data-view="cards">Карточки</button>
      <button class="chip ${wallpapersOn ? "is-active" : ""}" data-act="album-view" data-view="wallpapers">Обои</button>
    </div>
    ${wallpapersOn ? "" : `<div class="filters">${filters}</div>`}
    ${wallpapersOn ? wallpaperGrid(S) : `<div class="album-grid">${grid}</div>`}
    ${
      wallpapersOn || cards.length > 0
        ? ""
        : `<div class="empty">${icon("album")}<span>Здесь пока пусто</span></div>`
    }
    ${
      wallpapersOn
        ? `<p class="muted">Обои — это фон, а не карточка. В альбом и шкатулку они не попадают.</p>`
        : `<p class="muted">Первая копия навсегда остаётся в альбоме. Разбор и обмен её не стирают.</p>`
    }
  </section>`;
}

function wallpaperGrid(S) {
  const items = S.meta.wallpapers ?? [];
  if (!items.length) {
    return `<div class="empty">${icon("image")}<span>Обоев пока нет</span></div>`;
  }
  return `<div class="wallpaper-grid">${items
    .map(
      (w) => `
      <figure class="wallpaper">
        <img src="${esc(w.art)}" alt="${esc(w.title)}" loading="lazy" />
        <figcaption>${esc(w.title)}</figcaption>
      </figure>`,
    )
    .join("")}</div>`;
}

/* ── лавка ────────────────────────────────────────────── */

export function shopScreen(S) {
  const glyph = { pass: "月", portrait: "画", chest: "箱", cosmetic: "灯" };
  const items = S.meta.shop
    .map(
      (item) => `
      <div class="shop-item">
        <div class="glyph">${glyph[item.kind] ?? "月"}</div>
        <div class="txt">
          <h3>${esc(item.title)}</h3>
          <p>${esc(item.note)}</p>
        </div>
        <button class="price" data-act="shop-buy">${icon("star")}${item.price}</button>
      </div>`,
    )
    .join("");

  return `
  <section class="screen">
    <h1 style="font-size:32px">Лавка</h1>
    <p class="muted" style="margin-top:-10px">Платёж покупает время и внешний вид, а не другую игру.</p>

    <div class="shop-list">${items}</div>

    <div class="pity">
      <div class="row-between">
        <span class="eyebrow">Пигмент</span>
        <span class="price">${num(S.state.player.pigment)}</span>
      </div>
      <p class="muted" style="margin:6px 0 0">Разбор дубликатов даёт пигмент, а не искры. Иначе разбор стал бы станком для печати денег.</p>
    </div>

    <p class="muted">Оплата Stars включается подключением бота к Mini App. Витрина уже описывает товары и цены — останется привязать счёт.</p>

    ${
      S.state.authMode === "dev"
        ? `<button class="linkish" data-act="reset">Начать альбом заново</button>`
        : ""
    }
  </section>`;
}

/* ── публичная ночь ───────────────────────────────────── */

export function publicNightScreen(night, meta) {
  const strip = night.cards
    .map(
      (c) => `
      <div class="card r-${esc(c.rarity)}">
        <div class="card-art ${lookClass(c.id)}">
          <img src="${esc(c.art)}" alt="${esc(c.name)}" />
          <div class="veil"></div>
        </div>
        <div class="card-meta">
          <span class="card-name">${esc(c.name)}</span>
          <span class="card-sub">${esc(meta.heroines.find((h) => h.id === c.heroine)?.name ?? "")}</span>
        </div>
      </div>`,
    )
    .join("");

  return `
  <section class="screen" style="padding-top:20px">
    <div class="theme">
      <div class="theme-top">
        <span class="eyebrow">Ночь · ${esc(prettyDate(night.day))}</span>
        <span class="eyebrow">${esc(night.author)}</span>
      </div>
      <h1>${esc(night.theme.title)}</h1>
      <p class="theme-line">«${esc(night.theme.line)}»</p>
      <div class="tag-row">${night.theme.tags.map((t) => tagChip(t, meta, true)).join("")}</div>
    </div>
    <div class="night-strip">${strip}</div>
    <div class="night-stats">
      <div><b>${night.hits}/6</b><span>метки темы</span></div>
      <div><b>${night.score}</b><span>искр</span></div>
    </div>
    <a class="btn btn-primary" href="/">Собрать свою ночь</a>
    <p class="muted center">NoYume — ночной альбом. Три карточки, одна ночь, каждый вечер.</p>
  </section>`;
}
