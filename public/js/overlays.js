import { api } from "./api.js";
import { cardHTML, closeLayers, esc, haptic, icon, lookClass, num, openLayer, tagChip, toast } from "./ui.js";

/* ── выбор из трёх ────────────────────────────────────── */

export function showOffer(ctx, offer) {
  const cards = offer.cards
    .map((card) => cardHTML(card, ctx, { action: "offer-pick" }))
    .join("");

  openLayer(`
    <div class="offer">
      <h2>Вспышка</h2>
      <p class="offer-sub">Выбери одну карточку. Остальные вернутся в пул.</p>
      <div class="offer-cards">${cards}</div>
      <button class="linkish" data-act="close-layers">вернуться позже</button>
    </div>`);
}

/* ── проявка ──────────────────────────────────────────── */

export function openManifest(ctx, instanceId, card, onDone) {
  const layer = openLayer(
    `
    <div class="manifest">
      <div class="manifest-top">
        <span class="eyebrow">Проявка · ${esc(card.name)}</span>
        <button class="icon-btn" data-act="manifest-close">${icon("close")}</button>
      </div>
      <div class="manifest-stage">
        <img src="${esc(card.art)}" alt="${esc(card.name)}" />
        <canvas></canvas>
        <div class="manifest-glow"></div>
      </div>
      <div class="manifest-bottom">
        <h2>${esc(card.name)}</h2>
        <div class="brush-meter"><i></i></div>
        <p class="manifest-hint">Проведи по портрету — туман сойдёт</p>
        <div class="manifest-lines"></div>
        <button class="btn btn-primary" disabled>В альбом</button>
      </div>
    </div>`,
    "layer",
  );

  const root = layer.querySelector(".manifest");
  const stage = layer.querySelector(".manifest-stage");
  const canvas = layer.querySelector("canvas");
  const meter = layer.querySelector(".brush-meter i");
  const hint = layer.querySelector(".manifest-hint");
  const lines = layer.querySelector(".manifest-lines");
  const doneBtn = layer.querySelector(".manifest-bottom .btn");

  const ctx2d = canvas.getContext("2d", { willReadFrequently: false });
  const COLS = 18;
  const ROWS = 26;
  const grid = new Uint8Array(COLS * ROWS);
  const RADIUS = 46;
  const TARGET = 0.6;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let drawn = false;
  let last = null;
  let marks = 0;
  let finished = false;

  function sizeCanvas() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    width = rect.width;
    height = rect.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function paintFog() {
    const g = ctx2d.createLinearGradient(0, 0, width * 0.6, height);
    g.addColorStop(0, "rgba(9, 8, 16, 0.985)");
    g.addColorStop(0.55, "rgba(14, 12, 26, 0.965)");
    g.addColorStop(1, "rgba(7, 6, 12, 0.99)");
    ctx2d.globalCompositeOperation = "source-over";
    ctx2d.fillStyle = g;
    ctx2d.fillRect(0, 0, width, height);

    for (let i = 0; i < 900; i++) {
      const x = Math.random() * width;
      const y = Math.random() * height;
      const a = Math.random() * 0.06;
      ctx2d.fillStyle = `rgba(231, 192, 124, ${a})`;
      ctx2d.fillRect(x, y, 1, 1);
    }

    ctx2d.globalCompositeOperation = "destination-out";
  }

  function brush(x, y) {
    if (finished) return;
    ctx2d.globalCompositeOperation = "destination-out";
    ctx2d.lineWidth = RADIUS * 2;
    ctx2d.lineCap = "round";
    ctx2d.lineJoin = "round";
    ctx2d.strokeStyle = "rgba(0,0,0,1)";
    ctx2d.fillStyle = "rgba(0,0,0,1)";

    if (last) {
      ctx2d.beginPath();
      ctx2d.moveTo(last.x, last.y);
      ctx2d.lineTo(x, y);
      ctx2d.stroke();
    }
    ctx2d.beginPath();
    ctx2d.arc(x, y, RADIUS, 0, Math.PI * 2);
    ctx2d.fill();
    last = { x, y };

    const cw = width / COLS;
    const chh = height / ROWS;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const idx = row * COLS + col;
        if (grid[idx]) continue;
        const cx = (col + 0.5) * cw;
        const cy = (row + 0.5) * chh;
        if ((cx - x) ** 2 + (cy - y) ** 2 < RADIUS * RADIUS * 0.85) {
          grid[idx] = 1;
          marks += 1;
        }
      }
    }
    const pct = marks / (COLS * ROWS);
    meter.style.width = `${Math.min(100, Math.round((pct / TARGET) * 100))}%`;
    if (pct >= TARGET) finish();
  }

  async function finish() {
    if (finished) return;
    finished = true;
    haptic("success");
    root.classList.add("is-done");
    canvas.style.transition = "opacity 700ms ease";
    canvas.style.opacity = "0";
    meter.style.width = "100%";
    hint.textContent = "Проявлено";
    doneBtn.disabled = true;
    doneBtn.textContent = "Записываю в альбом…";

    try {
      const res = await api.post("/api/manifest", { instanceId });
      lines.innerHTML = (res.card?.lines ?? []).map((line) => `<p>${esc(line)}</p>`).join("");
      doneBtn.disabled = false;
      doneBtn.textContent = res.gained ? `В альбом  ·  +${res.gained} искр` : "В альбом";
      if (res.gained) toast(`+${res.gained} искр за проявку`, "good");
      onDone?.(res);
    } catch (err) {
      doneBtn.disabled = false;
      doneBtn.textContent = "В альбом";
      toast(err.message, "error");
    }
  }

  function pointFrom(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  let drawing = false;
  canvas.addEventListener("pointerdown", (event) => {
    if (finished) return;
    drawing = true;
    last = null;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* некоторые движки не дают захват — рисуем и без него */
    }
    const p = pointFrom(event);
    brush(p.x, p.y);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drawing || finished) return;
    const p = pointFrom(event);
    brush(p.x, p.y);
  });
  const stop = () => {
    drawing = false;
    last = null;
  };
  canvas.addEventListener("pointerup", stop);
  canvas.addEventListener("pointercancel", stop);
  canvas.addEventListener("pointerleave", stop);

  doneBtn.addEventListener("click", () => {
    closeLayers();
  });

  const closeBtn = layer.querySelector('[data-act="manifest-close"]');
  closeBtn?.addEventListener("click", () => closeLayers());

  const start = () => {
    if (drawn) return;
    if (!sizeCanvas()) {
      requestAnimationFrame(start);
      return;
    }
    drawn = true;
    paintFog();
  };
  requestAnimationFrame(start);

  if (!ctx) return;
}

/* ── результат ночи ───────────────────────────────────── */

export function showNightResult(ctx, night, gained) {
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
        </div>
      </div>`,
    )
    .join("");

  openLayer(`
    <div class="night-result">
      <div class="eyebrow">Ночь опубликована</div>
      <h2>${esc(night.theme.title)}</h2>
      <p class="theme-line">«${esc(night.theme.line)}»</p>
      <div class="night-strip">${strip}</div>
      <div class="night-stats">
        <div><b>${night.hits}/6</b><span>метки</span></div>
        <div><b>+${gained}</b><span>искр</span></div>
        <div><b>${night.best}</b><span>лучший</span></div>
      </div>
      <div class="stack-8">
        <button class="btn btn-primary" data-act="share-night" data-night="${esc(night.id)}">${icon("share")} Поделиться кадром</button>
        <button class="btn btn-ghost" data-act="close-layers">Остаться в зале</button>
      </div>
    </div>`);
}

/* ── карточка подробно ────────────────────────────────── */

export function showCardSheet(ctx, card) {
  const meta = ctx.meta;
  const heroine = meta.heroines.find((h) => h.id === card.heroine);
  const rarity = meta.rarities[card.rarity];
  const manifestedIds = card.instanceIds.filter((id) => !card.unmanifestedIds.includes(id));
  const freshId = card.unmanifestedIds[0];

  const lines = card.manifested
    ? `<div class="detail-lines">${card.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div>`
    : `<div class="detail-lines is-hidden"><p>${
        card.owned ? "История откроется после проявки." : "Портрет ещё не открыт."
      }</p></div>`;

  const actions = [];
  if (card.owned && !card.manifested && freshId) {
    actions.push(
      `<button class="btn btn-primary" data-act="sheet-manifest" data-instance="${esc(freshId)}">Проявить портрет</button>`,
    );
  }
  if (card.owned && card.copies > 1) {
    actions.push(
      `<button class="btn btn-ghost btn-danger" data-act="sheet-dismantle" data-instance="${esc(
        manifestedIds[0] ?? card.instanceIds[0],
      )}">Разобрать копию</button>`,
    );
  }
  if (!card.owned) {
    actions.push(`<p class="muted center">Открой шкатулку — карточка придёт из пула текущей луны.</p>`);
  }

  openLayer(`
    <div class="sheet">
      <div class="sheet-handle"></div>
      <button class="sheet-close" data-act="close-layers" aria-label="Закрыть">${icon("close")}</button>
      <div class="detail-head">
        <h2>${esc(card.owned ? card.name : "Не открыта")}</h2>
        <span class="muted">${esc(heroine?.name ?? "")} · ${esc(rarity?.title ?? "")}</span>
      </div>
      <div class="detail-art r-${esc(card.rarity)} ${lookClass(card.id)}">
        <img src="${esc(card.art)}" alt="${esc(card.name)}" class="${card.owned ? "" : "is-blurred"}" />
        <div class="veil"></div>
      </div>
      <div class="tag-row">${card.tags.map((t) => tagChip(t, meta, true)).join("")}</div>
      ${lines}
      <div class="row-between" style="margin-bottom:12px">
        <span class="muted">${heroine?.title ?? ""}</span>
        <span class="muted">${card.copies > 1 ? `копий: ${card.copies}` : ""}</span>
      </div>
      <div class="stack-8">${actions.join("")}</div>
    </div>`);
}

/* ── выбор карточки в зал ─────────────────────────────── */

export function showSlotPicker(ctx, chosenIds, onPick) {
  const available = ctx.album.cards.filter((card) => {
    const manifested = card.instanceIds.filter((id) => !card.unmanifestedIds.includes(id));
    return manifested.length > 0 && !chosenIds.includes(manifested[0]);
  });

  const rows = available
    .map((card) => {
      const id = card.instanceIds.find((i) => !card.unmanifestedIds.includes(i));
      const heroine = ctx.meta.heroines.find((h) => h.id === card.heroine);
      return `
        <button class="shop-item" data-act="slot-pick" data-instance="${esc(id)}">
          <img src="${esc(card.art)}" alt="" style="width:44px;height:58px;object-fit:cover;border-radius:8px" class="${lookClass(card.id)}" />
          <div class="txt">
            <h3>${esc(card.name)}</h3>
            <p>${esc(heroine?.name ?? "")} · ${card.tags.map((t) => ctx.meta.tags[t]?.title ?? t).join(" · ")}</p>
          </div>
          <span class="price">${icon("plus")}</span>
        </button>`;
    })
    .join("");

  openLayer(`
    <div class="sheet">
      <div class="sheet-handle"></div>
      <button class="sheet-close" data-act="close-layers" aria-label="Закрыть">${icon("close")}</button>
      <h2>Поставить в зал</h2>
      <p class="muted" style="margin:0 0 14px">Только проявленные карточки. Метки считаются по теме ночи.</p>
      <div class="shop-list">
        ${rows || `<div class="empty">${icon("image")}<span>Нет проявленных карточек. Открой шкатулку и проведи по портрету.</span></div>`}
      </div>
    </div>`);

  onPick?.();
}
