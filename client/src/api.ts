// API-клиент: тот же контракт, что был у старого ванильного фронта.
import { devPlayerId, tg } from "./tg";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const app = tg();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (app?.initData) headers["x-telegram-init-data"] = app.initData;
  else headers["x-dev-player"] = devPlayerId();

  const res = await fetch(path, { ...options, headers: { ...headers, ...(options.headers as Record<string, string>) } });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || `Ошибка ${res.status}` };
  }
  if (!res.ok) {
    const err = data as { error?: string } | null;
    throw new Error(err?.error || `Ошибка ${res.status}`);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
};
