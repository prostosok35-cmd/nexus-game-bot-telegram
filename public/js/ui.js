const ICONS = {
  moon: '<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11Z"/>',
  chest:
    '<path d="M3.5 8.5h17V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M3.5 8.5A3.5 3.5 0 0 1 7 5h10a3.5 3.5 0 0 1 3.5 3.5"/><path d="M12 8.5v5"/>',
  album:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 15l4.5-4.5 3.5 3.5 3-3 5.5 5.5"/>',
  shop: '<path d="M5 8h14l-1.2 12.2a2.6 2.6 0 0 1-2.6 2.3H8.8a2.6 2.6 0 0 1-2.6-2.3Z"/><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8"/>',
  spark: '<path d="M12 3l2.1 6.4L20.5 11l-6.4 2.1L12 19.5l-2.1-6.4L3.5 11l6.4-1.6Z"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  share:
    '<path d="M12 16.5V4.5"/><path d="M7.5 9L12 4.5 16.5 9"/><path d="M4.5 15v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>',
  check: '<path d="M4.5 12.5l5 5L19.5 6.5"/>',
  brush: '<path d="M4 20.2c3 .6 5-1 5.2-3.7"/><path d="M9.4 15.9 18 7.3a2.4 2.4 0 0 0-3.4-3.4L6 12.5a4 4 0 0 0 3.4 3.4Z"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8Z"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.8 20.5a7.2 7.2 0 0 1 14.4 0"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  image:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M3.5 16l4.5-4 4 3.5 3-2.5 5.5 4.5"/>',
};

export function icon(name, cls = "") {
  const body = ICONS[name] ?? ICONS.spark;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

export function num(value) {
  return Number(value || 0).toLocaleString("ru-RU");
}

export function toast(message, kind = "") {
  const layer = document.getElementById("toasts");
  if (!layer) return;
  const el = document.createElement("div");
  el.className = `toast ${kind ? `is-${kind}` : ""}`;
  el.textContent = message;
  layer.append(el);
  setTimeout(() => {
    el.style.transition = "opacity 240ms, transform 240ms";
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

export function lookClass(cardId) {
  const n = Number(String(cardId).split("-").pop());
  return Number.isFinite(n) ? `look-${((n - 1) % 4) + 1}` : "look-1";
}

export function tagChip(tagId, meta, on = false, dim = false) {
  const tag = meta?.tags?.[tagId];
  return `<span class="tag ${on ? "is-on" : ""} ${dim ? "is-dim" : ""}" data-tag="${esc(tagId)}">${esc(tag?.title ?? tagId)}</span>`;
}

export function cardHTML(card, ctx, opts = {}) {
  const { meta } = ctx;
  const { locked = false, unmanifested = false, copies = 0, action = "card-open", instanceId = "" } = opts;
  const rarity = meta?.rarities?.[card.rarity];
  const heroine = meta?.heroines?.find((h) => h.id === card.heroine);
  return `
    <article class="card r-${esc(card.rarity)} ${locked ? "is-locked" : ""} ${unmanifested ? "is-unmanifested" : ""}"
             data-act="${action}" data-card="${esc(card.id)}" ${instanceId ? `data-instance="${esc(instanceId)}"` : ""}>
      <div class="card-art ${lookClass(card.id)}">
        <img src="${esc(card.art)}" alt="${esc(locked ? "Закрытая карточка" : card.name)}" loading="lazy" />
        <div class="veil"></div>
      </div>
      ${locked ? `<div class="lock-mark">${icon("lock")}</div>` : ""}
      <span class="rarity-chip">${esc(rarity?.title ?? card.rarity)}</span>
      ${copies > 1 ? `<span class="card-badge">×${copies}</span>` : ""}
      <div class="card-meta">
        <span class="card-name">${esc(locked ? "Не открыта" : card.name)}</span>
        <span class="card-sub">${esc(locked ? "—" : heroine?.name ?? "")}</span>
      </div>
    </article>`;
}

export function openLayer(html, cls = "overlay") {
  const host = document.getElementById("layers");
  const wrap = document.createElement("div");
  wrap.className = cls;
  wrap.innerHTML = html;
  host.append(wrap);
  return wrap;
}

export function closeLayers() {
  const host = document.getElementById("layers");
  if (host) host.innerHTML = "";
}

export function haptic(kind = "light") {
  const app = window.Telegram?.WebApp;
  try {
    if (kind === "success") app?.HapticFeedback?.notificationOccurred("success");
    else if (kind === "error") app?.HapticFeedback?.notificationOccurred("error");
    else app?.HapticFeedback?.impactOccurred("light");
  } catch {
    /* не в Telegram */
  }
}
