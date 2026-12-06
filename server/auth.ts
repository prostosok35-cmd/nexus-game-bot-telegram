import { createHmac, timingSafeEqual } from "node:crypto";

export interface TelegramUser {
  id: string;
  name: string;
  username: string | null;
  photo: string | null;
}

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "";
export const AUTH_MODE = BOT_TOKEN ? "telegram" : "dev";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Проверка подписи initData по схеме Telegram Web Apps. */
function verifyInitData(initData: string): TelegramUser | null {
  if (!BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  params.delete("signature");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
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
 * Кто играет. В боевом режиме — только подписанный Telegram initData.
 * Без токена бота включается локальный режим: id приходит из браузера.
 */
export function identify(req: Request): TelegramUser {
  const initData = req.headers.get("x-telegram-init-data") ?? "";
  if (initData) {
    const user = verifyInitData(initData);
    if (user) return user;
    if (AUTH_MODE === "telegram") throw new Response("Неверная подпись Telegram", { status: 401 });
  }

  if (AUTH_MODE === "telegram") {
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
