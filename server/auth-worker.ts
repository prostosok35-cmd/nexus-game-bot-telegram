// Авторизация для облачной версии. Проверка подписи initData по схеме Telegram Web Apps.
// Токен бота приходит из секрета окружения (env.BOT_TOKEN, запасное имя TELEGRAM_BOT_TOKEN).
import { createHmac, timingSafeEqual } from "node:crypto";

export interface TelegramUser {
  id: string;
  name: string;
  username: string | null;
  photo: string | null;
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function verifyInitData(initData: string, botToken: string): TelegramUser | null {
  if (!botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  // Из data-check-string исключается ТОЛЬКО hash. Поле signature (появилось в
  // Bot API 7.10) остаётся — иначе подпись не сходится (проверено на практике).
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computed = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  if (!safeEqual(computed, hash)) return null;

  const authDate = Number(params.get("auth_date") ?? 0);
  if (authDate && Date.now() / 1000 - authDate > 86_400) return null;

  try {
    const user = JSON.parse(params.get("user") ?? "null");
    if (!user?.id) return null;
    return {
      id: `tg:${user.id}`,
      name: [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username || "Гость",
      username: user.username ?? null,
      photo: user.photo_url ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Кто играет. С секретом бота — только подписанный Telegram initData.
 * Без секрета включается открытый режим: id приходит из заголовка браузера.
 */
export function identify(req: Request, botToken: string): TelegramUser {
  const token = botToken.trim();
  const authMode = token ? "telegram" : "dev";
  const initData = req.headers.get("x-telegram-init-data") ?? "";
  if (initData) {
    const user = verifyInitData(initData.trim(), token);
    if (user) return user;
    if (authMode === "telegram") throw new Response("Неверная подпись Telegram", { status: 401 });
  }

  if (authMode === "telegram") {
    throw new Response("Нужен вход через Telegram", { status: 401 });
  }

  const devId = (req.headers.get("x-dev-player") ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
  const name = (req.headers.get("x-dev-name") ?? "").slice(0, 40) || "Ночной гость";
  return {
    id: `dev:${devId || "local"}`,
    name,
    username: null,
    photo: null,
  };
}
