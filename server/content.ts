// NoYume — контент. Всё, что можно менять без правки логики.
// Карточка = героиня + образ (кадр). Арт ищется по пути /art/<heroineId>-<n>.jpg

export type Rarity = "common" | "rare" | "epic" | "legendary" | "mythic";

export type TagId =
  | "moon"
  | "rain"
  | "vermilion"
  | "garden"
  | "ink"
  | "gold"
  | "mist"
  | "ash"
  | "tide"
  | "snow";

export interface Tag {
  title: string;
  hint: string;
}

export const TAGS: Record<TagId, Tag> = {
  moon: { title: "луна", hint: "холодный свет" },
  rain: { title: "дождь", hint: "вода в воздухе" },
  vermilion: { title: "киноварь", hint: "красное в кадре" },
  garden: { title: "сад", hint: "живое и зелёное" },
  ink: { title: "чернила", hint: "бумага и линия" },
  gold: { title: "золото", hint: "тёплый металл" },
  mist: { title: "туман", hint: "мягкий контур" },
  ash: { title: "пепел", hint: "то, что осталось" },
  tide: { title: "прилив", hint: "вода пришла" },
  snow: { title: "снег", hint: "белая тишина" },
};

export const RARITIES: Record<
  Rarity,
  { title: string; chance: number; pigment: number; order: number }
> = {
  common: { title: "Обычная", chance: 62, pigment: 8, order: 1 },
  rare: { title: "Редкая", chance: 25, pigment: 20, order: 2 },
  epic: { title: "Эпическая", chance: 10, pigment: 45, order: 3 },
  legendary: { title: "Легендарная", chance: 2.5, pigment: 90, order: 4 },
  mythic: { title: "Мифическая", chance: 0.5, pigment: 0, order: 5 },
};

export type RarityOrAbove = Rarity;

export interface Heroine {
  id: string;
  name: string;
  kanji: string;
  title: string;
  accent: string;
}

export const HEROINES: Heroine[] = [
  { id: "raiden", name: "Райдэн", kanji: "雷", title: "Сёгун грома", accent: "#a678ff" },
  { id: "yume", name: "Юмэ", kanji: "夢", title: "Перчатка", accent: "#ff5f7a" },
  { id: "fischl", name: "Фишль", kanji: "鴉", title: "Принцесса воронов", accent: "#d8ab3a" },
  { id: "sucrose", name: "Сахароза", kanji: "草", title: "Алхимик", accent: "#54d6a6" },
  { id: "arle", name: "Арлекино", kanji: "紅", title: "Слуга", accent: "#e0405e" },
  { id: "iris", name: "Ирис", kanji: "硝", title: "Полночная месса", accent: "#5b9dff" },
  { id: "yuki", name: "Юки", kanji: "雪", title: "Фонарь на улице", accent: "#a9bcd8" },
];

export interface Look {
  name: string;
  rarity: Rarity;
  tags: TagId[];
  lines: [string, string];
}

// 4 образа на каждую героиню: 28 карточек на старте.
export const LOOKS: Record<string, Look[]> = {
  raiden: [
    {
      name: "Тории в дождь",
      rarity: "common",
      tags: ["vermilion", "rain", "moon"],
      lines: [
        "Гроза идёт по ступеням, не задевая фонарей.",
        "Она стоит под воротами и считает удары — ей всегда не хватает одного.",
      ],
    },
    {
      name: "Лунная пыль",
      rarity: "common",
      tags: ["moon", "mist", "rain"],
      lines: [
        "Дождь кончился, а её одежда всё ещё светится.",
        "Она говорит, что это гром остывает.",
      ],
    },
    {
      name: "Ночная форма",
      rarity: "rare",
      tags: ["vermilion", "moon", "mist"],
      lines: [
        "В парадном одеянии она не ходит по земле.",
        "Земля просто не считает её своей.",
      ],
    },
    {
      name: "Затмение",
      rarity: "epic",
      tags: ["vermilion", "rain", "ash"],
      lines: [
        "В затмение гром молчит, и это страшнее всего.",
        "Райдэн впервые слышит собственные шаги.",
      ],
    },
  ],
  yume: [
    {
      name: "Разминка",
      rarity: "common",
      tags: ["gold", "ash", "vermilion"],
      lines: [
        "Она боксирует с собственной тенью и всегда проигрывает.",
        "Тень знает её наизусть.",
      ],
    },
    {
      name: "Красный ринг",
      rarity: "common",
      tags: ["vermilion", "gold", "rain"],
      lines: [
        "Свет прожектора падает только на неё.",
        "Она давно перестала спрашивать, кто его включает.",
      ],
    },
    {
      name: "Ночная форма",
      rarity: "rare",
      tags: ["ash", "vermilion", "moon"],
      lines: [
        "Перчатки сняты, но руки всё ещё в стойке.",
        "Бой не заканчивается — он просто уходит в темноту.",
      ],
    },
    {
      name: "Затмение",
      rarity: "epic",
      tags: ["gold", "ash", "moon"],
      lines: [
        "На пустом ринге кто-то считает до десяти.",
        "Юмэ выходит и не оборачивается, когда доходит до восьми.",
      ],
    },
  ],
  fischl: [
    {
      name: "Свеча и книга",
      rarity: "common",
      tags: ["ink", "gold", "mist"],
      lines: [
        "Она читает при свече, потому что при свете неинтересно.",
        "Ворон на её плече спит и видит те же сны.",
      ],
    },
    {
      name: "Лунная пыль",
      rarity: "common",
      tags: ["moon", "gold", "mist"],
      lines: [
        "Каждая пылинка в луче — чья-то недосказанная строка.",
        "Фишль знает об этом больше, чем говорит.",
      ],
    },
    {
      name: "Ночная форма",
      rarity: "rare",
      tags: ["ink", "moon", "rain"],
      lines: [
        "Повязка на глазу не мешает ей видеть больше остальных.",
        "Она говорит: «второй глаз смотрит внутрь».",
      ],
    },
    {
      name: "Киноварь",
      rarity: "legendary",
      tags: ["gold", "vermilion", "moon"],
      lines: [
        "В её библиотеке есть книга, которую никто не писал.",
        "На последней странице — её собственный почерк.",
      ],
    },
  ],
  sucrose: [
    {
      name: "Тихий сад",
      rarity: "common",
      tags: ["garden", "mist", "gold"],
      lines: [
        "Она разговаривает с растениями шёпотом, чтобы не разбудить соседние.",
        "Те отвечают ей только ночью.",
      ],
    },
    {
      name: "Сухие травы",
      rarity: "common",
      tags: ["garden", "ink", "ash"],
      lines: [
        "На ярлыках — имена, а не растения.",
        "Сахароза не объясняет, чьи именно.",
      ],
    },
    {
      name: "Ночная форма",
      rarity: "rare",
      tags: ["garden", "mist", "rain"],
      lines: [
        "Очки съехали, но она всё равно смотрит наверх.",
        "В теплице идёт снег, и никто не хочет это признавать.",
      ],
    },
    {
      name: "Луна в воде",
      rarity: "epic",
      tags: ["garden", "tide", "moon"],
      lines: [
        "В её колбе плавает маленькая луна.",
        "Она просит не трясти колбу и не задавать вопросов.",
      ],
    },
  ],
  arle: [
    {
      name: "Красный занавес",
      rarity: "common",
      tags: ["vermilion", "gold", "ink"],
      lines: [
        "Она сидит на ящике, будто на троне, и ждёт.",
        "Ждать она умеет лучше всех.",
      ],
    },
    {
      name: "Пепел",
      rarity: "rare",
      tags: ["ash", "vermilion", "mist"],
      lines: [
        "Белые волосы пахнут дымом, а не духами.",
        "Она говорит, что это просто пыль.",
      ],
    },
    {
      name: "Ночная форма",
      rarity: "epic",
      tags: ["vermilion", "ash", "rain"],
      lines: [
        "Костюм без единой складки — после всего, что было.",
        "Именно это и пугает.",
      ],
    },
    {
      name: "Затмение",
      rarity: "mythic",
      tags: ["vermilion", "moon", "ash"],
      lines: [
        "В затмении её тень идёт на шаг впереди.",
        "Арлекино не поправляет её. Пусть.",
      ],
    },
  ],
  iris: [
    {
      name: "Витражи",
      rarity: "common",
      tags: ["snow", "moon", "mist"],
      lines: [
        "Снег падает даже внутри собора.",
        "Никто не спрашивает, откуда в потолке дыра.",
      ],
    },
    {
      name: "Снег на плечах",
      rarity: "rare",
      tags: ["snow", "ash", "moon"],
      lines: [
        "Она не смахивает снег с плеч — так теплее.",
        "Хотя печи в соборе нет уже сорок лет.",
      ],
    },
    {
      name: "Ночная форма",
      rarity: "rare",
      tags: ["snow", "tide", "mist"],
      lines: [
        "Сидя на парапете, она считает не прихожан, а окна.",
        "Каждое окно — чей-то уход.",
      ],
    },
    {
      name: "Затмение",
      rarity: "legendary",
      tags: ["snow", "vermilion", "moon"],
      lines: [
        "Витражи гаснут все сразу, и на стекле остаётся её отражение.",
        "Ирис улыбается — наконец-то кто-то пришёл.",
      ],
    },
  ],
  yuki: [
    {
      name: "Снег в переулке",
      rarity: "common",
      tags: ["snow", "mist", "moon"],
      lines: [
        "Она оборачивается, когда её уже нет в кадре.",
        "Фотограф каждый раз не успевает.",
      ],
    },
    {
      name: "Дождь на стёклах",
      rarity: "rare",
      tags: ["snow", "rain", "tide"],
      lines: [
        "Улица мокрая, а снег сухой.",
        "Юки говорит, что так бывает только во сне.",
      ],
    },
    {
      name: "Ночная форма",
      rarity: "rare",
      tags: ["snow", "ash", "mist"],
      lines: [
        "Один фонарь на весь квартал, и он над ней.",
        "Она не уходит, пока он горит.",
      ],
    },
    {
      name: "Затмение",
      rarity: "epic",
      tags: ["snow", "moon", "vermilion"],
      lines: [
        "В снегу остаются следы, которые начинаются и заканчиваются.",
        "Юки говорит, что это она так гуляет.",
      ],
    },
  ],
};

export interface Card {
  id: string;
  index: number;
  heroine: string;
  name: string;
  rarity: Rarity;
  tags: TagId[];
  lines: [string, string];
  art: string;
}

export const CARDS: Card[] = (() => {
  const list: Card[] = [];
  let index = 0;
  for (const heroine of HEROINES) {
    const looks = LOOKS[heroine.id] ?? [];
    looks.forEach((look, i) => {
      index += 1;
      list.push({
        id: `${heroine.id}-${i + 1}`,
        index,
        heroine: heroine.id,
        name: look.name,
        rarity: look.rarity,
        tags: look.tags,
        lines: look.lines,
        art: `/art/${heroine.id}-${i + 1}.jpg`,
      });
    });
  }
  return list;
})();

export const CARD_BY_ID = new Map(CARDS.map((c) => [c.id, c]));
export const HEROINE_BY_ID = new Map(HEROINES.map((h) => [h.id, h]));

export interface Theme {
  id: string;
  title: string;
  tags: [TagId, TagId];
  line: string;
}

export const THEMES: Theme[] = [
  { id: "rain-red", title: "Дождь и красное", tags: ["rain", "vermilion"], line: "Красное в дождь не бывает случайным." },
  { id: "moon-mist", title: "Луна и туман", tags: ["moon", "mist"], line: "Свет есть, а предмета нет." },
  { id: "silence", title: "Тишина", tags: ["snow", "mist"], line: "Сегодня побеждает то, что не звучит." },
  { id: "garden-midnight", title: "Сад после полуночи", tags: ["garden", "moon"], line: "Растения открывают глаза в темноте." },
  { id: "ink-gold", title: "Чернила и золото", tags: ["ink", "gold"], line: "Самое дорогое всё ещё пишут от руки." },
  { id: "low-tide", title: "Отлив", tags: ["tide", "rain"], line: "Море отступило и оставило то, что не хотело." },
  { id: "red-night", title: "Красная ночь", tags: ["vermilion", "ash"], line: "Всё, что горело, сегодня стоит дороже." },
  { id: "gold-garden", title: "Золотой сад", tags: ["gold", "garden"], line: "Металл вырос, значит, время шло." },
  { id: "night-water", title: "Ночная вода", tags: ["tide", "moon"], line: "Луну видно и в воде. Особенно в воде." },
  { id: "stained-snow", title: "Снег на витражах", tags: ["snow", "vermilion"], line: "Белое и красное: единственная зима, которую не забывают." },
];

export interface Economy {
  startSparks: number;
  chestSpark: number;
  manifestSparks: number;
  sealSparks: number;
  hallSealSparks: number;
  hallSealLimit: number;
  nightBase: number;
  nightPerHit: number;
  nightCap: number;
  duplicateLimit: number;
  pityEpic: number;
  pityLegendary: number;
  pityMythic: number;
}

export const ECONOMY: Economy = {
  startSparks: 600,
  chestSpark: 200,
  manifestSparks: 25,
  sealSparks: 40,
  hallSealSparks: 5,
  hallSealLimit: 3,
  nightBase: 30,
  nightPerHit: 8,
  nightCap: 80,
  duplicateLimit: 3,
  pityEpic: 10,
  pityLegendary: 40,
  pityMythic: 120,
};

// Платные товары. Пока только витрина: оплата Stars подключается через бота.
export const SHOP = [
  {
    id: "pass",
    title: "Лунный пропуск",
    price: 250,
    note: "28 дней. Рамки, пигмент, место в зале и героиня луны в конце.",
    kind: "pass",
  },
  {
    id: "portrait-epic",
    title: "Портрет: эпическая",
    price: 150,
    note: "Конкретная карточка без рулетки.",
    kind: "portrait",
  },
  {
    id: "portrait-legendary",
    title: "Портрет: легендарная",
    price: 250,
    note: "Конкретная карточка без рулетки.",
    kind: "portrait",
  },
  {
    id: "portrait-mythic",
    title: "Портрет: мифическая",
    price: 400,
    note: "Одна на всю луну. Покупается уверенность, а не шанс.",
    kind: "portrait",
  },
  {
    id: "chest-stars",
    title: "Шкатулка за Stars",
    price: 75,
    note: "Тот же пул, выбор одной из трёх, та же шкала гарантий. Не больше трёх в сутки.",
    kind: "chest",
  },
  {
    id: "hall-light",
    title: "Свет зала",
    price: 50,
    note: "Виден каждому, кто откроет твою ночь.",
    kind: "cosmetic",
  },
  {
    id: "hall-frame",
    title: "Рамка ночи",
    price: 100,
    note: "Обрамление опубликованного зала и пересылаемого кадра.",
    kind: "cosmetic",
  },
];

export const HALL_AUTHORS = [
  "юки.",
  "kuro_shiro",
  "mimi",
  "Таби",
  "haru_n",
  "雪子",
  "Rin",
  "госпожа К.",
  "nagi",
  "Sora",
  "мико",
  "aiko_",
  "тихий_сад",
  "Nox",
];

export function dayKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function dayNumber(d: Date = new Date()): number {
  return Math.floor(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000,
  );
}

export function themeForDay(day: number): Theme {
  return THEMES[((day % THEMES.length) + THEMES.length) % THEMES.length];
}

// Героиня луны: одна на 28 дней. На платных шкатулках её карты выпадают чаще.
export function featuredHeroine(day: number): Heroine {
  const moon = Math.floor(day / 28);
  return HEROINES[((moon % HEROINES.length) + HEROINES.length) % HEROINES.length];
}
