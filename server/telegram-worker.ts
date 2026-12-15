// Telegram Bot API для облачной версии: webhook + команда /start с кнопкой Mini App.
// Токен: env.BOT_TOKEN (запасные имена BOT_TOKEN_TELEGRAM, TELEGRAM_BOT_TOKEN).
import { createHmac, timingSafeEqual } from "node:crypto";
import type { D1Store } from "./d1-store";
import { STARS_PAYLOAD_PREFIX, handleSuccessfulPayment } from "./stars";

export interface TgUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export interface TgSuccessfulPayment {
  currency: string;
  total_amount: number;
  invoice_payload: string;
  telegram_payment_charge_id: string;
  provider_payment_charge_id?: string;
}

export interface TgPreCheckoutQuery {
  id: string;
  from?: TgUser;
  currency: string;
  total_amount: number;
  invoice_payload: string;
}

export interface TgUpdate {
  update_id: number;
  message?: { chat: { id: number }; from?: TgUser; text?: string; successful_payment?: TgSuccessfulPayment };
  callback_query?: { from: TgUser };
  pre_checkout_query?: TgPreCheckoutQuery;
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Секрет webhook: HMAC токена бота — известен только серверу, в URL не светится. */
export function webhookSecret(botToken: string): string {
  return createHmac("sha256", botToken).update("noyume-webhook").digest("hex").slice(0, 32);
}

async function callApi(botToken: string, method: string, payload: unknown): Promise<{ ok: boolean; description?: string; result?: unknown }> {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({ ok: false, description: "bad json" }))) as { ok: boolean; description?: string; result?: unknown };
  return data;
}

/** Экран приветствия: текст + кнопка «Открыть игру». */
function startPayload(chatId: number): Record<string, unknown> {
  return {
    chat_id: chatId,
    text:
      "🌙 <b>Ночной альбом</b>\n\n" +
      "Каждую ночь в городе проявляется новая тема — собирай карточки, выставляй свой зал и оставляй печати в чужих.\n\n" +
      "Твой стартовый запас: 600 искр и сундук. Жми кнопку ниже — и доброй ночи.",
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [[{ text: "🎨 Открыть игру", web_app: { url: WEB_APP_URL ?? "" } }]],
    },
  };
}

let WEB_APP_URL: string | null = null;

/** Обработка апдейта: /start, кнопка, платежи Stars. Ошибки Telegram не роняют webhook. */
export async function handleUpdate(botToken: string, update: TgUpdate, webAppUrl: string, store?: D1Store): Promise<void> {
  WEB_APP_URL = webAppUrl;

  // Оплата Stars: предпроверка счёта перед списанием.
  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    let ok = true;
    let errorMessage = "Счёт не найден или устарел";
    if (store) {
      const invoiceId = (q.invoice_payload ?? "").startsWith(STARS_PAYLOAD_PREFIX)
        ? q.invoice_payload.slice(STARS_PAYLOAD_PREFIX.length)
        : "";
      const invoice = invoiceId
        ? await store.get<{ stars: number; status: string }>("SELECT stars, status FROM stars_invoices WHERE id = ?1", invoiceId)
        : null;
      ok = !!invoice && invoice.status === "pending" && q.currency === "XTR" && q.total_amount === invoice.stars;
    }
    await callApi(
      botToken,
      "answerPreCheckoutQuery",
      ok ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: errorMessage },
    );
    return;
  }

  // Оплата Stars прошла: зачисляем один раз по charge_id.
  if (update.message?.successful_payment) {
    if (store) await handleSuccessfulPayment(store, update.message.successful_payment);
    return;
  }

  const from = update.message?.from ?? update.callback_query?.from;
  const chatId = update.message?.chat.id;
  const text = (update.message?.text ?? "").trim();

  if (chatId && (text.startsWith("/start") || text.startsWith("/game") || text === "/")) {
    await callApi(botToken, "sendMessage", startPayload(chatId));
    return;
  }
  if (chatId && from && text) {
    // Любое другое сообщение — короткая подсказка.
    await callApi(botToken, "sendMessage", {
      chat_id: chatId,
      text: "Игра открывается кнопкой в меню или командой /start 🌙",
    });
  }
}

/** Проверка секретного заголовка webhook. */
export function checkWebhookSecret(req: Request, botToken: string): boolean {
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  const want = webhookSecret(botToken);
  if (!got || got.length !== want.length) return false;
  return safeEqual(got, want);
}

/**
 * Однократная настройка бота: команда /start, кнопка меню, webhook на этот воркер.
 * Вызывается на GET /api/bot/setup (за секретным заголовком не нужен — сам ставит секрет).
 */
export async function setupBot(botToken: string, webAppUrl: string, webhookUrl: string): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const setCommands = await callApi(botToken, "setMyCommands", {
    commands: [
      { command: "start", description: "Открыть Ночной альбом" },
      { command: "game", description: "Открыть игру" },
    ],
  });
  out.setCommands = setCommands.ok ? "ok" : setCommands.description;

  const menu = await callApi(botToken, "setChatMenuButton", {
    menu_button: { type: "web_app", text: "Ночной альбом", web_app: { url: webAppUrl } },
  });
  out.menuButton = menu.ok ? "ok" : menu.description;

  const hook = await callApi(botToken, "setWebhook", {
    url: webhookUrl,
    secret_token: webhookSecret(botToken),
    allowed_updates: ["message", "callback_query", "pre_checkout_query"],
    drop_pending_updates: true,
  });
  out.webhook = hook.ok ? { url: webhookUrl } : hook.description;

  const info = await callApi(botToken, "getWebhookInfo", {});
  out.info = info.result ?? info.description;

  const me = await callApi(botToken, "getMe", {});
  out.me = me.result ?? me.description;
  return out;
}
