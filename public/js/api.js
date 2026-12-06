const DEV_KEY = "noyume:dev-id";

export const tg = () => window.Telegram?.WebApp ?? null;

export function devPlayerId() {
  let id = localStorage.getItem(DEV_KEY);
  if (!id) {
    id = "p" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(DEV_KEY, id);
  }
  return id;
}

export function initTelegram() {
  const app = tg();
  if (!app) return false;
  app.ready();
  app.expand?.();
  app.disableVerticalSwipes?.();
  app.setHeaderColor?.("#08080f");
  app.setBackgroundColor?.("#08080f");
  return true;
}

async function request(path, options = {}) {
  const app = tg();
  const headers = { "content-type": "application/json" };
  if (app?.initData) headers["x-telegram-init-data"] = app.initData;
  else headers["x-dev-player"] = devPlayerId();

  const res = await fetch(path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || `Ошибка ${res.status}` };
  }
  if (!res.ok) throw new Error(data?.error || `Ошибка ${res.status}`);
  return data;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
};
