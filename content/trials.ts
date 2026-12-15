// Испытания персонажей (итерация 3, задача 4.2): цепочки из 5 заданий у 12 ключевых
// героинь. Тематика = роль (GDD 33: память, логика, реакция, поиск).
import { ROLE_OF, type Role } from "./cards";
import { HEROINES } from "../server/content";

export type TrialMetric = "wins" | "winsNoLoss" | "bossWins" | "winsHard" | "towerFloors";

export interface TrialStepDef {
  title: string;
  metric: TrialMetric;
  goal: number;
  sparks: number;
}

export interface TrialDef {
  heroineId: string;
  name: string;
  role: Role;
  theme: string;
  steps: TrialStepDef[];
}

const THEME_OF: Record<Role, string> = {
  striker: "Реакция",
  sniper: "Поиск",
  guard: "Логика",
  support: "Память",
  controller: "Логика",
  summoner: "Память",
};

// 12 ключевых героинь: по две на роль (кроме снайпера и поддержки — по одной,
// и по три бойца/контролёра/призывателя).
export const TRIAL_HEROINES: string[] = [
  "raiden",
  "clorinde",
  "ellen",
  "ganyu",
  "dehya",
  "caesar",
  "sucrose",
  "arle",
  "makima",
  "fischl",
  "furina",
  "yae",
];

// Одна цепочка для любой героини: тема роли + 5 шагов с растущей наградой.
function stepsFor(theme: string): TrialStepDef[] {
  return [
    { title: `${theme}: первый бой`, metric: "wins", goal: 1, sparks: 50 },
    { title: `${theme}: без потерь`, metric: "winsNoLoss", goal: 1, sparks: 75 },
    { title: `${theme}: над боссом`, metric: "bossWins", goal: 1, sparks: 100 },
    { title: `${theme}: на сложном`, metric: "winsHard", goal: 1, sparks: 150 },
    { title: `${theme}: ступени башни`, metric: "towerFloors", goal: 3, sparks: 250 },
  ];
}

export const TRIALS: TrialDef[] = TRIAL_HEROINES.map((heroineId) => {
  const role = ROLE_OF[heroineId] ?? "striker";
  const theme = THEME_OF[role];
  const heroine = HEROINES.find((h) => h.id === heroineId);
  return {
    heroineId,
    name: heroine?.name ?? heroineId,
    role,
    theme,
    steps: stepsFor(theme),
  };
});

export function getTrial(heroineId: string): TrialDef | undefined {
  return TRIALS.find((t) => t.heroineId === heroineId);
}

// Итоговая награда цепочки (для UI и документации).
export const TRIAL_TOTAL_SPARKS = TRIALS[0].steps.reduce((sum, s) => sum + s.sparks, 0);
