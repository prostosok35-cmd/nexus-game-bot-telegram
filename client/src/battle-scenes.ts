// Сцены и арты для боевого экрана (итерация 7).
// Ассеты временные: сгенерированы бесплатными генераторами (см. NOTEBOOK.md).
// Сцена и погода выбираются по battleId, чтобы каждый заход в бой выглядел иначе.

export type Weather = "rain" | "fog" | "embers" | "petals" | "snow" | "none";

export interface BattleScene {
  id: string;
  name: string;
  bg: string;
  weather: Weather;
}

const BG = "/art/battle/";

const SCENES: Record<string, BattleScene> = {
  alley: { id: "alley", name: "Переулок теней", bg: BG + "bg-alley.webp", weather: "fog" },
  city: { id: "city", name: "Крыши под луной", bg: BG + "bg-city.webp", weather: "rain" },
  market: { id: "market", name: "Ночной рынок фонарей", bg: BG + "bg-market.webp", weather: "petals" },
  temple: { id: "temple", name: "Храм у ворот", bg: BG + "bg-temple.webp", weather: "fog" },
  wasteland: { id: "wasteland", name: "Пустоши Зет", bg: BG + "bg-wasteland.webp", weather: "embers" },
  workshop: { id: "workshop", name: "Мастерская кукол", bg: BG + "bg-workshop.webp", weather: "none" },
  abyss: { id: "abyss", name: "Бездна памяти", bg: BG + "bg-abyss.webp", weather: "snow" },
  chainhall: { id: "chainhall", name: "Зал цепей", bg: BG + "bg-chainhall.webp", weather: "embers" },
  tower: { id: "tower", name: "Башня испытаний", bg: BG + "bg-tower.webp", weather: "petals" },
  sanctum: { id: "sanctum", name: "Святилище масок", bg: BG + "bg-sanctum.webp", weather: "petals" },
};

// Для каждого этапа — 1–2 сцены; вторая выбирается по battleId, чтобы бой не повторялся.
const STAGE_SCENES: Record<string, string[]> = {
  "ch1-1": ["alley", "city"],
  "ch1-2": ["alley", "city"],
  "ch1-3": ["city", "temple"],
  "ch1-4": ["temple", "alley"],
  "ch1-5": ["alley", "sanctum"],
  "ch1-6": ["sanctum"],
  "ch2-1": ["market", "temple"],
  "ch2-2": ["market", "alley"],
  "ch2-3": ["temple", "market"],
  "ch2-4": ["temple", "sanctum"],
  "ch2-5": ["market", "sanctum"],
  "ch2-6": ["sanctum", "temple"],
  "ch3-1": ["wasteland", "workshop"],
  "ch3-2": ["wasteland", "workshop"],
  "ch3-3": ["workshop", "wasteland"],
  "ch3-4": ["wasteland", "workshop"],
  "ch3-5": ["workshop", "wasteland"],
  "ch3-6": ["wasteland"],
  "ch4-1": ["abyss", "chainhall"],
  "ch4-2": ["chainhall", "abyss"],
  "ch4-3": ["abyss", "chainhall"],
  "ch4-4": ["abyss", "chainhall"],
  "ch4-5": ["chainhall", "abyss"],
  "ch4-6": ["chainhall"],
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const WEATHERS: Weather[] = ["rain", "fog", "embers", "petals", "snow", "none"];

export function sceneForBattle(stageId: string, battleId: string): BattleScene {
  const h = hashStr(battleId || stageId);
  let ids: string[] | undefined = STAGE_SCENES[stageId];
  if (!ids && stageId.startsWith("tower-")) {
    const floor = Number(stageId.slice("tower-".length)) || 1;
    if (floor % 10 === 0) ids = floor === 50 ? ["chainhall"] : floor === 10 || floor === 30 ? ["sanctum"] : ["wasteland"];
    else if (floor % 5 === 0) ids = ["sanctum", "tower"];
    else ids = ["tower", "sanctum"];
  }
  if (!ids) {
    const ch = Number((stageId.match(/^ch(\d)/) ?? [])[1] ?? 1);
    ids = ch === 1 ? ["alley", "city"] : ch === 2 ? ["market", "temple"] : ch === 3 ? ["wasteland", "workshop"] : ["abyss", "chainhall"];
  }
  const base = SCENES[ids[h % ids.length]] ?? SCENES.alley;
  // Погода тоже зависит от боя; у сцены есть любимая, но иногда выпадает другая.
  const weather = h % 3 === 0 ? WEATHERS[(h >> 3) % WEATHERS.length] : base.weather;
  return { ...base, weather };
}

export function stageLabel(stageId: string): string {
  const tower = stageId.match(/^tower-(\d+)$/);
  if (tower) return `Башня испытаний · этаж ${tower[1]}`;
  const ch = stageId.match(/^ch(\d+)-(\d+)$/);
  if (ch) return `Глава ${ch[1]} · этап ${ch[2]}`;
  return "Приключение";
}

// Арт врага по id; у родственных врагов общий архетип, но разные имена и оттенок.
const ENEMY_ART: Record<string, string> = {
  "e-shadow": "en-shadow",
  "e-whisper": "en-shadow",
  "e-echo": "en-shadow",
  "e-ash": "en-shadow",
  "e-shade": "en-abyss",
  "e-moth": "en-moth",
  "e-lantern": "en-lantern",
  "e-bulwark": "en-bulwark",
  "e-choir": "en-choir",
  "e-faceless": "en-faceless",
  "e-guest": "en-guest",
  "e-shinobi": "en-shinobi",
  "e-runner": "en-shinobi",
  "e-oni": "en-oni",
  "e-brute": "en-oni",
  "e-kitsune": "en-kitsune",
  "e-miko": "en-miko",
  "e-kage": "en-kage",
  "e-priestess": "en-priestess",
  "e-hound": "en-hound",
  "e-doll": "en-doll",
  "e-returner": "en-doll",
  "e-caesar": "en-caesar",
  "e-chain": "en-abyss",
  "e-vessel": "en-abyss",
  "e-ghost": "en-abyss",
  "e-arbiter": "en-arbiter",
  "e-makima": "en-makima",
};

const ENEMY_HUE: Record<string, string> = {
  "e-whisper": "hue-rotate(35deg)",
  "e-echo": "hue-rotate(-40deg)",
  "e-ash": "grayscale(0.6) brightness(1.1)",
  "e-shade": "hue-rotate(20deg)",
  "e-brute": "hue-rotate(-25deg) saturate(0.8)",
  "e-runner": "hue-rotate(160deg) brightness(0.9)",
  "e-returner": "hue-rotate(-70deg)",
  "e-chain": "hue-rotate(40deg)",
  "e-vessel": "hue-rotate(-50deg) brightness(1.1)",
  "e-ghost": "hue-rotate(80deg)",
};

export function enemyArt(enemyId: string): string {
  const key = ENEMY_ART[enemyId] ?? "en-shadow";
  return BG + key + ".webp";
}

export function enemyFilter(enemyId: string): string | undefined {
  return ENEMY_HUE[enemyId];
}

export function enemyArtKey(enemyId: string): string {
  return ENEMY_ART[enemyId] ?? "en-shadow";
}
