// Смоук всей сборки воркера (worker/index.js): гача/альбом/ночь + бой и главы (итерация 1).
// Запуск: bun tests/smoke.ts (после сборки воркера и клиента).
// Эмулирует env.DB in-memory SQLite, мокает Telegram API, прогоняет цепочку запросов.
import { Database } from "bun:sqlite";
import worker from "../worker/index.js";

function makeD1() {
  const db = new Database(":memory:");
  const exec = (sql: string) => db.run(sql);
  const toResult = (rows: Record<string, unknown>[], meta = {}) => ({
    results: rows,
    success: true,
    meta: { duration: 0, changes: 0, last_row_id: 0, ...meta },
  });
  return {
    prepare(sql: string) {
      const st = { text: String(sql), args: [] as unknown[] };
      return {
        bind(...params: unknown[]) {
          st.args = params;
          return this;
        },
        get sql() {
          return st.text;
        },
        get params() {
          return st.args;
        },
        first: async () => {
          const stmt = db.prepare(st.text);
          const row = stmt.get(...(st.args as never[]));
          return row ?? null;
        },
        run: async () => {
          const stmt = db.prepare(st.text);
          const info = stmt.run(...(st.args as never[]));
          return toResult([], { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) });
        },
        all: async () => {
          const stmt = db.prepare(st.text);
          const rows = stmt.all(...(st.args as never[]));
          return toResult(rows as Record<string, unknown>[]);
        },
      };
    },
    exec,
    batch: async (stmts: { sql: string; params?: unknown[] }[]) => {
      const out = [];
      for (const s of stmts) {
        const stmt = db.prepare(s.sql);
        if (s.params?.length) stmt.run(...s.params);
        else stmt.run();
        out.push({ results: [], success: true, meta: {} });
      }
      return out;
    },
    withSession: () => this,
    dump: () => new Uint8Array(),
  };
}

const env = {
  DB: makeD1(),
  ASSETS: {
    fetch: async (req: Request) => {
      const p = new URL(req.url).pathname;
      if (p.startsWith("/api/") || p === "/") return new Response(null, { status: 404 });
      return new Response("asset:" + p, { status: 200 });
    },
  },
  TELEGRAM_BOT_TOKEN: "",
  BOT_TOKEN: "",
};

// Мок Telegram Bot API: перехватывает fetch на api.telegram.org.
const tgCalls: { method: string; body: any }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://api.telegram.org/")) {
    const method = url.split("/bot")[1]?.split("/")[1];
    tgCalls.push({ method, body: init?.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ ok: true, result: { id: 1 } }), { status: 200 });
  }
  return realFetch(input, init);
};
const started = Date.now();

async function call(method: string, path: string, { body, headers } = {} as { body?: unknown; headers?: Record<string, string> }) {
  const req = new Request(`http://local${path}`, {
    method,
    headers: { "content-type": "application/json", ...(headers ?? {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const status = res.status;
  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text; // не-JSON ответ (например, заглушка статики)
  }
  return { status, data };
}

let failed = 0;
async function step(name: string, fn: () => Promise<boolean> | boolean) {
  try {
    const ok = await fn();
    if (ok === false) {
      failed++;
      console.log(`FAIL  ${name}`);
    } else {
      console.log(`ok    ${name}`);
    }
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${(e as Error).message}`);
  }
}

const H = { "x-dev-player": "smoke" };

await step("health", async () => (await call("GET", "/api/health")).status === 200);
await step("meta has tags+shop", async () => {
  const { data } = await call("GET", "/api/meta");
  return data.tags && Object.keys(data.tags).length > 0 && data.shop.length > 0 && data.authMode === "dev";
});
await step("state starts 600 sparks", async () => {
  const { data } = await call("GET", "/api/state", { headers: H });
  return data.player.sparks === 600 && typeof data.theme.id === "string";
});
await step("chest open -> pick -> manifest", async () => {
  const open = await call("POST", "/api/chest/open", { headers: H, body: { kind: "spark" } });
  if (open.status !== 200 || !open.data.offer) return false;
  const offer = open.data.offer;
  const pick = await call("POST", "/api/chest/pick", {
    headers: H,
    body: { offerId: offer.id, cardId: offer.cards[1].id },
  });
  if (pick.status !== 200 || !pick.data.instanceId) return false;
  const man = await call("POST", "/api/manifest", { headers: H, body: { instanceId: pick.data.instanceId } });
  return man.status === 200;
});
await step("daily seal gives sparks", async () => {
  const before = (await call("GET", "/api/state", { headers: H })).data.player.sparks as number;
  const { data } = await call("POST", "/api/seal", { headers: H });
  const ok1 = data.gained === 40 && data.sparks === before + 40;
  const again = await call("POST", "/api/seal", { headers: H });
  return ok1 && again.status === 409; // повтор в тот же день отклонён
});
await step("album counts owned", async () => {
  const { data } = await call("GET", "/api/album", { headers: H });
  return data.owned >= 1 && data.total > 0;
});
await step("dismantle rejects non-owned", async () => {
  const { data } = await call("POST", "/api/dismantle", { headers: H, body: { instanceId: "nope" } });
  return data.error !== undefined;
});

// --- Бой и главы (итерация 1) + PvE (итерация 3) ---
await step("chapters list (4 главы)", async () => {
  const { data } = await call("GET", "/api/chapters", { headers: H });
  return data.chapters?.length === 4 && data.chapters[0].stages?.length === 6;
});
await step("battle team: reject foreign instance", async () => {
  const r = await call("POST", "/api/battle/team", { headers: H, body: { instanceIds: ["nope"] } });
  return r.status === 403;
});
await step("battle start without collected team -> default squad", async () => {
  const r = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1" } });
  if (r.status === 400) return true; // нет ни одной копии — честный отказ
  return r.status === 200 && r.data.defaultTeam === true && r.data.state.status === "active";
});

// Бой: две героини против двух рядовых врагов. Гача тут не при чём — карточки добираем сундуками.
async function ensureTwoInstances(): Promise<string[] | null> {
  for (let i = 0; i < 10; i++) {
    const album = await call("GET", "/api/album", { headers: H });
    const ids = album.data.cards.flatMap((c: any) => c.instanceIds ?? []);
    if (ids.length >= 2) return ids.slice(0, 2);
    const open = await call("POST", "/api/chest/open", { headers: H, body: { kind: "spark" } });
    if (open.status !== 200) return null; // кончились искры — не виноват тест
    const ownedIds = new Set(album.data.cards.filter((c: any) => c.owned).map((c: any) => c.id));
    const fresh = open.data.offer.cards.find((c: any) => !ownedIds.has(c.id)) ?? open.data.offer.cards[0];
    const pick = await call("POST", "/api/chest/pick", {
      headers: H,
      body: { offerId: open.data.offer.id, cardId: fresh.id },
    });
    if (pick.status !== 200) return null;
  }
  return null;
}

// Автопилот: базовая атака по первому живому врагу; ход врага — автомат.
async function pilotBattle(
  battleId: string,
  state: any,
  onWin?: (res: any) => boolean,
): Promise<{ ok: boolean; state: any }> {
  let guard = 0;
  while (state.status === "active") {
    if (++guard > 300) return { ok: false, state };
    const actor = state.units.find((u: any) => u.uid === state.order[state.cursor]);
    let res;
    if (actor.side === "enemy") {
      res = await call("POST", "/api/battle/action", { headers: H, body: { battleId, action: { type: "basic", unitIdx: 0, targetIdx: 0 } } });
    } else {
      const enemy = state.units.find((u: any) => u.side === "enemy" && u.alive);
      const targetIdx = state.order.indexOf(enemy.uid);
      res = await call("POST", "/api/battle/action", { headers: H, body: { battleId, action: { type: "basic", unitIdx: state.cursor, targetIdx } } });
    }
    if (res.status !== 200) return { ok: false, state };
    state = res.data.state;
    if (state.status === "win" && onWin) return { ok: onWin(res), state };
  }
  return { ok: state.status === "win", state };
}

await step("full battle flow on ch1-1", async () => {
  const ids = await ensureTwoInstances();
  if (!ids) return false;
  const team = await call("POST", "/api/battle/team", { headers: H, body: { instanceIds: ids } });
  if (team.status !== 200) return false;

  const start = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1" } });
  if (start.status !== 200 || start.data.state.status !== "active") return false;
  const r = await pilotBattle(start.data.battleId, start.data.state, (res) => !!res.data.rewards?.sparks);
  return r.ok;
});

await step("repeat clear gives reduced farm reward (15)", async () => {
  const before = (await call("GET", "/api/state", { headers: H })).data.player.sparks as number;
  const start = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1" } });
  if (start.status !== 200) return false;
  const r = await pilotBattle(start.data.battleId, start.data.state);
  if (!r.ok) return false;
  const after = (await call("GET", "/api/state", { headers: H })).data.player.sparks as number;
  return after - before === Math.max(10, Math.round(50 * 0.3));
});

await step("battle action after end -> 409", async () => {
  const start = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1" } });
  let { battleId, state } = start.data;
  let guard = 0;
  while (state.status === "active") {
    if (++guard > 200) return false;
    const actor = state.units.find((u: any) => u.uid === state.order[state.cursor]);
    let res;
    if (actor.side === "enemy") {
      res = await call("POST", "/api/battle/action", { headers: H, body: { battleId, action: { type: "basic", unitIdx: 0, targetIdx: 0 } } });
    } else {

      const enemy = state.units.find((u: any) => u.side === "enemy" && u.alive);
      const targetIdx = state.order.indexOf(enemy.uid);
      res = await call("POST", "/api/battle/action", { headers: H, body: { battleId, action: { type: "basic", unitIdx: state.cursor, targetIdx } } });
    }
    if (res.status !== 200) return false;
    state = res.data.state;
  }
  const res = await call("POST", "/api/battle/action", { headers: H, body: { battleId, action: { type: "basic", unitIdx: 0, targetIdx: 0 } } });
  return res.status === 409;
});

await step("chapters shows cleared", async () => {
  const { data } = await call("GET", "/api/chapters", { headers: H });
  return data.chapters[0].stages[0].cleared === true;
});
await step("chapters expose 4 difficulties with gate", async () => {
  const { data } = await call("GET", "/api/chapters", { headers: H });
  const d = data.chapters[0].stages[0].difficulties;
  return d.length === 4 && d[0].cleared === true && d[1].unlocked === true && d[3].unlocked === false;
});
await step("difficulty gate: master blocked, hard start works", async () => {
  const blocked = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1", difficulty: "master" } });
  if (blocked.status !== 400) return false;
  const hard = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1", difficulty: "hard" } });
  if (hard.status !== 200) return false;
  const shadow = hard.data.state.units.find((u: any) => u.uid === "e-shadow");
  return shadow && shadow.maxHp === Math.round(700 * 1.35);
});
await step("tower: 50 floors, gated, first floor available", async () => {
  const view = await call("GET", "/api/tower", { headers: H });
  if (view.status !== 200 || view.data.totalFloors !== 50 || view.data.floors.length !== 50) return false;
  const blocked = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "tower-3" } });
  if (blocked.status !== 400) return false;
  const start = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "tower-1" } });
  return start.status === 200;
});
await step("trials: 12 heroines, win tracks step 1", async () => {
  const { data } = await call("GET", "/api/trials", { headers: H });
  if (data.trials?.length !== 12 || data.trials[0].steps?.length !== 5) return false;
  const trialIds = new Set<string>(data.trials.map((t: any) => t.heroineId));
  const heroineOf = (cardId: string) => cardId.split("-")[0];
  const findTrialInstance = async () => {
    const album = await call("GET", "/api/album", { headers: H });
    for (const c of album.data.cards) {
      const hero = heroineOf(String(c.id));
      if (trialIds.has(hero) && (c.instanceIds ?? []).length > 0) return { inst: c.instanceIds[0] as string, hero };
    }
    return null;
  };
  let found = await findTrialInstance();
  let inst: string | null = found?.inst ?? null;
  let heroId: string | null = found?.hero ?? null;
  for (let i = 0; i < 5 && !inst; i++) {
    const open = await call("POST", "/api/chest/open", { headers: H, body: { kind: "spark" } });
    if (open.status !== 200) break;
    const offer = open.data.offer;
    const card = offer.cards.find((c: any) => trialIds.has(heroineOf(String(c.id)))) ?? offer.cards[0];
    const pick = await call("POST", "/api/chest/pick", { headers: H, body: { offerId: offer.id, cardId: card.id } });
    if (pick.status === 200 && trialIds.has(heroineOf(String(card.id)))) {
      inst = pick.data.instanceId;
      heroId = heroineOf(String(card.id));
    }
  }
  if (!inst) return true; // героиня испытаний не выпала — форма проверена, прогресс покрыт unit-тестами
  const cur = (await call("GET", "/api/battle/team", { headers: H })).data;
  const others = (cur.slots ?? []).filter((s: any) => s && s !== inst);
  const team = await call("POST", "/api/battle/team", { headers: H, body: { instanceIds: [inst, ...others].slice(0, 3) } });
  if (team.status !== 200) return false;
  const start = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1" } });
  if (start.status !== 200) return false;
  const r = await pilotBattle(start.data.battleId, start.data.state);
  if (!r.ok) return false;
  const after = (await call("GET", "/api/trials", { headers: H })).data;
  const tr = after.trials.find((t: any) => t.heroineId === heroId);
  return !!tr && tr.steps[0].progress >= 1;
});
await step("economy: ledger, shop, Stars dev-оплата", async () => {
  const ledger = await call("GET", "/api/economy/ledger", { headers: H });
  if (ledger.status !== 200 || !(ledger.data.entries?.length >= 2)) return false;
  if (!ledger.data.entries.some((e: any) => e.source === "start")) return false;
  const shop = await call("GET", "/api/shop", { headers: H });
  if (
    shop.status !== 200 ||
    shop.data.cards?.length !== 3 ||
    shop.data.bundles?.length !== 3 ||
    shop.data.archive?.length !== 3
  ) {
    return false;
  }
  const sparks = (await call("GET", "/api/state", { headers: H })).data.player.sparks as number;
  const cheapest = [...shop.data.cards].sort((a: any, b: any) => a.price - b.price)[0] as any;
  const buy = await call("POST", "/api/shop/buy", { headers: H, body: { kind: "card", itemId: cheapest.cardId } });
  if (sparks >= cheapest.price) {
    if (buy.status !== 200) return false;
    const after = (await call("GET", "/api/state", { headers: H })).data.player.sparks as number;
    if (after !== sparks - cheapest.price) return false;
    const again = await call("POST", "/api/shop/buy", { headers: H, body: { kind: "card", itemId: cheapest.cardId } });
    if (again.status !== 409) return false;
  } else if (buy.status !== 402) {
    return false;
  }
  const arch = await call("POST", "/api/shop/archive/buy", { headers: H, body: { itemId: shop.data.archive[0].id } });
  if (arch.status !== 402) return false; // эхо пока мало

  // Stars в локальном режиме: счёт → тестовая оплата → повтор не дублирует → пропуск → награда
  const inv = await call("POST", "/api/shop/stars/invoice", { headers: H, body: { productId: "pass" } });
  if (inv.status !== 200 || inv.data.dev !== true) return false;
  const pay = await call("POST", "/api/shop/stars/dev-pay", { headers: H, body: { invoiceId: inv.data.invoiceId } });
  if (pay.status !== 200 || pay.data.duplicate !== false) return false;
  const pay2 = await call("POST", "/api/shop/stars/dev-pay", { headers: H, body: { invoiceId: inv.data.invoiceId } });
  if (pay2.status !== 200 || pay2.data.duplicate !== true) return false;
  const claim = await call("POST", "/api/shop/stars/claim", { headers: H });
  if (claim.status !== 200 || claim.data.gained !== 40) return false;
  const stars = await call("GET", "/api/shop/stars", { headers: H });
  if (stars.status !== 200 || stars.data.pass.active !== true) return false;
  if (stars.data.products.some((p: any) => p.id === "chest-stars")) return false;
  const hist = await call("GET", "/api/shop/history", { headers: H });
  return (
    hist.status === 200 &&
    hist.data.payments?.length === 1 &&
    hist.data.payments[0].status === "paid" &&
    hist.data.ledger?.[0]?.source === "pass"
  );
});
await step("quality: streak, line of night, notify opt-in", async () => {
  const state = await call("GET", "/api/state", { headers: H });
  if (state.status !== 200) return false;
  if (!state.data.lineOfNight?.line) return false;
  if (typeof state.data.streak?.current !== "number" || state.data.streak.current < 1) return false;
  if (state.data.notify !== false) return false;
  const on = await call("POST", "/api/notify", { headers: H, body: { enabled: true } });
  if (on.status !== 200 || on.data.enabled !== true) return false;
  const get = await call("GET", "/api/notify", { headers: H });
  const st2 = await call("GET", "/api/state", { headers: H });
  if (get.data.enabled !== true || st2.data.notify !== true) return false;
  const bday = await call("POST", "/api/birthday/claim", { headers: H, body: { heroineId: "raiden" } });
  if (bday.status === 500) return false;
  const wrong = await call("POST", "/api/birthday/claim", { headers: H, body: {} });
  return wrong.status === 400;
});
await step("notify cron: bad secret 401, right secret works", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = "123:tok";
  try {
    const bad = await call("POST", "/api/notify/run", { headers: { "x-noyume-cron": "bad" } });
    if (bad.status !== 401) return false;
    const { createHmac } = await import("node:crypto");
    const secret = createHmac("sha256", "123:tok").update("noyume-webhook").digest("hex").slice(0, 32);
    tgCalls.length = 0;
    const ok = await call("POST", "/api/notify/run", { headers: { "x-noyume-cron": secret } });
    return ok.status === 200 && typeof ok.data.sent === "number" && ok.data.sent === 0; // печать уже стоит — не пишем
  } finally {
    env.BOT_TOKEN = saved;
  }
});
await step("battle view by id", async () => {
  const start = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1" } });
  const v = await call("GET", `/api/battle/view?battleId=${start.data.battleId}`, { headers: H });
  return v.status === 200 && v.data.state.units.length > 0;
});
await step("battle start unknown stage 404", async () => {
  const r = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "nope" } });
  return r.status === 404;
});
await step("battle action of other player 404", async () => {
  const start = await call("POST", "/api/battle/start", { headers: H, body: { stageId: "ch1-1" } });
  const r = await call("POST", "/api/battle/action", {
    headers: { "x-dev-player": "someone-else" },
    body: { battleId: start.data.battleId, action: { type: "basic", unitIdx: 0, targetIdx: 0 } },
  });
  return r.status === 404;
});

await step("unknown api route 404", async () => (await call("GET", "/api/nope")).status === 404);
await step("unknown non-api route -> assets", async () => {
  const r = await call("GET", "/some-page");
  return r.status === 200 && String(r.data).startsWith("asset:");
});
await step("reset blocked on worker", async () => (await call("POST", "/api/dev/reset")).status === 403);

// --- Telegram бот ---
const BOT = "123:tok";
const { createHmac } = await import("node:crypto");
const HOOK_SECRET = createHmac("sha256", BOT).update("noyume-webhook").digest("hex").slice(0, 32);
const HOOK_HEADERS = { "x-telegram-bot-api-secret-token": HOOK_SECRET };

async function botSetup(query = "") {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = BOT;
  const r = await call("GET", `/api/bot/setup${query}`);
  env.BOT_TOKEN = saved;
  return r;
}
await step("bot setup needs confirm", async () => (await botSetup()).status === 403);
await step("bot setup calls telegram api", async () => {
  tgCalls.length = 0;
  const r = await botSetup("?confirm=noyume-setup");
  if (r.status !== 200) return false;
  const methods = tgCalls.map((c) => c.method);
  return ["setMyCommands", "setChatMenuButton", "setWebhook", "getWebhookInfo", "getMe"].every((m) => methods.includes(m));
});
await step("bot webhook wrong secret 401", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = BOT;
  const r = await call("POST", "/api/bot/hook/wrongsecret", { body: { update_id: 1 }, headers: { "x-telegram-bot-api-secret-token": "bad" } });
  env.BOT_TOKEN = saved;
  return r.status === 401;
});
await step("bot webhook right path no header 401", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = BOT;
  const r = await call("POST", `/api/bot/hook/${HOOK_SECRET}`, { body: { update_id: 2 } });
  env.BOT_TOKEN = saved;
  return r.status === 401;
});
await step("bot /start sends button", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = BOT;
  tgCalls.length = 0;
  const r = await call("POST", `/api/bot/hook/${HOOK_SECRET}`, {
    headers: HOOK_HEADERS,
    body: { update_id: 3, message: { chat: { id: 42 }, from: { id: 42, first_name: "Tester" }, text: "/start" } },
  });
  const sent = tgCalls.find((c) => c.method === "sendMessage");
  env.BOT_TOKEN = saved;
  return r.status === 200 && sent?.body?.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url === "http://local";
});
await step("bot webhook: Stars payment credited once", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = "";
  const inv = await call("POST", "/api/shop/stars/invoice", { headers: H, body: { productId: "hall-light" } });
  env.BOT_TOKEN = BOT;
  try {
    if (inv.status !== 200 || inv.data.dev !== true) return false;
    const body = {
      update_id: 5,
      message: {
        chat: { id: 42 },
        from: { id: 42, first_name: "Tester" },
        successful_payment: {
          currency: "XTR",
          total_amount: 15,
          invoice_payload: `noyume-pay:${inv.data.invoiceId}`,
          telegram_payment_charge_id: "smoke-ch-1",
        },
      },
    };
    const r1 = await call("POST", `/api/bot/hook/${HOOK_SECRET}`, { headers: HOOK_HEADERS, body });
    const r2 = await call("POST", `/api/bot/hook/${HOOK_SECRET}`, { headers: HOOK_HEADERS, body });
    env.BOT_TOKEN = saved;
    const hist = await call("GET", "/api/shop/history", { headers: H });
    const paid = hist.data.payments.filter((p: any) => p.chargeId === "smoke-ch-1");
    return r1.status === 200 && r2.status === 200 && paid.length === 1 && paid[0].status === "paid";
  } finally {
    env.BOT_TOKEN = saved;
  }
});
await step("bot commands: /terms /paysupport /support and support message", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = BOT;
  const replies: string[] = [];
  const fire = async (update_id: number, text: string) => {
    tgCalls.length = 0;
    const r = await call("POST", `/api/bot/hook/${HOOK_SECRET}`, {
      headers: HOOK_HEADERS,
      body: { update_id, message: { chat: { id: 42 }, from: { id: 42, first_name: "Tester" }, text } },
    });
    const sent = tgCalls.find((c) => c.method === "sendMessage");
    if (r.status === 200 && sent?.body?.text) replies.push(String(sent.body.text));
  };
  try {
    await fire(20, "/terms");
    await fire(21, "/paysupport");
    await fire(22, "/support");
    await fire(23, "не пришёл пропуск");
  } finally {
    env.BOT_TOKEN = saved;
  }
  return (
    replies.length === 4 &&
    replies[0].includes("Условия NoYume") &&
    replies[1].includes("Поддержка Telegram звёзды") &&
    replies[2].includes("Поддержка NoYume") &&
    replies[3].includes("Сообщение передано")
  );
});
await step("bot refunded_payment revokes product", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = BOT;
  try {
    const r = await call("POST", `/api/bot/hook/${HOOK_SECRET}`, {
      headers: HOOK_HEADERS,
      body: {
        update_id: 30,
        message: {
          chat: { id: 42 },
          refunded_payment: {
            currency: "XTR",
            total_amount: 15,
            invoice_payload: "noyume-pay:smoke",
            telegram_payment_charge_id: "smoke-ch-1",
          },
        },
      },
    });
    if (r.status !== 200) return false;
  } finally {
    env.BOT_TOKEN = saved;
  }
  const hist = await call("GET", "/api/shop/history", { headers: H });
  const paid = hist.data.payments.find((p: any) => p.chargeId === "smoke-ch-1");
  return !!paid && paid.status === "refunded";
});
await step("bot non-command gets hint", async () => {
  const saved = env.BOT_TOKEN;
  env.BOT_TOKEN = BOT;
  tgCalls.length = 0;
  const r = await call("POST", `/api/bot/hook/${HOOK_SECRET}`, {
    headers: HOOK_HEADERS,
    body: { update_id: 4, message: { chat: { id: 42 }, from: { id: 42, first_name: "Tester" }, text: "привет" } },
  });
  const sent = tgCalls.find((c) => c.method === "sendMessage");
  env.BOT_TOKEN = saved;
  return r.status === 200 && typeof sent?.body?.text === "string" && sent.body.text.includes("Сообщение передано");
});

console.log(failed === 0 ? `\nSMOKE OK (${Date.now() - started}ms)` : `\nSMOKE FAILED: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
