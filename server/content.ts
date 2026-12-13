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

export interface Series {
  id: string;
  title: string;
  accent: string;
}

export const SERIES: Series[] = [
  { id: "genshin", title: "Genshin Impact", accent: "#e7c07c" },
  { id: "hsr", title: "Honkai: Star Rail", accent: "#b06bff" },
  { id: "zzz", title: "Zenless Zone Zero", accent: "#ff4f7d" },
  { id: "anime", title: "Аниме", accent: "#5b9dff" },
];

export interface Heroine {
  id: string;
  name: string;
  kanji: string;
  title: string;
  accent: string;
  series: string;
}

export const HEROINES: Heroine[] = [
  { id: "raiden", name: "Райдэн", kanji: "雷", title: "Сёгун грома", accent: "#a678ff", series: "genshin" },
  { id: "yume", name: "Юмэ", kanji: "夢", title: "Перчатка", accent: "#ff5f7a", series: "genshin" },
  { id: "fischl", name: "Фишль", kanji: "鴉", title: "Принцесса воронов", accent: "#d8ab3a", series: "genshin" },
  { id: "sucrose", name: "Сахароза", kanji: "草", title: "Алхимик", accent: "#54d6a6", series: "genshin" },
  { id: "arle", name: "Арлекино", kanji: "紅", title: "Слуга", accent: "#e0405e", series: "genshin" },
  { id: "iris", name: "Ирис", kanji: "硝", title: "Полночная месса", accent: "#5b9dff", series: "genshin" },
  { id: "clorinde", name: "Клоринда", kanji: "剣", title: "Дуэлянтка", accent: "#6d7bff", series: "genshin" },
  { id: "dehya", name: "Дэхья", kanji: "炎", title: "Пламенная грива", accent: "#e07a3a", series: "genshin" },
  { id: "furina", name: "Фурина", kanji: "水", title: "Гидро архонт", accent: "#6ec8ff", series: "genshin" },
  { id: "ganyu", name: "Гань Юй", kanji: "麟", title: "Секретарь Юэ", accent: "#7fd0e8", series: "genshin" },
  { id: "mona", name: "Мона", kanji: "星", title: "Астролог", accent: "#7a6bff", series: "genshin" },
  { id: "skirk", name: "Скирк", kanji: "虚", title: "Бездна", accent: "#4ec8d8", series: "genshin" },
  { id: "yae", name: "Яэ Мико", kanji: "狐", title: "Гудзи", accent: "#ff7aa2", series: "genshin" },
  { id: "yelan", name: "Е Лань", kanji: "蘭", title: "Тени Ли Юэ", accent: "#3f8fce", series: "genshin" },
  { id: "blackswan", name: "Чёрный Лебедь", kanji: "鵠", title: "Мем", accent: "#c084f5", series: "hsr" },
  { id: "feixiao", name: "Фэйсяо", kanji: "飛", title: "Охотница", accent: "#7ddea0", series: "hsr" },
  { id: "astra", name: "Астра Яо", kanji: "星", title: "Голос Нью-Эриду", accent: "#ffd36e", series: "zzz" },
  { id: "caesar", name: "Цезарь", kanji: "王", title: "Король байкеров", accent: "#f0a636", series: "zzz" },
  { id: "ellen", name: "Эллен", kanji: "鮫", title: "Акула", accent: "#6ec8ff", series: "zzz" },
  { id: "evelyn", name: "Эвелин", kanji: "薔", title: "Шевалье", accent: "#e0475e", series: "zzz" },
  { id: "sunbringer", name: "Санбрингер", kanji: "陽", title: "Солнце", accent: "#ffb347", series: "zzz" },
  { id: "trigger", name: "Триггер", kanji: "狙", title: "Снайпер", accent: "#9aa4ff", series: "zzz" },
  { id: "zhuyuan", name: "Чжу Юань", kanji: "朱", title: "Капитан", accent: "#ff6b6b", series: "zzz" },
  { id: "asuna", name: "Асуна", kanji: "麻", title: "Ичиносэ", accent: "#ffd36e", series: "anime" },
  { id: "echidna", name: "Эхидна", kanji: "魔女", title: "Ведьма жадности", accent: "#efeaf7", series: "anime" },
  { id: "emilia", name: "Эмилия", kanji: "銀", title: "Полуэльф", accent: "#c9b6ff", series: "anime" },
  { id: "gura", name: "Гура", kanji: "鮫", title: "Акула", accent: "#7fd0e8", series: "anime" },
  { id: "makima", name: "Макима", kanji: "支配", title: "Контроль", accent: "#e0475e", series: "anime" },
  { id: "marin", name: "Марин", kanji: "恋", title: "Китагава", accent: "#ff7aa2", series: "anime" },
  { id: "rem", name: "Рем", kanji: "雷", title: "Они", accent: "#7aa8ff", series: "anime" },
  { id: "yoruichi", name: "Йоруити", kanji: "夜", title: "Богиня вспышки", accent: "#c084f5", series: "anime" },
];

export interface Look {
  name: string;
  rarity: Rarity;
  tags: TagId[];
  lines: [string, string];
}

// Стартовый образ каждой героини. Новые образы добавляются сюда же,
// когда выходит отдельный арт — в шкатулке, событии или архиве.
export const LOOKS: Record<string, Look[]> = {
  raiden: [{ name: "Райдэн", rarity: "epic", tags: ["vermilion", "rain", "moon"], lines: ["Гроза идёт по ступеням, не задевая фонарей.", "Она считает удары грома — ей всегда не хватает одного."] }],
  yume: [{ name: "Юмэ", rarity: "rare", tags: ["gold", "ash", "vermilion"], lines: ["Она боксирует с собственной тенью и всегда проигрывает.", "Тень знает её наизусть."] }],
  fischl: [{ name: "Фишль", rarity: "rare", tags: ["ink", "gold", "mist"], lines: ["Она читает при свече, потому что при свете неинтересно.", "Ворон на её плече спит и видит те же сны."] }],
  sucrose: [{ name: "Сахароза", rarity: "common", tags: ["garden", "mist", "gold"], lines: ["Она разговаривает с растениями шёпотом.", "Те отвечают ей только ночью."] }],
  arle: [{ name: "Арлекино", rarity: "legendary", tags: ["vermilion", "ash", "moon"], lines: ["Она сидит, будто на троне, и ждёт.", "Ждать она умеет лучше всех."] }],
  iris: [{ name: "Ирис", rarity: "epic", tags: ["snow", "moon", "mist"], lines: ["Снег падает даже внутри собора.", "Никто не спрашивает, откуда в потолке дыра."] }],
  clorinde: [{ name: "Клоринда", rarity: "epic", tags: ["ink", "moon", "gold"], lines: ["Шпага не покидает ножен без причины.", "Причину она называет только после удара."] }],
  dehya: [{ name: "Дэхья", rarity: "rare", tags: ["gold", "ash", "vermilion"], lines: ["Песок остывает к ночи, она — нет.", "Костёр горит ровно столько, сколько ей нужно."] }],
  furina: [{ name: "Фурина", rarity: "legendary", tags: ["tide", "gold", "moon"], lines: ["Занавес поднимается, даже если зала нет.", "Она кланяется воде и ждёт аплодисментов."] }],
  ganyu: [{ name: "Гань Юй", rarity: "epic", tags: ["snow", "moon", "mist"], lines: ["Она дописывает последний свиток при луне.", "Чернила замерзают раньше, чем кончается строка."] }],
  mona: [{ name: "Мона", rarity: "rare", tags: ["ink", "tide", "moon"], lines: ["Звёзды говорят охотно, если их не торопить.", "Она торопит их всё равно."] }],
  skirk: [{ name: "Скирк", rarity: "mythic", tags: ["tide", "ash", "moon"], lines: ["Бездна не отражает лицо.", "Скирк смотрит туда, где отражения нет."] }],
  yae: [{ name: "Яэ Мико", rarity: "legendary", tags: ["vermilion", "ink", "moon"], lines: ["Она знает конец истории раньше автора.", "И всё равно даёт ему дописать."] }],
  yelan: [{ name: "Е Лань", rarity: "epic", tags: ["tide", "ink", "mist"], lines: ["Нить уходит в темноту и возвращается с ответом.", "Вопрос она задаёт редко."] }],
  blackswan: [{ name: "Чёрный Лебедь", rarity: "legendary", tags: ["mist", "ink", "moon"], lines: ["Память — ткань, и она умеет её распускать.", "Чужие сны она хранит аккуратнее своих."] }],
  feixiao: [{ name: "Фэйсяо", rarity: "epic", tags: ["gold", "ash", "vermilion"], lines: ["Ветер на луках не стихает.", "Она стреляет туда, куда ветер ещё не дошёл."] }],
  astra: [{ name: "Астра Яо", rarity: "legendary", tags: ["gold", "moon", "mist"], lines: ["Город слушает её, даже когда сцена пуста.", "Нота держится дольше, чем свет."] }],
  caesar: [{ name: "Цезарь", rarity: "rare", tags: ["gold", "ash", "vermilion"], lines: ["Корона сидит криво, и это часть короны.", "Дорога кончается там, где она останавливается."] }],
  ellen: [{ name: "Эллен", rarity: "rare", tags: ["tide", "snow", "moon"], lines: ["Хвост выдаёт настроение раньше лица.", "Лицо она старается не выдавать вовсе."] }],
  evelyn: [{ name: "Эвелин", rarity: "epic", tags: ["vermilion", "gold", "ash"], lines: ["Перчатка снята только на один выстрел.", "Второго обычно не требуется."] }],
  sunbringer: [{ name: "Санбрингер", rarity: "epic", tags: ["gold", "vermilion", "moon"], lines: ["Солнце она носит с собой.", "Ночь от этого не становится короче."] }],
  trigger: [{ name: "Триггер", rarity: "rare", tags: ["ash", "mist", "moon"], lines: ["Прицел держит цель, которой ещё нет.", "Она ждёт, пока цель появится сама."] }],
  zhuyuan: [{ name: "Чжу Юань", rarity: "rare", tags: ["vermilion", "ink", "gold"], lines: ["Рапорт она пишет коротко.", "Длинным бывает только патруль."] }],
  asuna: [{ name: "Асуна", rarity: "common", tags: ["gold", "garden", "moon"], lines: ["Светлая форма не пачкается даже в пыли.", "Она всё равно отряхивает её дважды."] }],
  echidna: [{ name: "Эхидна", rarity: "legendary", tags: ["ink", "mist", "ash"], lines: ["Жадность у неё тихая и вежливая.", "Она просит совсем немного: всё."] }],
  emilia: [{ name: "Эмилия", rarity: "epic", tags: ["snow", "mist", "moon"], lines: ["Серебряные волосы держат иней даже летом.", "Она улыбается так, будто зима — это хорошо."] }],
  gura: [{ name: "Гура", rarity: "common", tags: ["tide", "gold", "moon"], lines: ["Акула в капюшоне меньше, чем кажется.", "Море за её спиной — нет."] }],
  makima: [{ name: "Макима", rarity: "mythic", tags: ["vermilion", "ink", "ash"], lines: ["Она смотрит, и разговор уже закончен.", "Собеседник узнаёт об этом последним."] }],
  marin: [{ name: "Марин", rarity: "rare", tags: ["vermilion", "gold", "garden"], lines: ["Костюм сидит идеально только один вечер.", "Этого вечера ей всегда хватает."] }],
  rem: [{ name: "Рем", rarity: "epic", tags: ["tide", "moon", "mist"], lines: ["Рог скрыт, но она помнит, чей он.", "Утро она встречает раньше всех."] }],
  yoruichi: [{ name: "Йоруити", rarity: "mythic", tags: ["gold", "ash", "moon"], lines: ["Вспышка кончается раньше, чем её замечают.", "Смеётся она уже на другом конце улицы."] }],
};

// Имя файла арта для первого образа. Новые образы получат свои файлы.
const ART_FILE: Record<string, string> = {
  raiden: "from-PixAI-2084917845742149500",
  yume: "from-PixAI-2084918234189105182",
  fischl: "from-PixAI-2084918490398470455",
  sucrose: "from-PixAI-2084920328516068201",
  arle: "from-PixAI-2084920669723801787",
  iris: "from-PixAI-2084921918439018166",
  clorinde: "clorinda",
  dehya: "dehya",
  furina: "furina",
  ganyu: "ganyu",
  mona: "mona",
  skirk: "skirk",
  yae: "yae_miko",
  yelan: "yelan",
  blackswan: "black_swan",
  feixiao: "feixiao",
  astra: "astra_yao",
  caesar: "caesar_king",
  ellen: "ellen_joe",
  evelyn: "evelyn_chevalier",
  sunbringer: "sunbringer",
  trigger: "trigger",
  zhuyuan: "zhu_yuan",
  asuna: "asuna_ichinose",
  echidna: "echidna",
  emilia: "emilia",
  gura: "gawr_gura",
  makima: "makima",
  marin: "marin_kitagawa",
  rem: "rem",
  yoruichi: "yoruichi_shihoin",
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
      const file = i === 0 ? ART_FILE[heroine.id] : `${ART_FILE[heroine.id]}-${i + 1}`;
      list.push({
        id: `${heroine.id}-${i + 1}`,
        index,
        heroine: heroine.id,
        name: look.name,
        rarity: look.rarity,
        tags: look.tags,
        lines: look.lines,
        art: `/art/${file}.jpg`,
      });
    });
  }
  return list;
})();

export interface Wallpaper {
  id: string;
  title: string;
  art: string;
}

// Обои живут отдельно от альбома: это фон, а не карточка.
export const WALLPAPERS: Wallpaper[] = [
  { id: "25970-upscaled", title: "Ночная улица", art: "/art/wallpapers/25970-upscaled.jpg" },
];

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
  duplicateLimit: 5,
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
