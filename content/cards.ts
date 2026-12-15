// Боевые карточки v2: каждый cardId получает роль и статы.
// Карточка = образ = боевая единица (вариант C, GDD 49). Пока у каждой героини
// один образ, поэтому id = cardId (1:1); новые образы получат свои defs.
import { CARDS, type Rarity } from "../server/content";

export type Role = "guard" | "striker" | "support" | "controller" | "sniper" | "summoner";

export const ROLES: Role[] = ["guard", "striker", "support", "controller", "sniper", "summoner"];

export interface CardStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  res: number;
}

export type SkillKind = "damage" | "heal" | "shield" | "taunt" | "buff" | "stun" | "charm" | "damageAll" | "healAll";

export interface CardSkill {
  id: string;
  name: string;
  kind: SkillKind;
  power: number;
  cost: number;
}

export interface CardDef {
  id: string;
  cardId: string;
  role: Role;
  stats: CardStats;
  active: CardSkill;
}

// Числа v1 (план итерации 1, «Числа v1»; правка — только через задачу баланса).
const RARITY_BASE: Record<Rarity, { hp: number; atk: number }> = {
  common: { hp: 900, atk: 90 },
  rare: { hp: 1000, atk: 100 },
  epic: { hp: 1150, atk: 115 },
  legendary: { hp: 1300, atk: 130 },
  mythic: { hp: 1500, atk: 150 },
};

const ROLE_MULT: Record<Role, { hp: number; atk: number; def: number; spd: number; crit: number; res: number }> = {
  guard: { hp: 1.4, atk: 0.7, def: 1.5, spd: 0.95, crit: 1, res: 1 },
  striker: { hp: 0.9, atk: 1.25, def: 1, spd: 1, crit: 1, res: 1 },
  support: { hp: 1.05, atk: 0.75, def: 1, spd: 1, crit: 1, res: 1 },
  controller: { hp: 1, atk: 0.85, def: 1, spd: 1.15, crit: 1, res: 1 },
  sniper: { hp: 0.95, atk: 1.1, def: 1, spd: 1, crit: 2, res: 1 },
  summoner: { hp: 1.1, atk: 0.9, def: 1, spd: 1, crit: 1, res: 1 },
};

const DEF = 50, SPD = 100, CRIT = 10, RES = 10;

export function statsFor(rarity: Rarity, role: Role): CardStats {
  const base = RARITY_BASE[rarity];
  const m = ROLE_MULT[role];
  return {
    hp: Math.round(base.hp * m.hp),
    atk: Math.round(base.atk * m.atk),
    def: Math.round(DEF * m.def),
    spd: Math.round(SPD * m.spd),
    crit: Math.round(CRIT * m.crit),
    res: Math.round(RES * m.res),
  };
}

// Роли по характеру героини (GDD 43: шесть специализаций, у карточки одна основная).
export const ROLE_OF: Record<string, Role> = {
  raiden: "striker", // Сёгун грома — мощный урон
  yume: "striker", // боксирует с тенью
  fischl: "summoner", // ворон-спутник
  sucrose: "support", // алхимик, усиливает
  arle: "controller", // Слуга — контроль
  iris: "support", // полуночная месса — исцеление
  clorinde: "striker", // дуэлянтка
  dehya: "guard", // пламенная грива — стойкость
  furina: "summoner", // занавес и водные сущности
  ganyu: "sniper", // выстрел на дистанции
  mona: "controller", // астролог — обман и замедление
  skirk: "striker", // бездна
  yae: "summoner", // лисьи огни
  yelan: "controller", // нити и метки — контроль
  blackswan: "controller", // распускает память
  feixiao: "striker", // охотница
  astra: "support", // голос, усиливает команду
  caesar: "guard", // король байкеров — стеной стоит
  ellen: "striker", // акула
  evelyn: "sniper", // выстрел с одной перчатки
  sunbringer: "guard", // носит солнце как щит
  trigger: "sniper", // снайпер
  zhuyuan: "sniper", // капитан патруля, точность
  asuna: "striker",
  echidna: "controller", // ведьма жадности
  emilia: "support", // полуэльф-целитель
  gura: "striker",
  makima: "controller", // контроль
  marin: "support",
  rem: "striker",
  yoruichi: "sniper", // богиня вспышки — скорость и точка
};

function skillFor(role: Role) {
  switch (role) {
    case "guard":
      return { name: "Стена ночи", kind: "shield", power: 1.2, cost: 50 };
    case "striker":
      return { name: "Грозовой удар", kind: "damage", power: 1.8, cost: 50 };
    case "support":
      return { name: "Лунный свет", kind: "heal", power: 1.3, cost: 50 };
    case "controller":
      return { name: "Оковы тьмы", kind: "stun", power: 0, cost: 50 };
    case "sniper":
      return { name: "Точный выстрел", kind: "damage", power: 2.2, cost: 50 };
    case "summoner":
      return { name: "Зов ночи", kind: "buff", power: 0.25, cost: 50 };
  }
}

export const CARD_DEFS: CardDef[] = CARDS.map((card) => {
  const role = ROLE_OF[card.heroine] ?? "striker";
  return {
    id: card.id,
    cardId: card.id,
    role,
    stats: statsFor(card.rarity, role),
    active: { id: `${card.id}-active`, ...skillFor(role) },
  };
});

export function getCardDef(cardId: string): CardDef | undefined {
  return CARD_DEFS.find((d) => d.cardId === cardId);
}
