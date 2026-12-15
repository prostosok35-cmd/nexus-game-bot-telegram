// Враги PvE (GDD 45: типы с разным поведением, у босса — фазы).
// Глава 1 — числа v1 из плана итерации 1; главы 2–4 и башня — итерация 3.
// У каждого врага полный набор: basic + active (+ active2 у элит и боссов).
import type { SkillDef, Stats, UnitSpec } from "../server/battle-engine";

export interface EnemyDef {
  id: string;
  name: string;
  kind: UnitSpec["kind"];
  stats: Stats;
  basic: SkillDef;
  active: SkillDef;
  active2?: SkillDef;
  active3?: SkillDef;
  phase3At?: number;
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
  // ── глава 1: Ночь, которая смотрит ───────────────────────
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

  // ── глава 2: Город фонарей ────────────────────────────────
  "e-shinobi": {
    id: "e-shinobi",
    name: "Ночной синоби",
    kind: "normal",
    stats: { hp: 1100, atk: 105, def: 55, spd: 106, crit: 6, res: 10 },
    basic: skill("e-shinobi-basic", "Скрытый клинок", "damage", 1, 0),
    active: skill("e-shinobi-active", "Тень за спиной", "damage", 1.6, 50),
  },

  "e-oni": {
    id: "e-oni",
    name: "Они у ворот",
    kind: "guard",
    stats: { hp: 1900, atk: 96, def: 95, spd: 90, crit: 0, res: 20 },
    basic: skill("e-oni-basic", "Удар дубиной", "damage", 0.9, 0),
    active: skill("e-oni-active", "Сокрушение", "damage", 1.5, 50),
  },

  "e-kitsune": {
    id: "e-kitsune",
    name: "Лисья жрица",
    kind: "support",
    stats: { hp: 1250, atk: 86, def: 50, spd: 110, crit: 0, res: 25 },
    basic: skill("e-kitsune-basic", "Лисьи огни", "damage", 0.85, 0),
    active: skill("e-kitsune-active", "Морок", "heal", 1.2, 50),
  },

  "e-miko": {
    id: "e-miko",
    name: "Хор фонарей",
    kind: "support",
    stats: { hp: 1500, atk: 92, def: 60, spd: 105, crit: 0, res: 20 },
    basic: skill("e-miko-basic", "Песня-укол", "damage", 0.8, 0),
    active: skill("e-miko-active", "Молитва фонарей", "healAll", 1.0, 50),
  },

  "e-kage": {
    id: "e-kage",
    name: "Кукольный мечник",
    kind: "elite",
    stats: { hp: 3000, atk: 150, def: 75, spd: 112, crit: 15, res: 15 },
    basic: skill("e-kage-basic", "Взмах нити", "damage", 1, 0),
    active: skill("e-kage-active", "Рассечение тени", "damage", 1.8, 50),
    active2: skill("e-kage-active2", "Танец клинков", "damage", 2.2, 75),
  },

  "e-priestess": {
    id: "e-priestess",
    name: "Кукольная жрица",
    kind: "boss",
    stats: { hp: 4800, atk: 150, def: 80, spd: 108, crit: 10, res: 20 },
    basic: skill("e-priestess-basic", "Нить марионетки", "damage", 1, 0),
    // Уникальная механика: раз в 3 хода берёт героиню под контроль (cost 75).
    active: skill("e-priestess-active", "Кукольный контроль", "charm", 0, 75),
    active2: skill("e-priestess-active2", "Пламя фонарей", "damage", 2.4, 50),
  },

  // ── глава 3: Пустоши Зет ──────────────────────────────────
  "e-runner": {
    id: "e-runner",
    name: "Уличный бегун",
    kind: "normal",
    stats: { hp: 1600, atk: 125, def: 60, spd: 115, crit: 10, res: 10 },
    basic: skill("e-runner-basic", "Резкий выпад", "damage", 1, 0),
    active: skill("e-runner-active", "Рывок", "damage", 1.6, 50),
  },

  "e-brute": {
    id: "e-brute",
    name: "Громила пустошей",
    kind: "guard",
    stats: { hp: 2600, atk: 115, def: 100, spd: 88, crit: 0, res: 20 },
    basic: skill("e-brute-basic", "Тяжёлый удар", "damage", 0.9, 0),
    active: skill("e-brute-active", "Таран", "damage", 1.5, 50),
  },

  "e-hound": {
    id: "e-hound",
    name: "Гончая пустошей",
    kind: "normal",
    stats: { hp: 1500, atk: 130, def: 55, spd: 118, crit: 12, res: 10 },
    basic: skill("e-hound-basic", "Укус", "damage", 1, 0),
    active: skill("e-hound-active", "Прыжок", "damage", 1.5, 50),
    active2: skill("e-hound-active2", "Тройной укус", "damage", 2.0, 75),
  },

  "e-doll": {
    id: "e-doll",
    name: "Кукла-механик",
    kind: "support",
    stats: { hp: 1700, atk: 105, def: 60, spd: 104, crit: 0, res: 20 },
    basic: skill("e-doll-basic", "Укол иглой", "damage", 0.8, 0),
    active: skill("e-doll-active", "Ремонт", "heal", 1.3, 50),
  },

  "e-returner": {
    id: "e-returner",
    name: "Возвращенец",
    kind: "elite",
    stats: { hp: 4200, atk: 175, def: 85, spd: 112, crit: 15, res: 15 },
    basic: skill("e-returner-basic", "Возврат", "damage", 1, 0),
    active: skill("e-returner-active", "Всплеск", "damageAll", 0.9, 50),
    active2: skill("e-returner-active2", "Двойной удар", "damage", 2.0, 75),
  },

  "e-caesar": {
    id: "e-caesar",
    name: "Цезарь пустошей",
    kind: "boss",
    stats: { hp: 6200, atk: 165, def: 100, spd: 105, crit: 10, res: 25 },
    basic: skill("e-caesar-basic", "Удар щитом", "damage", 1, 0),
    // Уникальная механика: массовый удар по всему отряду.
    active: skill("e-caesar-active", "Щитовой натиск", "damageAll", 0.9, 75),
    active2: skill("e-caesar-active2", "Королевский удар", "damage", 2.5, 50),
  },

  // ── глава 4: Бездна памяти ────────────────────────────────
  "e-shade": {
    id: "e-shade",
    name: "Тень без имени",
    kind: "normal",
    stats: { hp: 2200, atk: 145, def: 65, spd: 112, crit: 10, res: 15 },
    basic: skill("e-shade-basic", "Тень", "damage", 1, 0),
    active: skill("e-shade-active", "Порез", "damage", 1.6, 50),
  },

  "e-chain": {
    id: "e-chain",
    name: "Страж цепей",
    kind: "guard",
    stats: { hp: 3200, atk: 135, def: 105, spd: 92, crit: 0, res: 20 },
    basic: skill("e-chain-basic", "Цепь", "damage", 0.9, 0),
    // Сковывает героиню: она пропускает следующий ход.
    active: skill("e-chain-active", "Удушение", "stun", 0, 50),
  },

  "e-vessel": {
    id: "e-vessel",
    name: "Сосуд памяти",
    kind: "support",
    stats: { hp: 2400, atk: 120, def: 60, spd: 104, crit: 0, res: 20 },
    basic: skill("e-vessel-basic", "Осколок", "damage", 0.8, 0),
    active: skill("e-vessel-active", "Волна памяти", "healAll", 1.1, 50),
  },

  "e-ghost": {
    id: "e-ghost",
    name: "Вопль бездны",
    kind: "normal",
    stats: { hp: 2300, atk: 150, def: 60, spd: 120, crit: 12, res: 15 },
    basic: skill("e-ghost-basic", "Вопль", "damage", 1, 0),
    active: skill("e-ghost-active", "Удар", "damage", 1.5, 50),
    active2: skill("e-ghost-active2", "Жатва душ", "damageAll", 0.9, 75),
  },

  "e-arbiter": {
    id: "e-arbiter",
    name: "Арбитр бездны",
    kind: "elite",
    stats: { hp: 5200, atk: 200, def: 90, spd: 115, crit: 15, res: 20 },
    basic: skill("e-arbiter-basic", "Приговор", "damage", 1, 0),
    active: skill("e-arbiter-active", "Кара", "damage", 1.8, 50),
    active2: skill("e-arbiter-active2", "Чистка", "damageAll", 1.0, 75),
  },

  "e-makima": {
    id: "e-makima",
    name: "Макима, хозяйка цепей",
    kind: "boss",
    stats: { hp: 9000, atk: 185, def: 95, spd: 110, crit: 10, res: 25 },
    basic: skill("e-makima-basic", "Приказ", "damage", 1, 0),
    // Фаза 1: контроль героини раз в 3 хода.
    active: skill("e-makima-active", "Цепи контроля", "charm", 0, 75),
    // Фаза 2: тяжёлый удар.
    active2: skill("e-makima-active2", "Воля хозяйки", "damage", 2.6, 50),
    // Фаза 3: конец игры — удар по всему отряду.
    active3: skill("e-makima-active3", "Конец игры", "damageAll", 1.4, 50),
    phase3At: 0.25,
  },
};

// Спецификации юнитов из списка id с общим множителем статов (сложность, башня).
// Множатся только hp/atk/def: spd/crit/res не трогаем (числа v1 боя).
export function enemySpecsFromIds(ids: string[], statMul = 1): UnitSpec[] {
  const specs: UnitSpec[] = [];
  for (const id of ids) {
    const def: EnemyDef = ENEMY_DEFS[id];
    if (!def) throw new Error(`Враг не найден: ${id}`);
    const stats =
      statMul === 1
        ? def.stats
        : {
            ...def.stats,
            hp: Math.round(def.stats.hp * statMul),
            atk: Math.round(def.stats.atk * statMul),
            def: Math.round(def.stats.def * statMul),
          };
    specs.push({
      uid: id,
      name: def.name,
      side: "enemy",
      kind: def.kind,
      stats,
      basic: def.basic,
      active: def.active,
      active2: def.active2,
      active3: def.active3,
      phase3At: def.phase3At,
    });
  }
  return specs;
}
