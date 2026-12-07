import { api, initTelegram, tg } from "./api.js";
import { closeLayers, esc, haptic, icon, num, toast } from "./ui.js";
import {
  albumScreen,
  chestScreen,
  homeScreen,
  publicNightScreen,
  shopScreen,
  tabsHTML,
  topbarHTML,
} from "./screens.js";
import { openManifest, showCardSheet, showNightResult, showOffer, showSlotPicker } from "./overlays.js";

const S = {
  meta: null,
  state: null,
  album: null,
  halls: null,
  tab: "night",
  filter: "all",
  albumView: "cards",
  sel: [],
  busy: false,
};

const $ = (id) => document.getElementById(id);

function renderChrome() {
  $("topbar").innerHTML = topbarHTML(S);
  $("tabs").innerHTML = tabsHTML(S);
}

function render() {
  const view = $("view");
  const scroll = view.scrollTop;
  let html = "";
  if (S.tab === "night") html = homeScreen(S);
  else if (S.tab === "chest") html = chestScreen(S);
  else if (S.tab === "album") html = albumScreen(S);
  else html = shopScreen(S);
  view.innerHTML = html;
  view.scrollTop = scroll;
  renderChrome();
}

async function loadAll() {
  const [meta, state, album, halls] = await Promise.all([
    api.get("/api/meta"),
    api.get("/api/state"),
    api.get("/api/album"),
    api.get("/api/halls"),
  ]);
  S.meta = meta;
  S.state = state;
  S.album = album;
  S.halls = halls;
}

async function refresh() {
  const [state, album, halls] = await Promise.all([
    api.get("/api/state"),
    api.get("/api/album"),
    api.get("/api/halls"),
  ]);
  S.state = state;
  S.album = album;
  S.halls = halls;

  const usable = new Set();
  for (const card of album.cards) {
    for (const id of card.instanceIds) {
      if (!card.unmanifestedIds.includes(id)) usable.add(id);
    }
  }
  S.sel = S.sel.filter((id) => usable.has(id));
  render();
}

function findCard(cardId) {
  return S.album.cards.find((c) => c.id === cardId) ?? null;
}

function shareNight(nightId) {
  const url = `${location.origin}/n/${nightId}`;
  const text = "Моя ночь в NoYume";
  const app = tg();
  if (app?.openTelegramLink) {
    app.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(
      () => toast("Ссылка на ночь скопирована", "good"),
      () => toast(url),
    );
  } else {
    toast(url);
  }
}

/* ── действия ─────────────────────────────────────────── */

async function handleAction(name, data) {
  switch (name) {
    case "tab": {
      S.tab = data.tab;
      S.filter = "all";
      render();
      $("view").scrollTop = 0;
      haptic();
      return;
    }

    case "filter": {
      S.filter = data.filter;
      render();
      return;
    }

    case "album-view": {
      S.albumView = data.view === "wallpapers" ? "wallpapers" : "cards";
      render();
      return;
    }

    case "slot-open": {
      showSlotPicker(S, S.sel);
      return;
    }

    case "slot-remove": {
      S.sel.splice(Number(data.slot), 1);
      haptic();
      render();
      return;
    }

    case "slot-pick": {
      if (S.sel.length >= 3) return;
      if (!S.sel.includes(data.instance)) S.sel.push(data.instance);
      closeLayers();
      haptic();
      render();
      return;
    }

    case "seal": {
      if (S.busy) return;
      S.busy = true;
      try {
        const res = await api.post("/api/seal");
        await refresh();
        haptic("success");
        toast(`Печать дня: +${res.gained} искр`, "good");
      } catch (err) {
        toast(err.message, "error");
      } finally {
        S.busy = false;
      }
      return;
    }

    case "publish": {
      if (S.busy) return;
      if (S.sel.length !== 3) {
        toast("В зале ровно три карточки", "error");
        return;
      }
      S.busy = true;
      try {
        const res = await api.post("/api/night", { instanceIds: S.sel });
        await refresh();
        haptic("success");
        showNightResult(S, res.night, res.gained);
      } catch (err) {
        toast(err.message, "error");
      } finally {
        S.busy = false;
      }
      return;
    }

    case "hall-seal": {
      if (S.busy) return;
      S.busy = true;
      try {
        const res = await api.post("/api/hall/seal", { hallId: data.hall });
        await refresh();
        haptic("success");
        toast(`Печать оставлена: +${res.gained}`, "good");
      } catch (err) {
        toast(err.message, "error");
      } finally {
        S.busy = false;
      }
      return;
    }

    case "open-chest": {
      if (S.busy) return;
      if (S.state.player.sparks < S.state.constants.chestSpark) {
        toast("Не хватает искр", "error");
        return;
      }
      S.busy = true;
      try {
        await api.post("/api/chest/open", { kind: "spark" });
        await refresh();
        haptic("success");
        if (S.state.pendingOffer) showOffer(S, S.state.pendingOffer);
      } catch (err) {
        toast(err.message, "error");
      } finally {
        S.busy = false;
      }
      return;
    }

    case "resume-offer": {
      if (S.state.pendingOffer) showOffer(S, S.state.pendingOffer);
      return;
    }

    case "offer-pick": {
      const offer = S.state.pendingOffer;
      if (!offer || S.busy) return;
      S.busy = true;
      try {
        const res = await api.post("/api/chest/pick", { offerId: offer.id, cardId: data.card });
        closeLayers();
        await refresh();
        haptic("success");
        if (res.converted) {
          toast(`Копий уже три — +${res.pigment} пигмента`, "good");
        } else if (res.instanceId) {
          openManifest(S, res.instanceId, res.card, () => {
            refresh().catch(() => {});
          });
        }
      } catch (err) {
        toast(err.message, "error");
      } finally {
        S.busy = false;
      }
      return;
    }

    case "card-open": {
      const card = findCard(data.card);
      if (card) showCardSheet(S, card);
      return;
    }

    case "sheet-manifest": {
      const card = S.album.cards.find((c) => c.instanceIds.includes(data.instance));
      if (!card) return;
      closeLayers();
      openManifest(S, data.instance, card, () => {
        refresh().catch(() => {});
      });
      return;
    }

    case "sheet-dismantle": {
      if (S.busy) return;
      S.busy = true;
      try {
        const res = await api.post("/api/dismantle", { instanceId: data.instance });
        closeLayers();
        await refresh();
        haptic("success");
        toast(`+${res.pigment} пигмента`, "good");
      } catch (err) {
        toast(err.message, "error");
      } finally {
        S.busy = false;
      }
      return;
    }

    case "shop-buy": {
      toast("Оплата Stars подключается через бота — витрина готова", "");
      return;
    }

    case "share-night": {
      shareNight(data.night);
      return;
    }

    case "reset": {
      if (AUTH_DEV) {
        const ok = window.confirm("Начать альбом заново? Карточки и ночь пропадут.");
        if (!ok) return;
        await api.post("/api/dev/reset");
        S.sel = [];
        await loadAll();
        render();
        toast("Альбом начат заново", "good");
      }
      return;
    }

    case "close-layers": {
      closeLayers();
      return;
    }

    default:
      return;
  }
}

let AUTH_DEV = false;

document.addEventListener("click", async (event) => {
  const el = event.target.closest("[data-act]");
  if (!el) return;
  const { act } = el.dataset;
  if (!act) return;
  event.preventDefault();
  try {
    await handleAction(act, el.dataset);
  } catch (err) {
    toast(err?.message ?? "Что-то пошло не так", "error");
  }
});

/* ── запуск ───────────────────────────────────────────── */

async function boot() {
  initTelegram();

  const publicMatch = location.pathname.match(/^\/n\/([A-Za-z0-9-]+)$/);
  try {
    if (publicMatch) {
      const [meta, night] = await Promise.all([
        api.get("/api/meta"),
        api.get(`/api/night/${publicMatch[1]}`),
      ]);
      S.meta = meta;
      $("topbar").innerHTML = `<div class="brand"><b>NoYume</b><i>永暮</i></div>`;
      $("tabs").style.display = "none";
      $("view").innerHTML = publicNightScreen(night, meta);
      return;
    }

    await loadAll();
    AUTH_DEV = S.state.authMode === "dev";
    renderChrome();
    render();
  } catch (err) {
    $("view").innerHTML = `<div class="empty">${icon("moon")}<span>${esc(
      err?.message ?? "Не удалось загрузить игру",
    )}</span></div>`;
  }
}

boot();
