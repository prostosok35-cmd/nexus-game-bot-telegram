// Враги главы 1 (GDD 45: типы с разным поведением, у босса — фазы).
// Числа v1 из плана итерации 1; правка — только через задачу баланса.
import type { SkillDef, Stats, UnitSpec } from "../server/battle-engine";

export interface EnemyDef {
  id: string;
  name: string;
  kind: UnitSpec["kind"];
  stats: Stats;
  basic: SkillDef;
  active: SkillDef;
  active2?: SkillDef;
}

function skill(id: string, name: string, kind: SkillDef["kind"], power: number, cost: number): SkillDef {
  return { id, name, kind, power, cost };
}

const NORMAL = { hp: 700, atk: 85, def: 50, spd: 100, crit: 5, res: 10 };
const NORMAL_STRONG = { hp: 850, atk: 90, def: 55, spd: 100, crit: 5, res: 10 };
const NORMAL_TOUGH = { hp: 950, atk: 95, def: 55, spd: 100, crit: 5, res: 10 };

function normal(id: string, name: string, stats: typeof NORMAL): EnemyDef {
  return {
    id,
    name,
    kind: "normal",
    stats,
    basic: skill(`${id}-basic`, "Удар тьмы", "damage", 1, 0),
    active: skill(`${id}-active`, "Рывок", "damage", 1.5, 50),
  };
}

export const ENEMY_DEFS: Record<string, EnemyDef> = {
  "e-shadow": normal("e-shadow", "Тень переулка", NORMAL),
  "e-whisper": normal("e-whisper", "Шёпот", NORMAL),
  "e-echo": normal("e-echo", "Эхо", NORMAL_STRONG),
  "e-moth": normal("e-moth", "Мотылёк", NORMAL_STRONG),
  "e-lantern": normal("e-lantern", "Фонарщик", NORMAL_TOUGH),
  "e-ash": normal("e-ash", "Пепел", NORMAL_TOUGH),

  "e-bulwark": {
    id: "e-bulwark",
    name: "Страж витража",
    kind: "guard",
    stats: { hp: 1400, atk: 70, def: 90, spd: 90, crit: 0, res: 25 },
    basic: skill("e-bulwark-basic", "Щит-выпад", "damage", 0.8, 0),
    active: skill("e-bulwark-active", "Стена", "shield", 1.2, 50),
  },

  "e-choir": {
    id: "e-choir",
    name: "Хор без голоса",
    kind: "support",
    stats: { hp: 900, atk: 60, def: 50, spd: 105, crit: 0, res: 20 },
    basic: skill("e-choir-basic", "Дисгармония", "damage", 0.8, 0),
    active: skill("e-choir-active", "Гимн тьмы", "heal", 1.2, 50),
  },

  "e-faceless": {
    id: "e-faceless",
    name: "Элитный силуэт",
    kind: "elite",
    stats: { hp: 2200, atk: 130, def: 70, spd: 110, crit: 15, res: 15 },
    basic: skill("e-faceless-basic", "Клинок без лица", "damage", 1, 0),
    active: skill("e-faceless-active", "Отсечение", "damage", 1.8, 50),
  },

  "e-guest": {
    id: "e-guest",
    name: "Гость без лица",
    kind: "boss",
    stats: { hp: 3200, atk: 135, def: 75, spd: 108, crit: 10, res: 20 },
    basic: skill("e-guest-basic", "Приглашение", "damage", 1, 0),
    active: skill("e-guest-active", "Танец масок", "damage", 1.6, 50),
    active2: skill("e-guest-active2", "Последний кадр", "damage", 2.4, 50),
  },
};
