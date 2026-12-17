// Облачная точка входа NoYume для Freebuff Sites (Cloudflare Workers).
// API идёт через D1 (env.DB), статика раздаётся платформой из public/.
import { identify } from "./auth-worker";
import { dayKey } from "./content";
import * as G from "./game-worker";
import * as B from "./battle-worker";
import * as P from "./progression";
import * as Q from "./quests";
import * as A from "./achievements";
import * as M from "./memory-game";
import * as T from "./trials";
import * as SH from "./shop";
import * as ST from "./stars";
import * as E from "./economy";
import { D1Store } from "./d1-store";
import { checkCronSecret, checkWebhookSecret, handleUpdate, setupBot, webhookSecret } from "./telegram-worker";
import * as NT from "./notify";
import * as V from "./voices";
import * as BD from "./bonds";
import * as PR from "./profile";
import * as LB from "./leaderboards";
import * as EV from "./events";

export interface Env {
  DB: D1Database;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  BOT_TOKEN?: string;
  BOT_TOKEN_TELEGRAM?: string;
  TELEGRAM_BOT_TOKEN?: string;
  NOTIFY_CRON_SECRET?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export default {
  // Если у платформы появится cron-триггер, этот обработчик отправит вечерние напоминания.
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const botToken = env.BOT_TOKEN ?? env.BOT_TOKEN_TELEGRAM ?? env.TELEGRAM_BOT_TOKEN ?? "";
    if (!botToken) return;
    const store = new D1Store(env.DB);
    const origin = (env as unknown as { APP_URL?: string }).APP_URL ?? "";
    if (origin) await NT.runEveningNotify(store, botToken, origin);
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method.toUpperCase();
    const store = new D1Store(env.DB);
    const botToken = env.BOT_TOKEN ?? env.BOT_TOKEN_TELEGRAM ?? env.TELEGRAM_BOT_TOKEN ?? "";
    const authMode = botToken ? "telegram" : "dev";

    // Сначала статика: если файл есть в public/, платформа отдаст его.
    if (method === "GET" || method === "HEAD") {
      const asset = await env.ASSETS.fetch(req);
      if (asset.status !== 404) return asset;
    }

    try {
      if (path === "/api/health") {
        return json({ ok: true, auth: authMode, time: Date.now() });
      }

      // --- Telegram бот ---
      if (path === "/api/bot/setup" && method === "GET" && botToken) {
        // Лёгкий заслон от сканеров: настройка всегда пишет только наш URL,
        // но лишние вызовы Telegram API ни к чему.
        if (url.searchParams.get("confirm") !== "noyume-setup") {
          return json({ error: "Нужен ?confirm=noyume-setup" }, 403);
        }
        const base = new URL(req.url).origin;
        const result = await setupBot(botToken, base, `${base}/api/bot/hook/${webhookSecret(botToken)}`);
        return json(result);
      }

      if (path.startsWith("/api/bot/hook/") && method === "POST" && botToken) {
        if (!checkWebhookSecret(req, botToken)) return json({ error: "Плохой секрет webhook" }, 401);
        const update = await readJson<import("./telegram-worker").TgUpdate>(req);
        await handleUpdate(botToken, update, new URL(req.url).origin, store);
        return json({ ok: true });
      }

      if (path === "/api/meta" && method === "GET") {
        return json(G.metaView(authMode));
      }

      // Публичная ночь — по ссылке из пересылки, без входа.
      if (path.startsWith("/api/night/") && method === "GET") {
        let nightId = path.slice("/api/night/".length);
        try {
          nightId = decodeURIComponent(nightId);
        } catch {
          return json({ error: "Плохой id" }, 400);
        }
        const night = await G.nightById(store, nightId);
        if (!night) return json({ error: "Ночь не найдена" }, 404);
        return json(night);
      }

      // Публичный профиль (витрина и main) — для шеринга, без входа и без личных балансов.
      if (path.startsWith("/api/profile/") && method === "GET") {
        let id = path.slice("/api/profile/".length);
        try {
          id = decodeURIComponent(id);
        } catch {
          return json({ error: "Плохой id" }, 400);
        }
        const profile = await PR.publicProfile(store, id);
        if (!profile) return json({ error: "Профиль не найден" }, 404);
        return json(profile);
      }

      // Вечерние напоминания: запускает внешний таймер (GitHub Actions) с секретом в заголовке.
      if (path === "/api/notify/run" && method === "POST") {
        if (!botToken) return json({ error: "Бот не настроен" }, 400);
        const got = req.headers.get("x-noyume-cron") ?? "";
        if (!checkCronSecret(got, botToken, env.NOTIFY_CRON_SECRET ?? "")) return json({ error: "Плохой секрет" }, 401);
        return json(await NT.runEveningNotify(store, botToken, url.origin));
      }

      const user = identify(req, botToken);
      const player = await G.ensurePlayer(store, user.id, {
        name: user.name,
        username: user.username,
        photo: user.photo,
      });

      if (path === "/api/state" && method === "GET") return json(await G.stateView(store, player, authMode));
      if (path === "/api/profile" && method === "GET") return json(await PR.profileView(store, player.id));
      if (path === "/api/profile" && method === "POST") {
        const body = await readJson<{ mainCardId?: string | null; showcase?: string[] }>(req);
        // Передаём тело как есть: если поле не пришло, saveProfile сохраняет прежнее значение.
        return json(await PR.saveProfile(store, player.id, body));
      }
      if (path === "/api/bonds" && method === "GET") return json(await BD.bondsView(store, player.id));
      if (path === "/api/bonds/open" && method === "POST") {
        const body = await readJson<{ heroineId?: string; chapter?: number }>(req);
        if (!body.heroineId) return json({ error: "Нужен heroineId" }, 400);
        return json(await BD.openBond(store, player.id, body.heroineId, Number(body.chapter ?? 1)));
      }
      if (path === "/api/leaderboards" && method === "GET") return json(await LB.leaderboardsView(store, player.id));
      if (path === "/api/events" && method === "GET") return json(await EV.eventsView(store, player.id));
      if (path === "/api/events/claim" && method === "POST") {
        const body = await readJson<{ goalId?: string }>(req);
        if (!body.goalId) return json({ error: "Нужен goalId" }, 400);
        return json(await EV.claimEventGoal(store, player.id, body.goalId));
      }
      if (path === "/api/notify" && method === "GET") return json({ enabled: await NT.notifyEnabled(store, player.id) });
      if (path === "/api/notify" && method === "POST") {
        const body = await readJson<{ enabled?: boolean }>(req);
        return json(await NT.setNotify(store, player.id, !!body.enabled));
      }
      if (path === "/api/birthday/claim" && method === "POST") {
        const body = await readJson<{ heroineId?: string }>(req);
        if (!body.heroineId) return json({ error: "Нужен heroineId" }, 400);
        return json(await V.claimBirthday(store, player.id, body.heroineId));
      }

      // --- Бой и главы (итерация 1) ---
      if (path === "/api/battle/team" && method === "GET") return json(await B.getTeam(store, player.id));
      if (path === "/api/battle/team" && method === "POST") {
        const body = await readJson<{ instanceIds?: string[] }>(req);
        return json(await B.setTeam(store, player.id, body.instanceIds ?? []));
      }
      if (path === "/api/chapters" && method === "GET") return json(await B.chaptersView(store, player.id));
      if (path === "/api/tower" && method === "GET") return json(await B.towerView(store, player.id));
      if (path === "/api/trials" && method === "GET") return json(await T.trialsView(store, player.id));
      if (path === "/api/shop" && method === "GET") return json(await SH.shopView(store, player.id));
      if (path === "/api/shop/buy" && method === "POST") {
        const body = await readJson<{ kind?: string; itemId?: string }>(req);
        return json(await SH.buySparkItem(store, player.id, body.kind ?? "", body.itemId ?? ""));
      }
      if (path === "/api/shop/archive/buy" && method === "POST") {
        const body = await readJson<{ itemId?: string }>(req);
        return json(await SH.buyArchiveItem(store, player.id, body.itemId ?? ""));
      }
      if (path === "/api/economy/ledger" && method === "GET") {
        return json(await E.ledgerView(store, player.id, Number(url.searchParams.get("limit") ?? 50)));
      }
      if (path === "/api/shop/history" && method === "GET") {
        return json({
          ledger: (await E.ledgerView(store, player.id, 50)).entries,
          payments: await ST.starsPaymentsView(store, player.id),
        });
      }
      if (path === "/api/shop/stars" && method === "GET") return json(await ST.starsView(store, player.id));
      if (path === "/api/shop/stars/invoice" && method === "POST") {
        const body = await readJson<{ productId?: string; cardId?: string }>(req);
        if (authMode === "dev") {
          return json(await ST.createDevInvoice(store, player.id, body.productId ?? "", body.cardId ?? ""));
        }
        return json(await ST.createStarsInvoice(store, player.id, body.productId ?? "", body.cardId ?? "", botToken));
      }
      if (path === "/api/shop/stars/dev-pay" && method === "POST") {
        if (authMode !== "dev") return json({ error: "Только в локальном режиме" }, 403);
        const body = await readJson<{ invoiceId?: string }>(req);
        return json(await ST.devPay(store, player.id, body.invoiceId ?? ""));
      }
      if (path === "/api/shop/stars/claim" && method === "POST") return json(await ST.claimPassDaily(store, player.id));
      if (path === "/api/trials/claim" && method === "POST") {
        const body = await readJson<{ heroineId?: string; step?: number }>(req);
        if (!body.heroineId || !body.step) return json({ error: "Нужны heroineId и step" }, 400);
        return json(await T.claimTrial(store, player.id, body.heroineId, Number(body.step)));
      }
      if (path === "/api/synergies" && method === "GET") return json(await B.synergiesView(store, player.id));
      if (path === "/api/battle/start" && method === "POST") {
        const body = await readJson<{ stageId?: string; difficulty?: string }>(req);
        if (!body.stageId) return json({ error: "Нужен stageId" }, 400);
        return json(await B.startBattleApi(store, player.id, body.stageId, body.difficulty ?? "normal"));
      }
      if (path === "/api/battle/action" && method === "POST") {
        const body = await readJson<{ battleId?: string; action?: { type?: string; unitIdx?: number; targetIdx?: number } }>(req);
        if (!body.battleId || !body.action) return json({ error: "Нужны battleId и action" }, 400);
        const type = body.action.type === "ability" ? "ability" as const : "basic" as const;
        return json(
          await B.battleAction(store, player.id, body.battleId, {
            type,
            unitIdx: Number(body.action.unitIdx ?? 0),
            targetIdx: Number(body.action.targetIdx ?? 0),
          }),
        );
      }
      if (path === "/api/battle/turn" && method === "POST") {
        const body = await readJson<{ battleId?: string; action?: { type?: string; unitIdx?: number; targetIdx?: number } }>(req);
        if (!body.battleId || !body.action) return json({ error: "Нужны battleId и action" }, 400);
        const type = body.action.type === "ability" ? "ability" as const : "basic" as const;
        return json(
          await B.battleTurn(store, player.id, body.battleId, {
            type,
            unitIdx: Number(body.action.unitIdx ?? 0),
            targetIdx: Number(body.action.targetIdx ?? 0),
          }),
        );
      }
      if (path === "/api/battle/view" && method === "GET") {
        const battleId = url.searchParams.get("battleId") ?? "";
        if (!battleId) return json({ error: "Нужен battleId" }, 400);
        return json(await B.battleView(store, player.id, battleId));
      }
      if (path === "/api/album" && method === "GET") return json(await G.albumView(store, player.id));
      if (path === "/api/halls" && method === "GET") return json(await G.hallsView(store, player.id, dayKey()));

      if (path === "/api/seal" && method === "POST") return json(await G.dailySeal(store, player));

      if (path === "/api/chest/open" && method === "POST") {
        const body = await readJson<{ kind?: string }>(req);
        const kind = body.kind === "stars" ? "stars" : "spark";
        return json(await G.openChest(store, player, kind, authMode));
      }

      if (path === "/api/chest/pick" && method === "POST") {
        const body = await readJson<{ offerId?: string; cardId?: string }>(req);
        if (!body.offerId || !body.cardId) return json({ error: "Нужны offerId и cardId" }, 400);
        return json(await G.pickFromOffer(store, player, body.offerId, body.cardId));
      }

      if (path === "/api/manifest" && method === "POST") {
        const body = await readJson<{ instanceId?: string }>(req);
        if (!body.instanceId) return json({ error: "Нужен instanceId" }, 400);
        return json(await G.manifestCard(store, player, body.instanceId));
      }

      if (path === "/api/night" && method === "POST") {
        const body = await readJson<{ instanceIds?: string[] }>(req);
        return json(await G.publishNight(store, player, body.instanceIds ?? []));
      }

      if (path === "/api/hall/seal" && method === "POST") {
        const body = await readJson<{ hallId?: string }>(req);
        if (!body.hallId) return json({ error: "Нужен hallId" }, 400);
        return json(await G.sealHall(store, player, body.hallId, dayKey()));
      }

      if (path === "/api/dismantle" && method === "POST") {
        const body = await readJson<{ instanceId?: string }>(req);
        if (!body.instanceId) return json({ error: "Нужен instanceId" }, 400);
        return json(await G.dismantle(store, player, body.instanceId));
      }

      if (path === "/api/cards/merge" && method === "POST") {
        const body = await readJson<{ cardId?: string }>(req);
        if (!body.cardId) return json({ error: "Нужен cardId" }, 400);
        const result = await P.mergeCard(store, player.id, body.cardId);
        await A.achievementEvent(store, player.id, "merge");
        return json(result);
      }

      if (path === "/api/cards/progress" && method === "GET") {
        return json(await P.progressListView(store, player.id));
      }

      if (path === "/api/quests" && method === "GET") return json(await Q.questsView(store, player.id));
      if (path === "/api/quests/claim" && method === "POST") {
        const body = await readJson<{ questId?: string }>(req);
        if (!body.questId) return json({ error: "Нужен questId" }, 400);
        return json(await Q.claimQuest(store, player.id, body.questId));
      }

      if (path === "/api/achievements" && method === "GET") return json(await A.achievementsView(store, player.id));
      if (path === "/api/achievements/claim" && method === "POST") {
        const body = await readJson<{ id?: string }>(req);
        if (!body.id) return json({ error: "Нужен id" }, 400);
        return json(await A.claimAchievement(store, player.id, body.id));
      }

      if (path === "/api/memory/start" && method === "POST") return json(await M.memoryStart(store, player.id));
      if (path === "/api/memory/finish" && method === "POST") {
        const body = await readJson<{ gameNo?: number; seq?: unknown }>(req);
        if (!body.gameNo) return json({ error: "Нужен gameNo" }, 400);
        return json(await M.memoryFinish(store, player.id, body.gameNo, body.seq));
      }

      if (path === "/api/dev/reset" && method === "POST") {
        if (authMode === "telegram") return json({ error: "Только в локальном режиме" }, 403);
        return json({ error: "На облаке сброс недоступен" }, 403);
      }

      // Всё остальное — 404 (JSON для API, текст для прочих путей).
      if (path.startsWith("/api/")) return json({ error: "Не найдено" }, 404);
      return new Response("Страница не найдена", { status: 404 });
    } catch (err) {
      if (err instanceof Response) return err;
      if (err instanceof G.ApiError) return json({ error: err.message }, err.status);
      const status = (err as { status?: number } | null)?.status;
      if (typeof status === "number" && status >= 400 && status < 500 && err instanceof Error) {
        return json({ error: err.message }, status);
      }
      console.error("[api]", method, path, err);
      return json({ error: "Внутренняя ошибка" }, 500);
    }
  },
};
