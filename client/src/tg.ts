// Telegram Mini Apps SDK + dev-режим (превью в браузере без Telegram).
const DEV_KEY = "noyume:dev-id";

interface TgWebApp {
  initData: string;
  ready(): void;
  expand?(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  openInvoice?(url: string, callback?: (status: string) => void): void;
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
