// Магазин (итерация 4): содержимое витрины. Цены и лимиты — в balance.ts.
// Витрина искр детерминирована днём: одна и та же дата даёт один и тот же набор.
import { CARDS, CARD_BY_ID, RARITIES, type Card, type Rarity } from "../server/content";
import {
  ARCHIVE_CARD_PRICE,
  BUNDLE_DISCOUNT,
  SHOP_CARD_PRICES,
  SHOP_DAILY_CARDS,
  STARS_PRICES,
} from "./balance";

function dayRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ShopCardOffer {
  cardId: string;
  price: number;
}

const ROTATION_RARITIES: Rarity[] = ["rare", "epic", "legendary"];

// Три фиксированные карточки дня за искры (без мифических и обычных).
export function dailyShopCards(dayNum: number): ShopCardOffer[] {
  const pool = CARDS.filter((c) => ROTATION_RARITIES.includes(c.rarity));
  const rng = dayRng(dayNum * 7919 + 101);
  const bag = [...pool];
  const out: ShopCardOffer[] = [];
  while (out.length < SHOP_DAILY_CARDS && bag.length > 0) {
    const idx = Math.floor(rng() * bag.length);
    const card = bag.splice(idx, 1)[0];
    out.push({ cardId: card.id, price: SHOP_CARD_PRICES[card.rarity] ?? 0 });
  }
  // Хотя бы одна редкая/эпическая/легендарная в день — уже гарантировано пулом.
  return out;
}

export interface BundleDef {
  id: string;
  title: string;
  subtitle: string;
  line: string;
  cards: string[];
  price: number;
  sumPrice: number;
}

function makeBundle(id: string, title: string, subtitle: string, line: string, cards: string[]): BundleDef {
  const sumPrice = cards.reduce((s, cid) => s + (SHOP_CARD_PRICES[CARD_BY_ID.get(cid)?.rarity ?? "rare"] ?? 450), 0);
  const price = Math.round((sumPrice * BUNDLE_DISCOUNT) / 10) * 10;
  return { id, title, subtitle, line, cards, price, sumPrice };
}

// Тематические наборы: известный состав, фиксированная цена, дешевле суммы.
export const BUNDLES: BundleDef[] = [
  makeBundle(
    "bundle-storm",
    "Набор «Гроза и луна»",
    "Инадзума",
    "Три взгляда одной ночи: гроза, лиса и снег.",
    ["raiden-1", "yae-1", "ganyu-1"],
  ),
  makeBundle(
    "bundle-wastes",
    "Набор «Пустоши Зет»",
    "Пустоши",
    "Пыль, скорость и акула на полной скорости.",
    ["dehya-1", "caesar-1", "ellen-1"],
  ),
  makeBundle(
    "bundle-moonlight",
    "Набор «Лунный свет»",
    "Луна",
    "Свет, который видно даже в воде.",
    ["furina-1", "iris-1", "mona-1"],
  ),
];

export interface ArchiveItem {
  id: string;
  cardId: string;
  price: number;
  line: string;
}

// Архивный магазин: редкие карточки за эхо. Эхо дают события (итерация 6),
// пока — заглушка: +1 за дневную печать.
export const ARCHIVE_ITEMS: ArchiveItem[] = [
  { id: "archive-skirk", cardId: "skirk-1", price: ARCHIVE_CARD_PRICE, line: "Бездна не отражает лицо. Скирк смотрит туда, где отражения нет." },
  { id: "archive-yoruichi", cardId: "yoruichi-1", price: ARCHIVE_CARD_PRICE, line: "Вспышка кончается раньше, чем её замечают." },
  { id: "archive-makima", cardId: "makima-1", price: ARCHIVE_CARD_PRICE, line: "Она смотрит, и разговор уже закончен." },
];

export type StarsKind = "pass" | "portrait" | "cosmetic";

export interface StarsProduct {
  id: string;
  title: string;
  description: string;
  price: number;
  kind: StarsKind;
  rarity?: Rarity;
  note: string;
}

// Товары за Stars: только заранее известное содержимое (GDD 36).
export const STARS_PRODUCTS: StarsProduct[] = [
  {
    id: "pass",
    title: "Лунный пропуск",
    description: "28 дней: ежедневно +40 искр и +1 эхо, рамка ночи в зале.",
    price: STARS_PRICES.pass,
    kind: "pass",
    note: "28 дней · каждый день +40 искр и +1 эхо",
  },
  {
    id: "portrait-epic",
    title: "Портрет: эпическая",
    description: "Конкретная эпическая карточка на выбор. Без рулетки.",
    price: STARS_PRICES["portrait-epic"],
    kind: "portrait",
    rarity: "epic",
    note: "Конкретная карточка без рулетки",
  },
  {
    id: "portrait-legendary",
    title: "Портрет: легендарная",
    description: "Конкретная легендарная карточка на выбор. Без рулетки.",
    price: STARS_PRICES["portrait-legendary"],
    kind: "portrait",
    rarity: "legendary",
    note: "Конкретная карточка без рулетки",
  },
  {
    id: "portrait-mythic",
    title: "Портрет: мифическая",
    description: "Конкретная мифическая карточка на выбор. Одна на всю луну.",
    price: STARS_PRICES["portrait-mythic"],
    kind: "portrait",
    rarity: "mythic",
    note: "Одна на всю луну · покупается уверенность, а не шанс",
  },
  {
    id: "hall-light",
    title: "Свет зала",
    description: "Тёплый свет в твоём ночном зале. Виден каждому, кто откроет ночь.",
    price: STARS_PRICES["hall-light"],
    kind: "cosmetic",
    note: "Виден каждому, кто откроет твою ночь",
  },
  {
    id: "hall-frame",
    title: "Рамка ночи",
    description: "Обрамление опубликованного зала и пересылаемого кадра. Навсегда.",
    price: STARS_PRICES["hall-frame"],
    kind: "cosmetic",
    note: "Обрамление опубликованного зала и кадра",
  },
];

export function getStarsProduct(id: string): StarsProduct | undefined {
  return STARS_PRODUCTS.find((p) => p.id === id);
}

export function starsTitleFor(product: StarsProduct, card?: Card | null): string {
  if (product.kind === "portrait" && card) return `Портрет: ${card.name}`;
  return product.title;
}

export function starsDescriptionFor(product: StarsProduct, card?: Card | null): string {
  if (product.kind === "portrait" && card) {
    const rarity = RARITIES[card.rarity]?.title ?? card.rarity;
    return `Карточка «${card.name}» (${rarity}). Гарантированно, без случайности.`;
  }
  return product.description;
}
