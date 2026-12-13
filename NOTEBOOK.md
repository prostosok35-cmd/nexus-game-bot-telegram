# NoYume — записная книжка

## Ход итерации 2 «Прогрессия и коллекция» (план 2026-12-12)

| Задача | Коммит | Что внутри |
|---|---|---|
| 2.1 XP/уровни/ранги | `f04a945` | card_progress, card_ranks, XP за бой |
| 2.2 ежедневки | `3dd0ba0` | quest_days/quest_claims, /api/quests[+/claim] |
| 2.3 синергии | `abf174f` | synergyFor (роли/серии/теги), множители статов |
| 2.4 альбом v2 | `78232b3` | status unknown/known/owned/registered, силуэты |
| 2.5 задания | `0a7cf87` | клиент панелей |
| 2.6 достижения | `6021434` | 10 достижений, claims, симуляция 6000 боёв, balance.md |
| 2.7 мини-игра | `4a2921c` | memory_days, /api/memory/start+finish, 3 игры/день |
| 2.8 экраны | `118214e` | MemoryScreen, вкладка «Память», QuestsPanel/AchievementsPanel, TeamScreen v2 (уровень/★/XP/слияние/синергии), defaultTeam на сервере |
| smoke v2 | `9d967ca` | альбом по status, «пустой отряд» → defaultTeam |

## Проверки
- `bun test`: 48 pass / 0 fail / 609 expect.
- `bun tests/smoke.ts`: SMOKE OK, 26/26 (локальная эмуляция воркера).
- Клиент собран (`client/dist` → `public/assets/index-9jkjBrWC.js`), воркер пересобран (`worker/index.js`).
- Preview задеплоен (`d1cce710…`, state succeeded) и отдаёт новый бандл + `/api/health` ok.

## Ловушки (не наступить снова)
- `bun:sqlite`-адаптер: у statement должен быть геттер `sql` (batch читает его); `.bind()` перед `.run()`.
- seed-справочники: `INSERT OR IGNORE INTO t (cols) SELECT * FROM (VALUES …)`.
- Альбом воркера: `status`, а не булев `owned`; копии — `instanceIds`.
- Тест достижений ждёт 650 искр (600 стартовых + 50 награда), не 50.
- Пересборка воркера: `bun build ./server/worker.ts --outdir ./worker --target bun --format esm && mv -f worker/worker.js worker/index.js && sed -i 's/from "crypto";/from "node:crypto";/' worker/index.js`.
- Числа боя v1 не менять: dmg = max(1, round(atk×power×100/(100+def))), crit ×1.75, RES_DIVISOR 200, BUFF_MULT 1.25, pity 10/40/120.

## Следующий шаг
1. Пользователь смотрит превью `https://noyume-night-album-i0y96p-preview.freebuff.site` (новый игрок: `localStorage.removeItem('noyume:dev-id')` + reload → 600 искр).
2. Production — только после явного подтверждения (siteId `579902a6-de30-449b-a07a-a9570e9ae989`, prod-URL `…-i0y96p.freebuff.site`, сейчас не трогать).
3. Дальше по плану — итерация 3.
