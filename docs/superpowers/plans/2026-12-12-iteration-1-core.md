# NoYume — итерация 1: ядро боя + React-фронт. Детальный план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** в Telegram игрок собирает команду из 3 карточек и проходит первую главу PvE; фронт — React + TypeScript + Vite; вся боевая логика на сервере.

**Architecture:** Боевой движок — чистые детерминированные функции в `server/battle-engine.ts` (seeded RNG в состоянии, JSON-сериализуемое). Состояние боя хранится в D1 (`battle_states`), клиент только отправляет действия и играет события. Контент боя (карточки v2, враги, глава 1) — в `content/`, отделён от логики. Фронт собирается Vite в `public/` и отдаётся воркером как статика (ASSETS-first).

**Tech Stack:** Bun 1.4.5 (`bun test`, сборка воркера), React 18 + TypeScript 5 + Vite 5, Cloudflare Workers + D1, Telegram Mini Apps SDK через скрипт `telegram-web-app.js` (без npm-пакета).

**Spec:** `NoYume — Game Design v1.0.txt` разделы 41–47 (бой, роли, merge, противники, боссы); `docs/superpowers/plans/2026-12-12-noyume-full-game.md` — итерация 1.

## Global Constraints

- Все игровые решения проверяет сервер; клиент не считает урон и награды (GDD 38).
- Pity 10/40/120 и экономика `server/content.ts` не меняются без отдельной задачи баланса.
- Токен бота читается как `BOT_TOKEN ?? BOT_TOKEN_TELEGRAM ?? TELEGRAM_BOT_TOKEN`; секрет кладёт пользователь в Project Settings.
- После каждой пересборки воркера обязательно: `bun build ./server/worker.ts --outdir ./worker --target bun --format esm && mv -f worker/worker.js worker/index.js && sed -i 's/from "crypto";/from "node:crypto";/' worker/index.js`.
- Изменения только сервера: пересборка воркера. Изменения только фронта: `bun run build` в `client/`. Изменения и там и там — оба шага.
- Каждая задача заканчивается коммитом. Порядок выката: превью → smoke → проверка пользователем в Telegram → production.
- В репозиторий не попадают: `.preview-tmp/`, `wrangler.local.jsonc`, `.wrangler/`, `client/node_modules/`.

## Числа v1 (фиксируются этой итерацией; правка — только через задачу баланса 2.6/3.4)

- **Урон:** `dmg = max(1, round(atk × power × 100 / (100 + def)))`. Крит: шанс `crit%` → множитель 1.75. Резист: входящая активная способность умножается на `(1 − res/200)`, `res ≤ 50`.
- **Энергия:** старт 50, +25 за свой ход, потолок 100. Базовая атака: power 1.0, cost 0. Активные: cost 50–100; damage power 1.6–2.4; heal = `round(atk × power)`; shield = `round(atk × power × 1.2)`; баф атаки +25% на 2 хода; провокация 2 хода.
- **База по редкости** (hp/atk): common 900/90, rare 1000/100, epic 1150/115, legendary 1300/130, mythic 1500/150; базовые def 50, spd 100, crit 10, res 10.
- **Ролевые множители:** защитник hp×1.4 def×1.5 atk×0.7 spd×0.95; атакующий atk×1.25 hp×0.9; поддержка atk×0.75 hp×1.05; контролёр spd×1.15 atk×0.85; снайпер crit×2 atk×1.1 hp×0.95; призыватель atk×0.9 hp×1.1 (v1 — бафер, призыв существ в итерации 9).
- **Враги главы 1** (GDD 45): этап 1 — 2 обычных (hp 700, atk 85); этап 2 — 3 обычных; этап 3 — защитник (hp 1400) + 2 обычных (hp 850); этап 4 — поддержка (лечит союзников) + 2 обычных (hp 950); этап 5 — элитный (hp 2200, atk 130) + 2 обычных (hp 950); этап 6 — босс hp 3200, фаза 2 при hp ≤ 50% (активка меняется на power 2.4).
- **Награды:** первое прохождение этапа i (1–5): `40 + 10×i` искр; босс — 150 искр. Повторное прохождение — 0 (опыт появится в итерации 2).

## Review Focus (сломается у живого игрока; каждый пункт закрыт тестом в своей задаче)

1. Клиент подделывает действие боя: чужой battleId, неверный seq, способность без энергии, ход не того юнита → сервер отвечает 403/409 и состояние не меняется. Тесты в задаче 1.5.
2. Бой брошен на середине (закрыли Mini App) → `GET /api/battle/:id` возвращает состояние, бой можно доиграть; двойной finish не дублирует награды. Тесты в задаче 1.5.
3. Одинаковый seed → одинаковый лог боя (детерминизм) и состояние сериализуется в JSON без потерь. Тесты в задаче 1.3.
4. Мёртвый юнит как цель или актёр, провокация перенаправляет урон, босс переключает фазу на полупороге. Тесты в задачах 1.3/1.7.
5. Команда из чужих или несуществующих cardId не стартует бой. Тест в задаче 1.5.

---

## File Structure

- `client/` — новый Vite-проект: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/api.ts`, `src/tg.ts`, `src/screens/{Home,Album,Team,Battle}Screen.tsx`.
- `content/cards.ts` — боевые определения 31 карточки (`CardDef`), производит статы из редкости и роли по числам v1.
- `content/enemies.ts` — враги главы 1 (`ENEMY_DEFS`), `content/chapters.ts` — глава 1 (`CHAPTERS`).
- `server/battle-engine.ts` — чистый движок: `startBattle`, `applyAction`, `mulberry32`.
- `server/d1-store.ts` — таблицы `teams`, `battle_states`, `battle_results`.
- `server/game-worker.ts` — функции `teamView/teamSave/battleStart/battleAction/battleState/battleFinish/chaptersView`.
- `server/worker.ts` — маршруты `/api/team`, `/api/battle/*`, `/api/chapters`.
- `tests/smoke.ts` — smoke против превью (перенос из `.preview-tmp/smoke-worker.ts`) + шаги боя.
- Удаляются: `public/js/` (старый ванильный фронт), `.preview-tmp/smoke-worker.ts`.

---

### Задача 1.1. Каркас React-фронта

**Files:**
- Create: `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/src/main.tsx`, `client/src/App.tsx`, `client/src/api.ts`, `client/src/tg.ts`, `client/src/screens/{Home,Album,Team,Battle}Screen.tsx`
- Delete: `public/js/` (после успешной сборки)
- Modify: `public/index.html` (перезаписывается сборкой Vite)

**Interfaces:**
- Produces: `src/api.ts` — `api.get(path)`, `api.post(path, body)` (та же семантика, что у старого `public/js/api.js`: заголовок `x-telegram-init-data` или `x-dev-player`); `src/tg.ts` — `tg()`, `initTelegram()`, `devPlayerId()`. Экраны принимают только props из `App`.

- [ ] **Шаг 1: создать файлы каркаса** — `client/package.json` (scripts: `dev` = `vite`, `build` = `tsc && vite build`, `preview` = `vite preview`; deps: `react@18`, `react-dom@18`; devDeps: `@types/react`, `@types/react-dom`, `@vitejs/plugin-react`, `typescript@5`, `vite@5`), `tsconfig.json` (`strict`, `jsx: react-jsx`, `include: ["src"]`), `vite.config.ts`:

```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "../public", emptyOutDir: false, assetsDir: "assets" },
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
});
```

`client/index.html` подключает `<script src="https://telegram.org/js/telegram-web-app.js">`, `/styles.css`, `/src/main.tsx` и `<div id="root">`. `App.tsx` — нижние 4 вкладки (Домой / Альбом / Команда / Приключения), `stateView` грузится один раз и передаётся в экраны; экраны-заглушки рисуют данные `/api/state`.

- [ ] **Шаг 2: собрать и проверить** — Run: `cd client && bun install && bun run build`. Expected: exit 0, появились `public/index.html` и `public/assets/*.js`; `public/art/` не тронут.
- [ ] **Шаг 3: удалить старый фронт** — Run: `git rm -r public/js`. Старый `public/index.html` перезаписан сборкой; `public/styles.css` остаётся.
- [ ] **Шаг 4: коммит** — `git add client public && git commit -m "feat: каркас React-фронта (Vite + TS), 4 вкладки"`

### Задача 1.2. Контент карточек v2

**Files:**
- Create: `content/cards.ts`, `content/cards.test.ts`

**Interfaces:**
- Consumes: `Rarity`, `CARDS`, `LOOKS` из `server/content.ts` (импорт `../server/content`).
- Produces: `export type Role = "guard" | "striker" | "support" | "controller" | "sniper" | "summoner"`; `export interface CardDef { id: string; cardId: string; role: Role; stats: { hp: number; atk: number; def: number; spd: number; crit: number; res: number } }`; `export const CARD_DEFS: CardDef[]`; `export function getCardDef(cardId: string): CardDef | undefined`. Роли 31 героини заданы вручную в файле (соответствие характеру: Клоринда — striker, Цезарь — guard, Эмилия — support, Триггер — sniper и т.д.); статы считает функция `statsFor(rarity, role)` по числам v1 из этого документа.

- [ ] **Шаг 1: написать падающий тест** — `content/cards.test.ts`: (а) все 31 `cardId` из `CARDS` имеют `CardDef` и ровно один; (б) `id` уникальны; (в) роли — из шести допустимых; (г) статы в пределах редкости: hp 800–2200, atk 60–210, def 40–120, spd 80–130, crit 5–25, res 5–15; (д) снайпер эпической редкости: `crit = 20` (10×2), hp = `round(1150×0.95)`.
- [ ] **Шаг 2: убедиться, что тест падает** — Run: `bun test content/cards.test.ts`. Expected: FAIL (модуль не найден).
- [ ] **Шаг 3: реализовать `content/cards.ts`** — `statsFor` по числам v1; роли — таблица в файле.
- [ ] **Шаг 4: тест зелёный** — Run: `bun test content/cards.test.ts`. Expected: PASS.
- [ ] **Шаг 5: коммит** — `git add content && git commit -m "feat: боевые карточки v2 (31 героиня, 6 ролей)"`

### Задача 1.3. Боевой движок (чистые функции)

**Files:**
- Create: `server/battle-engine.ts`, `server/battle-engine.test.ts`

**Interfaces:**
- Consumes: `UnitSpec` собирается в задаче 1.5 из `CARD_DEFS` и `ENEMY_DEFS`.
- Produces (всё экспортируется из `server/battle-engine.ts`):

```ts
export interface SkillDef { id: string; name: string; kind: "damage" | "heal" | "shield" | "taunt" | "buff"; power: number; cost: number; }
export interface UnitSpec { uid: string; name: string; side: "team" | "enemy"; kind: "hero" | "normal" | "guard" | "support" | "elite" | "boss"; stats: { hp: number; atk: number; def: number; spd: number; crit: number; res: number }; basic: SkillDef; active: SkillDef; active2?: SkillDef; }
export interface UnitState { uid: string; hp: number; energy: number; shield: number; tauntTurns: number; atkBuffTurns: number; alive: boolean; phase: number }
export interface BattleEvent { t: "damage" | "heal" | "shield" | "buff" | "taunt" | "phase" | "death" | "end"; uid?: string; target?: string; amount?: number; crit?: boolean; text: string }
export interface EngineState { seed: number; rngState: number; turn: number; units: UnitState[]; order: string[]; cursor: number; status: "active" | "win" | "lose" }
export interface BattleAction { type: "basic" | "ability"; unitIdx: number; targetIdx: number }
export function startBattle(cfg: { seed: number; team: UnitSpec[]; enemies: UnitSpec[] }): EngineState
export function applyAction(state: EngineState, action: BattleAction): { state: EngineState; events: BattleEvent[] }
```

Модель хода: `order` — uid по SPD по убыванию (ничья: команда раньше врага, затем по uid); `cursor` идёт по живым юнитам по кругу, один `applyAction` = один ход текущего юнита. Ход команды: `action.unitIdx` обязан указывать на текущего юнита команды (иначе `throw new BattleRuleError("не тот ход")`, код 409 на API); `"ability"` — активка при энергии ≥ cost (иначе `BattleRuleError("нет энергии")`), `"basic"` — базовая атака. Ход врага — автомат: цель = провоцирующий юнит команды, иначе живой с наименьшим hp%; активка — при энергии ≥ cost (поддержка лечит раненого союзника < 60% hp, урон — по цели). Энергия +25 после своего хода, потолок 100. Урон по числам v1; `atkBuff` +25% к atk на время действия. Босс: hp ≤ 50% → `phase = 2`, событие `"phase"`, активные дальше `active2`. Все живые враги мертвы → `status: "win"`, вся команда — `"lose"` (проверяется после каждого хода). Состояние — только JSON-типы; RNG — `mulberry32`, `rngState` хранится в состоянии.

- [ ] **Шаг 1: падающие тесты** — `server/battle-engine.test.ts`: (а) детерминизм: два `startBattle` с seed 42 + одинаковая последовательность `applyAction` → JSON-строки состояний равны; (б) сильная команда (3×mythic-статы) против 1 обычного → `win`, у врага 0 hp; (в) слабая команда (3×common-статы, hp 900) против босса 3200 → `lose` (граница: 60 ходов без победы не зависает — статус по смертям, не по счётчику); (г) способность при энергии 0 → `BattleRuleError`; (д) `unitIdx` чужого юнита → `BattleRuleError`; (е) атака мёртвой цели → `BattleRuleError`; (ж) провокация: враг под taunt бьёт taunting-юнита, не минимального по hp; (з) босс при hp ровно 50% → событие `"phase"` и дальше `active2`.
- [ ] **Шаг 2: убедиться, что тесты падают** — Run: `bun test server/battle-engine.test.ts`. Expected: FAIL (модуль не найден).
- [ ] **Шаг 3: реализовать движок** — сигнатуры выше, формулы из «Числа v1»; `export class BattleRuleError extends Error`.
- [ ] **Шаг 4: тесты зелёные** — Run: `bun test server/battle-engine.test.ts`. Expected: 8 PASS.
- [ ] **Шаг 5: коммит** — `git add server/battle-engine* && git commit -m "feat: детерминированный боевой движок"`

### Задача 1.4. БД для боя

**Files:**
- Modify: `server/d1-store.ts` (массив `STATEMENTS`)

**Interfaces:**
- Produces: таблицы `teams (player_id TEXT PRIMARY KEY, slots TEXT NOT NULL)`, `battle_states (battle_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, stage_id TEXT NOT NULL, state TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL)`, `battle_results (battle_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, stage_id TEXT NOT NULL, win INTEGER NOT NULL, rewards TEXT NOT NULL, at INTEGER NOT NULL)` + `CREATE INDEX IF NOT EXISTS idx_results_stage ON battle_results(player_id, stage_id)`.

- [ ] **Шаг 1: добавить три CREATE TABLE и индекс в `STATEMENTS`**
- [ ] **Шаг 2: коммит** — `git add server/d1-store.ts && git commit -m "feat: таблицы команд и боёв"`

### Задача 1.5. API боя + античит

**Files:**
- Modify: `server/game-worker.ts`, `server/worker.ts`
- Test: `server/battle-api.test.ts`

**Interfaces:**
- Consumes: `startBattle/applyAction` (1.3), `CARD_DEFS` (1.2), `CHAPTERS` (1.7 — здесь достаточно структуры: `content/chapters.ts` создаётся раньше, см. порядок ниже), `D1Store` (1.4).
- Produces (в `game-worker.ts`, все принимают `store` первым аргументом):

```ts
export async function chaptersView(): Promise<unknown>            // список глав/этапов без секретов
export async function teamView(store, playerId): Promise<unknown> // сохранённая команда
export async function teamSave(store, playerId, cardIds: string[]): Promise<unknown> // 3 валидных cardId
export async function battleStart(store, player, stageId, cardIds): Promise<{ battleId, snapshot }>
export async function battleAction(store, player, battleId, seq, action): Promise<{ events, snapshot, status }>
export async function battleState(store, player, battleId): Promise<{ snapshot, status, seq }>   // доигрывание
export async function battleFinish(store, player, battleId): Promise<{ win, rewards, firstClear }>
```

Маршруты в `worker.ts`: `GET /api/chapters`, `GET /api/team`, `POST /api/team {cardIds}`, `POST /api/battle/start {stageId, teamIds}`, `POST /api/battle/action {battleId, seq, action}`, `GET /api/battle/:battleId`, `POST /api/battle/finish {battleId}`. `snapshot` — публичное состояние: юниты (uid, name, hp/maxHp, energy, shield, alive, side, kind), turn, status; без rng-внутренностей.

Сборка юнитов: `unitSpecsFor(cardIds)` — статы из `CARD_DEFS`, имена из `CARDS`; враги из `ENEMY_DEFS` этапа. Ошибки: команда ≠ 3 или дубли → 400; cardId не существует или не в альбоме/инвентаре игрока → 403; stageId не найден → 404; чужой battleId → 403; status ≠ active при action → 409; `seq !== stored.seq + 1` → 409; правило движка (`BattleRuleError`) → 409. `battleFinish`: если статус боя уже `finished` — вернуть сохранённый результат без начисления (идемпотентность); win = `state.status === "win"`; при первой победе над этапом (нет `win=1` в `battle_results` по player+stage) начислить искры из `CHAPTERS` и записать лог `kind="battle"`.

Порядок внутри итерации: файл `content/chapters.ts` создаётся в этой задаче до тестов API, если задача 1.7 ещё не выполнялась; её полный контент и тесты врагов — задача 1.7.

- [ ] **Шаг 1: тестовый стенд** — `server/battle-api.test.ts` строит `D1Store` над `bun:sqlite` через минимальный адаптер `D1Database` (prepare/bind/first/all/run/batch, ~40 строк в файле теста) — реальные SQL-запросы без моков логики.
- [ ] **Шаг 2: падающие тесты** — (а) старт с чужим cardId → 403; (б) старт с 2 карточками → 400; (в) валидный старт возвращает battleId и snapshot с 3+врагами; (г) чужой battleId на action → 403; (д) повторный seq → 409; (е) способность при энергии < cost → 409; (ж) после `finish` повторный `finish` возвращает те же rewards, искры игрока не растут; (з) `battleState` по брошенному бою возвращает snapshot (доигрывание); (и) win начисляет искры первого прохождения, повторный finish — без начисления.
- [ ] **Шаг 3: убедиться, что тесты падают** — Run: `bun test server/battle-api.test.ts`. Expected: FAIL.
- [ ] **Шаг 4: реализовать функции и маршруты** (формулы владения: `SELECT COUNT(*) FROM instances WHERE player_id AND card_id` или альбом).
- [ ] **Шаг 5: тесты зелёные** — Run: `bun test server/battle-api.test.ts`. Expected: 9 PASS.
- [ ] **Шаг 6: пересобрать воркер** — команда из Global Constraints; Expected: exit 0.
- [ ] **Шаг 7: коммит** — `git add server && git commit -m "feat: API боя с античитом (seq, владение, идемпотентный finish)"`

### Задача 1.6. Экран боя (React)

**Files:**
- Create: `client/src/screens/BattleScreen.tsx`, `client/src/screens/TeamPicker.tsx`
- Modify: `client/src/App.tsx` (вкладки Команда и Приключения получают эти экраны)

**Interfaces:**
- Consumes: `api.get/post` (1.1); эндпоинты задачи 1.5.
- Produces: `BattleScreen({ stageId })` — стартует бой, играет события (`setTimeout`-очередь, множитель скорости ×1/×2), кнопки «Атака» и активки (активна при энергии ≥ cost), выбор цели тапом по врагу, финальный оверлей победы/поражения с наградой. `TeamPicker({ saved, onSaved })` — сетка карточек из `/api/album`, выбор ровно 3, `POST /api/team`.

- [ ] **Шаг 1: реализовать оба компонента и подключить к вкладкам**
- [ ] **Шаг 2: проверка сборки и типа** — Run: `cd client && bun run build`. Expected: exit 0.
- [ ] **Шаг 3: коммит** — `git add client && git commit -m "feat: экран боя и выбор команды на React"`

### Задача 1.7. Глава 1 PvE

**Files:**
- Create: `content/enemies.ts`, `content/chapters.ts`, `content/chapters.test.ts`

**Interfaces:**
- Consumes: `SkillDef`, `UnitSpec` из движка (1.3).
- Produces: `content/enemies.ts` — `export interface EnemyDef { id: string; name: string; kind: "normal" | "guard" | "support" | "elite" | "boss"; stats; basic; active; active2? }`, `export const ENEMY_DEFS: Record<string, EnemyDef>` (4 типа + босс «Гость без лица», фаза 2 — `active2` power 2.4); `content/chapters.ts` — `export interface StageDef { id: string; chapter: number; index: number; title: string; enemyIds: string[]; reward: number }`, `export const CHAPTERS: { id: string; title: string; stages: StageDef[] }[]` — глава 1 из 6 этапов с наградами по числам v1; `export function getStage(stageId: string)`.

- [ ] **Шаг 1: падающий тест** — `content/chapters.test.ts`: (а) в главе 1 ровно 6 этапов, ids уникальны; (б) все `enemyIds` существуют в `ENEMY_DEFS`; (в) этап 6 содержит босса с `active2`; (г) награды соответствуют `40 + 10×i` и 150 у босса; (д) враги покрывают 4 типа (normal, guard, support, elite).
- [ ] **Шаг 2: тест падает** — Run: `bun test content/chapters.test.ts`. Expected: FAIL.
- [ ] **Шаг 3: реализовать оба файла** — числа врагов из «Числа v1».
- [ ] **Шаг 4: тест зелёный** — Run: `bun test content/chapters.test.ts`. Expected: 5 PASS.
- [ ] **Шаг 5: коммит** — `git add content && git commit -m "feat: глава 1 — 6 этапов, 4 типа врагов, босс с двумя фазами"`

### Задача 1.8. Smoke в tests/ + бой

**Files:**
- Move: `.preview-tmp/smoke-worker.ts` → `tests/smoke.ts`
- Modify: `tests/smoke.ts` (добавить шаги боя)

**Interfaces:**
- Consumes: базовый URL превью из переменной окружения `SMOKE_URL` (иначе дефолт превью-домена).

- [ ] **Шаг 1: перенести smoke** (19 шагов без изменений логики), добавить шаги: `GET /api/chapters` → есть этап `ch1-1`; `POST /api/team` с 3 карточками → 200; `POST /api/battle/start {stageId:"ch1-1"}` → battleId; `POST /api/battle/action` с seq 1 → events; `POST /api/battle/finish` → win|lose, повторный finish → тот же результат.
- [ ] **Шаг 2: прогнать на превью** — Run: `bun run tests/smoke.ts` с `SMOKE_URL` превью. Expected: все шаги PASS.
- [ ] **Шаг 3: удалить `.preview-tmp/smoke-worker.ts`**
- [ ] **Шаг 4: коммит** — `git add tests .preview-tmp && git commit -m "test: smoke в tests/ c боем"`

---

## Приёмка итерации 1

1. `bun test` — все файлы PASS.
2. `cd client && bun run build` — exit 0.
3. Деплой на превью, `tests/smoke.ts` против превью — PASS.
4. Пользователь проходит этап 1 главы 1 в Telegram с превью-ссылки.
5. Production-деплой и повторный smoke.

## Самопроверка плана (выполнена при написании)

- Спец-покрытие: гибридный бой (41–42) — 1.3/1.6; роли и статы (43) — 1.2; враги и фазы боссов (45) — 1.7; сервер-авторитет (38) — 1.5; команда из 3 (42) — 1.2/1.5/1.6. Merge и синергии — итерация 2, сознательно вне этого плана.
- Типы согласованы: `UnitSpec`/`SkillDef` из 1.3 используются 1.5 и 1.7; `BattleRuleError` — 1.3→1.5; `CARD_DEFS.getCardDef` — 1.2→1.5.
- Пропорция: план описывает решения, код пишут шаги.
