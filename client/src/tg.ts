// Telegram Mini Apps SDK + dev-режим (превью в браузере без Telegram).
const DEV_KEY = "noyume:dev-id";
const HOME_KEY = "noyume:home-asked";

interface TgWebApp {
  initData: string;
  ready(): void;
  expand?(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  openInvoice?(url: string, callback?: (status: string) => void): void;
  openTelegramLink?(url: string): void;
  addToHomeScreen?(): void;
  requestWriteAccess?(callback?: (granted: boolean) => void): void;
}

export function tg(): TgWebApp | null {
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp ?? null;
}

export function devPlayerId(): string {
  let id = localStorage.getItem(DEV_KEY);
  if (!id) {
    id = "p" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(DEV_KEY, id);
  }
  return id;
}

export function initTelegram(): boolean {
  const app = tg();
  if (!app) return false;
  app.ready();
  app.expand?.();
  app.disableVerticalSwipes?.();
  app.setHeaderColor?.("#08080f");
  app.setBackgroundColor?.("#08080f");
  return true;
}

// Поделиться текстом (победа, ночь, приглашение). В Telegram — через окно пересылки,
// в браузере — системный share или копирование в буфер.
export async function shareText(text: string, url?: string): Promise<"shared" | "copied" | "opened"> {
  const link = url ?? window.location.origin;
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  const app = tg();
  try {
    if (app?.openTelegramLink) {
      app.openTelegramLink(shareUrl);
      return "opened";
    }
    if (navigator.share) {
      await navigator.share({ text, url: link });
      return "shared";
    }
    await navigator.clipboard.writeText(`${text}\n${link}`);
    return "copied";
  } catch {
    return "copied";
  }
}

// Разрешение бота писать первым (нужно для вечерних напоминаний). Зовём по кнопке.
export function requestWriteAccess(): Promise<boolean> {
  return new Promise((resolve) => {
    const app = tg();
    if (!app?.requestWriteAccess) {
      resolve(false);
      return;
    }
    try {
      app.requestWriteAccess((granted) => resolve(!!granted));
    } catch {
      resolve(false);
    }
  });
}

// Иконка на домашний экран — один раз, после первой победы (Telegram Bot API 8.0+).
export function addToHomeScreenOnce(): "done" | "already" | "unsupported" {
  try {
    if (localStorage.getItem(HOME_KEY) === "1") return "already";
  } catch {
    /* ок */
  }
  const app = tg();
  if (!app?.addToHomeScreen) return "unsupported";
  try {
    app.addToHomeScreen();
    localStorage.setItem(HOME_KEY, "1");
    return "done";
  } catch {
    return "unsupported";
  }
}
