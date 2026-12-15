// Симуляция экономики (итерация 4, задача 4.4): 30 дней жизни игрока —
// приток искр, отток, накопление. Проверяет, что активный игрок не копит
// бесконечно (витрина и шкатулки съедают доход), а Stars-пропуск не обгоняет игру.
// Запуск: bun run tests/sim-economy.ts
import { CARDS, ECONOMY } from "../server/content";
import {
  DAILY_QUESTS,
  DIFFICULTIES,
  ECHO_PER_SEAL,
  PASS_DAILY_ECHO,
  PASS_DAILY_SPARKS,
  PASS_DURATION_DAYS,
  REPEAT_REWARD_MIN,
  REPEAT_REWARD_MUL,
  SHOP_CARD_PRICES,
  SHOP_DAILY_CARDS,
} from "../content/balance";
import { dailyShopCards, STARS_PRODUCTS, BUNDLES } from "../content/shop";
import { CHAPTER_REWARDS } from "../content/balance";
import { towerFloorReward, towerCheckpointBonus, TOWER_FLOORS } from "../content/balance";
import { TRIALS } from "../content/trials";
import { ACHIEVEMENTS } from "../content/balance";

const DAYS = 30;

// Средние доходы дня (по правилам игры, не «на глаз»):
// печать 40, ночной зал ~50 (2–3 совпадения тегов), задания 160 (все 5 без шкатулки),
// память 3 игры × 30, фарм 5 повторов ch4-1 (110 × 0.3 = 33).
const NIGHT_AVG = 50;
const MEMORY_AVG = 30; // 3 игры по ~4–6 лун
const MEMORY_GAMES = 3;
const QUESTS_SPARKS = DAILY_QUESTS.reduce((s, q) => s + q.sparks, 0);
const FARM_STAGE_REWARD = CHAPTER_REWARDS[4][0];
const FARM_REPEAT = Math.max(REPEAT_REWARD_MIN, Math.round(FARM_STAGE_REWARD * REPEAT_REWARD_MUL));
const FARM_LIMIT = 5;
const FARM_DAILY = FARM_REPEAT * FARM_LIMIT;

// Средняя цена карточки витрины за 30 дней (по детерминированной ротации).
function avgShopCardPrice(days = DAYS): number {
  let sum = 0;
  let n = 0;
  for (let d = 20700; d < 20700 + days; d++) {
    for (const o of dailyShopCards(d)) {
      sum += o.price;
      n += 1;
    }
  }
  return Math.round(sum / n);
}
const SHOP_CARD_AVG = avgShopCardPrice();

const RARITY_COUNTS: Record<string, number> = {};
for (const c of CARDS) RARITY_COUNTS[c.rarity] = (RARITY_COUNTS[c.rarity] ?? 0) + 1;

const oneTime = {
  chapters: [2, 3, 4].reduce((s, ch) => s + CHAPTER_REWARDS[ch].reduce((a, b) => a + b, 0), 0),
  tower:
    Array.from({ length: TOWER_FLOORS }, (_, i) => towerFloorReward(i + 1) + towerCheckpointBonus(i + 1)).reduce(
      (a, b) => a + b,
      0,
    ),
  trials: TRIALS.reduce((s, t) => s + t.steps.reduce((a, st) => a + st.sparks, 0), 0),
  achievements: ACHIEVEMENTS.reduce((s, a) => s + a.sparks, 0),
};
const ONE_TIME_TOTAL = oneTime.chapters + oneTime.tower + oneTime.trials + oneTime.achievements;

interface Result {
  income: number;
  spent: number;
  end: number;
  breakdown: Record<string, number>;
}

// Казуальный: печать + ночь + 2 задания, без шкатулок, фарма и памяти.
// Активный: всё дневное, 1 шкатулка в день, витрина искр: покупает самую дешёвую
// доступную карточку дня; если накопилось на набор — берёт набор.
function simulate(profile: "casual" | "active"): Result {
  let balance = ECONOMY.startSparks;
  const breakdown: Record<string, number> = {};
  const add = (name: string, v: number) => {
    breakdown[name] = (breakdown[name] ?? 0) + v;
    balance += v;
  };
  let income = 0;
  let spent = 0;
  const earn = (name: string, v: number) => {
    add(name, v);
    income += v;
  };
  const pay = (name: string, v: number) => {
    add(name, -v);
    spent += v;
  };

  for (let d = 0; d < DAYS; d++) {
    earn("печать", ECONOMY.sealSparks);
    earn("ночь", profile === "casual" ? NIGHT_AVG : 60);
    earn("задания", profile === "casual" ? 80 : QUESTS_SPARKS);
    if (profile === "active") {
      earn("память", MEMORY_AVG * MEMORY_GAMES);
      earn("фарм повторов", FARM_DAILY);
    }
    // Разовые награды: в первые дни активный игрок проходит главы/башню/испытания.
    if (profile === "active" && d < 15) {
      earn("главы 2–4", oneTime.chapters / 15);
      earn("башня", oneTime.tower / 15);
      earn("испытания", oneTime.trials / 20);
      earn("достижения", oneTime.achievements / 15);
    }
    if (profile === "active") {
      if (balance >= ECONOMY.chestSpark) pay("шкатулки", ECONOMY.chestSpark);
      // Витрина: одна покупка дня, если хватает; набор — когда накоплено с запасом.
      const offers = dailyShopCards(20700 + d).sort((a, b) => a.price - b.price);
      const bundle = BUNDLES[d % BUNDLES.length];
      if (balance >= bundle.price + ECONOMY.chestSpark) pay(`набор ${bundle.id}`, bundle.price);
      else if (offers[0] && balance >= offers[0].price + ECONOMY.chestSpark / 2) pay("витрина искр", offers[0].price);
    }
  }
  return { income, spent, end: balance, breakdown };
}

const casual = simulate("casual");
const active = simulate("active");
const starsPass = PASS_DAILY_SPARKS * PASS_DURATION_DAYS;

console.log("=== NoYume: симуляция экономики, 30 дней ===\n");
console.log(
  `Шкатулка: ${ECONOMY.chestSpark} искр · витрина: ${SHOP_DAILY_CARDS} карточки/день, средняя цена ${SHOP_CARD_AVG} (редкости: ${JSON.stringify(RARITY_COUNTS)})`,
);
console.log(
  `Дневной доход активного: печать ${ECONOMY.sealSparks}, ночь ~60, задания ${QUESTS_SPARKS}, память ~${MEMORY_AVG * MEMORY_GAMES}, фарм ${FARM_DAILY} = ${ECONOMY.sealSparks + 60 + QUESTS_SPARKS + MEMORY_AVG * MEMORY_GAMES + FARM_DAILY}`,
);
console.log(`Разовые награды (главы 2–4, башня, испытания, достижения): ${ONE_TIME_TOTAL}\n`);
for (const [name, r] of [
  ["Казуальный (печать + ночь + 2 задания)", casual],
  ["Активный (всё дневное + шкатулка + витрина)", active],
] as const) {
  console.log(`${name}:`);
  console.log(`  доход ${r.income}, расход ${r.spent}, остаток через ${DAYS} дней ${r.end}`);
  console.log(
    `  по статьям: ${Object.entries(r.breakdown)
      .map(([k, v]) => `${k} ${v >= 0 ? "+" : ""}${Math.round(v)}`)
      .join(", ")}`,
  );
}
console.log(
  `\nЛунный пропуск за Stars: ${PASS_DAILY_SPARKS} искр × ${PASS_DURATION_DAYS} дней = ${starsPass} искр (+${PASS_DAILY_ECHO} эхо/день)`,
);
console.log(
  `  доля от дохода активного за ${PASS_DURATION_DAYS} дней: ${((starsPass / (active.income * (PASS_DURATION_DAYS / DAYS))) * 100).toFixed(1)}%`,
);
console.log(`Эхо: +${ECHO_PER_SEAL}/день (печать), архивная карточка стоит 5 эхо — 1 карточка в 5 дней.\n`);

// ── Проверки целей баланса ────────────────────────────────
const checks: Array<[string, boolean]> = [
  ["активный игрок тратит больше половины дохода (сток работает)", active.spent * 2 > active.income],
  ["активный игрок не копит бесконечно: остаток < 10 дневных доходов", active.end < (active.income / DAYS) * 10],
  ["казуальный игрок тратит меньше активного (нет принудительного стока)", casual.spent < active.spent],
  ["Stars-пропуск даёт не больше 15% дохода активного игрока", starsPass <= active.income * (PASS_DURATION_DAYS / DAYS) * 0.15],
  ["Stars не продают искры напрямую: только пропуск даёт искры, и он с лимитом дней", STARS_PRODUCTS.every((p) => p.kind !== "pass" ? !/искр/i.test(p.note) : true)],
  ["мифические карточки не продаются за искры", SHOP_CARD_PRICES.mythic === undefined],
  ["цены витрины выше дневного дохода казуального (нужно играть)", SHOP_CARD_AVG > ECONOMY.sealSparks + NIGHT_AVG],
];
let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) failed += 1;
}
if (failed > 0) {
  console.error(`\nСИМУЛЯЦИЯ НЕ ПРОШЛА: ${failed}`);
  process.exit(1);
}
console.log("\nСИМУЛЯЦИЯ ЭКОНОМИКИ OK");
// DIFFICULTIES импортирован для полноты констант баланса (награды сложностей в фарм-модели не участвуют).
void DIFFICULTIES;
