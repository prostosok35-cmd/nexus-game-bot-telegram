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

## Итерация 3 — PvE (главы 2–4, башня, испытания, сложности) — завершена
| Задача | Коммит | Что внутри |
|---|---|---|
| 3.1 движок v2 | `7a5444d` | скиллы stun/charm/damageAll/healAll, 3-я фаза босса (active3+phase3At), контролёр = stun «Оковы тьмы», элиты копят на active2 (cost 75) |
| 3.2 главы 2–4 | `42147bf` | 6 этапов на главу (5 элита, 6 босс), e-priestess (charm), e-caesar (damageAll), e-makima (3 фазы), CHAPTER_REWARDS |
| 3.3–3.4 сложности+фарм | `2a081f0` | normal/hard/expert/master (enemyMul 1/1.35/1.75/2.25, rewardMul 1/1.3/1.7/2.2), открытие после победы, повтор max(10, round(reward×0.3×rewardMul)), лимит 5/день (pve_farm), stage_clears + бэкфилл старых побед |
| 3.5 башня | `1cbaf76` | 50 этажей по тирам, элиты 5/15/25/35/45, боссы 10/30/40/50, statMul 1+0.05×(этаж−1), награда 20+2×этаж, чекпоинты 100×номер, повтор 0 |
| 3.6 испытания | `d268493` | 12 героинь × 5 шагов (победа/без потерь/босс/hard+/3 этажа башни), trialEvent двигает первый незакрытый шаг |
| 3.7 экраны | `f1d94a4` | AdventureScreen: подвкладки Главы/Башня/Испытания, выбор сложности, прогресс башни и испытаний; бейджи 💫/☠️ в бою |
| 3.8 баланс+smoke | `9e1e738` | balance.md раздел PvE, smoke: повтор платит 15, 4 сложности с гейтом, башня, испытания (берёт героиню из TRIALS и проверяет шаг 1), симуляция 6000 боёв ок |

## Ловушки итерации 3
- battleId получил суффикс случайности: два старта в одну миллисекунду давали UNIQUE-коллизию.
- Сложность живёт суффиксом в stage_id (`stageId:difficulty`) в battle_states — без ALTER TABLE; хелперы stageKey/parseStageKey.
- XP и trialEvent — в общем `if (win)`, до начисления наград.
- Снимок состава `state.teamInstanceIds` пишется в startBattleApi, battleAction берёт его (fallback слоты) — смена команды не ломает XP/испытания.
- Smoke-отряд случайный: гура не входит в 12 героинь испытаний — тест сам находит/добывает героиню из TRIALS.
- `content/trials.ts` TRIAL_HEROINES не менять без решения: raiden, clorinde, ellen, ganyu, dehya, caesar, sucrose, arle, makima, fischl, furina, yae.

## Проверки итерации 3
- `bun test`: 66 pass / 0 fail / 1057 expect.
- `bun tests/smoke.ts`: SMOKE OK (все шаги).
- `bun run tests/sim-battles.ts`: 6000 боёв, ок.
- Клиент: `public/assets/index-CnNi9boz.js`; воркер: `worker/index.js` (160.63 KB).

## Следующий шаг
1. Пользователь смотрит превью `https://noyume-night-album-i0y96p-preview.freebuff.site`.
2. Production — только после явного подтверждения (siteId `579902a6-de30-449b-a07a-a9570e9ae989`, prod-URL `…-i0y96p.freebuff.site`).
3. Пуш в origin — после проверки пользователем.

## Итерация 4 — Экономика (журнал, магазин, Stars, баланс) — завершена
План: `docs/superpowers/plans/2026-12-15-iteration-4-economy.md`.
| Задача | Коммит | Что внутри |
|---|---|---|
| 4.1 журнал искр | `5525c12` | `spark_ledger`, `creditSparks` (баланс + запись с источником), `ledgerView`; все мутации искр переведены на журнал; разовый перенос старых `log` в журнал в `D1Store.ensure()` |
| 4.2 магазин v2 | `c309333` | `content/shop.ts` + `server/shop.ts`: витрина искр (3 карточки дня, цены 450/900/1800, 1 покупка в день), 3 набора (−15%), архив за эхо (5 эхо), печать даёт +1 эхо; `shop_purchases`, `player_echo` |
| 4.3 Stars | `9f815a6` | `server/stars.ts`: `createInvoiceLink` XTR, инвойсы, вебхук `pre_checkout_query`/`successful_payment`, идемпотентность по charge_id, пропуск 28 дней (+40 искр/+1 эхо в день), портреты (1 раз на карточку), косметика, `refundStarPayment`, история; dev-оплата в локальном режиме; `chest-stars` удалён (платный рандом запрещён) |
| 4.4 баланс | `5fd17ff` | `tests/sim-economy.ts`: 30 дней, активный тратит 30 950 при доходе 30 775 (остаток 425), пропуск = 3.9% дохода активного; 7 проверок; раздел в `balance.md` |
| 4.5–4.6 экран+сборка | `7d835eb` | `ShopScreen.tsx` (Витрина/Архив/Stars/История), вкладка «Магазин» (6 вкладок в меню), промо в главном вместо «Шкатулки за Stars», анимации покупки/пропуска, CSS; клиент `index-G9g0eFZm.js`, воркер 191.47 KB; smoke: журнал, магазин, Stars dev-оплата, вебхук платежа |

### Ловушки итерации 4
- В `handleUpdate` вебхук теперь получает `store` (4-й аргумент); платежи Stars: pre_checkout_query → answerPreCheckoutQuery, successful_payment → `handleSuccessfulPayment`. В smoke-шагах с env.BOT_TOKEN возвращать токен ДО запросов с `x-dev-player` (иначе identify требует initData).
- `D1Store.runChanges` возвращает meta.changes (sqlite-d1 тоже отдаёт meta.changes) — через него идемпотентность: `INSERT OR IGNORE` + проверка изменённых строк.
- Таблицы Stars: `stars_invoices` (payload `noyume-pay:<id>`), `stars_payments` (PK charge_id), `player_passes`, `pass_days`, `player_cosmetics`, `player_portraits`.
- `tests/smoke.ts` экономика: покупка карточки дня идёт только если хватает искр (иначе 402) — не завязываться на баланс.
- В `public/styles.css` большой heredoc обрезался — дописывать CSS частями и проверять `tail`.
- `content/shop.ts` — источник истины по товарам; старый `SHOP` из `server/content.ts` удалён.

### Проверки итерации 4
- `bun test`: 79 pass / 0 fail / 1185 expect.
- `bun tests/smoke.ts`: SMOKE OK (29 шагов).
- `bun run tests/sim-economy.ts`: OK; `bun run tests/sim-battles.ts`: 6000 боёв ок.
- Клиент: `public/assets/index-G9g0eFZm.js`; воркер: `worker/index.js` (191.47 KB).

### Следующий шаг
1. Пользователь смотрит превью (магазин, витрина, архив, Stars в тестовом режиме, история).
2. Production — только после явного подтверждения (реальные Stars-платежи работают только там, webhook бота на production).
3. Пуш в origin — после проверки.

## Итерация 5 — Качество и вовлечение (5.1–5.6) — завершена
План: `docs/superpowers/plans/2026-12-16-iteration-5-quality.md`. Основа — `docs/research/2026-12-15-quality-and-engagement.md`.
| Задача | Что внутри |
|---|---|
| 5.1 строки героинь | `content/voices.ts` (31×4 строки + даты рождения), `server/voices.ts`; `voice` в бою, `gift` в проявке, `lineOfNight` в состоянии |
| 5.2 серия печатей | `server/streak.ts`, таблица `player_streaks`, прощающий день раз в 7 дней, рубежи 3/7/14/28 (+20/50/100/200, далее каждые 28), журнал `streak` |
| 5.3 дни рождения | таблица `birthday_gifts`, `/api/birthday/claim` (+50 искр раз в год в сам день), баннер на главном |
| 5.4 напоминания | `server/notify.ts`, таблицы `player_notify`/`notify_log`, `/api/notify`, `/api/notify/run` (секрет webhook) + `scheduled` воркера, `/notify` в боте |
| 5.5 бот и возвраты | `/terms`, `/paysupport`, `/support`, `support_messages`; `refunded_payment` → `handleRefundedPayment` |
| 5.6 звук/UI | `client/src/sound.ts` (WebAudio SFX + `/audio/theme.mp3`), выключатель звука, `shareText`, `addToHomeScreenOnce`, `AboutSheet` «Как сделана игра», CSS |
### Ловушки итерации 5
- `content/voices.ts` — рукописный текст: дни рождения выдуманы для игры (не канон), менять свободно.
- Серия считается по UTC-номерам строк `YYYY-MM-DD`; повторный `touchStreak` в тот же день ничего не меняет.
- `notify/run` — секрет в заголовке `x-noyume-cron` (HMAC токена бота, как у webhook), не в query по умолчанию.
- `handleUpdate` теперь обрабатывает `message.refunded_payment`; обычный текст сохраняется в `support_messages` и отвечает SUPPORT_ACK.
- Звук синтезируется в браузере; музыка играет только если есть `public/audio/theme.mp3` (иначе тишина).
### Проверки итерации 5
- `bun test`: 90 pass / 0 fail / 1505 expect.
- `bun tests/smoke.ts`: SMOKE OK (35 шагов).
- Клиент: `public/assets/index-Dc6_clq3.js`; воркер `worker/index.js` (239.3 KB).
- Preview задеплоен: `https://noyume-night-album-i0y96p-preview.freebuff.site`.
### Следующий шаг
1. Пользователь смотрит превью (главный: серия, строка ночи, напоминания, инфо; бой: голос героини, шеринг).
2. Production итераций 4–5 — только после явного «да».
3. Осталось: аудит арта, музыка от пользователя, cron напоминаний, бонд-чаты/профиль/лидерборды.

## Бэклог — что осталось (не забыть)
Обновлено 2026-12-16. Отмечать сделанное прямо здесь.

### Релиз
- [x] Production-деплой итераций 4–5 + музыки + таймера напоминаний (2026-12-16, по явному «да» пользователя).
- [x] Пуш в origin (2026-12-16): main = 50f7a26.
- [x] Проверить старую базу: миграция `album.source` в `D1Store.ensure()` сделана и проверена на превью (2026-12-16). При деплое production она сработает сама.
- [x] Проверить арты в интерфейсе (2026-12-16): отчёт `docs/research/2026-12-16-art-audit.md`; попутно исправлены выбор карты из шкатулки на старой базе и пустая вкладка «Команда» (фильтр по `instanceIds`).

### Контент и арт
- [ ] Ручная доводка арта: список проблемных из аудита (см. `docs/research/2026-12-16-art-audit.md`).
- [ ] Решить, что делать с откровенными кадрами (риск для магазинов/жалоб Telegram).
- [ ] Убрать/заменить 6 файлов `from-PixAI-*.jpg` на нормальные имена или оставить.
- [ ] Музыка от пользователя: `public/audio/theme.mp3` (и при желании `battle.mp3`).
- [x] Бонд-чаты героинь (3 диалога на героиню, открываются по числу боёв с ней).
- [x] «Мой main» в профиле + витрина 3 карточек.
- [ ] Дни рождения: сверить даты (сейчас выдуманы для игры) или оставить как есть.

### Механики и рост
- [x] Cron для вечерних напоминаний: GitHub Actions `.github/workflows/notify-cron.yml` (ежедневно 20:00 МСК) → `POST /api/notify/run` с заголовком `x-noyume-cron: NOTIFY_CRON_SECRET`. Секрет добавлен в Sites (prod + preview) и в GitHub Actions (`NOYUME_CRON_SECRET`). Production задеплоен, main запушен, workflow проверен вручную (run success, 2026-12-16).
- [x] Лидерборды (башня, искры за неделю, испытания) — по когортам.
- [x] Недельный ивент + архив историй.
- [ ] Рефералы/Affiliate Telegram.
- [ ] Конкурс скриншотов / фан-кит.

### Админка и поддержка
- [ ] Админка (итерация 8): чтение `support_messages`, возвраты через `refundPayment` (маршрута пока нет), просмотр платежей.
- [ ] Опционально: пересылать `support_messages` владельцу в Telegram (нужен chat id владельца в секретах).

### Технические хвосты
- [ ] Локальный `server/index.ts` (Bun.serve) не обновлялся под итерации 4–5: либо догнать, либо не использовать для проверки.
- [ ] Старый `public/backdrop.jpg` и арты `yuki-*` не используются — решить, удалить или задействовать.
- [ ] Тяжёлые дубли CSS в `public/styles.css` (старые блоки перекрываются новыми) — почистить при желании.

## Звук v2 (2026-12-16)
- `client/src/sound.ts` переписан: единая ночная палитра — кото, храмовый колокол, стекло, тайко, дерево, бумага.
- Общая шина: компрессор + искусственная реверберация (генерируемый импульс), случайные отклонения высоты/громкости/панорамы.
- Звуки: tap, chest, pick, manifest, win, lose, seal, buy, coin, error, hit, crit, heal, ability, debuff, birthday.
- В бою звук выбирается по событиям хода (`battleSound` в AdventureScreen: crit/hit/heal/debuff/ability), один акцент на шаг.
- Клиент собран: `public/assets/index-C686akLI.js`. Слушать звук в браузере нужно вживую (я не слышал).

## Музыка (2026-12-16)
- `tools/vibecode_gen.py` — генерация музыки/картинок через vibecode.moe (ключ в `.env`: `VIBECODE_API_KEY`, файл в git не попадает). Модель `suno-v4.5`, $0.60 за трек.
- `public/audio/theme.mp3` — трек главного меню «NoYume — Night Album» (инструментал, кото/лоджи/дождь, 3:13, 72→64 kbps stereo, 1.55 МБ; оригинал 4.4 МБ лежит в `Art/music/theme-hq.mp3`). Сжат под лимит загрузки сайта (4.4 МБ не принимался).
- `public/audio/battle.mp3` — трек для битв и походов «NoYume — Night Raid» (инструментал, тайко/кото/брейкбит, 3:04, 64 kbps stereo, 1.47 МБ; оригинал 4.1 МБ в `Art/music/battle-hq.mp3`). Сгенерирован suno-v4.5 за $0.60 после поднятия лимита ключа.
- В `App.tsx`: вкладка «Приключения» переключает музыку на `battle`, остальные — на `theme`.
- Для сжатия аудио использован ffmpeg из pip-пакета `imageio-ffmpeg` (не зависимость проекта).

## Чистка перед деплоем музыки (2026-12-16)
- Лимит загрузки сайта — около 10 МБ на весь сайт: с двумя треками public стал 11,57 МБ и деплой отклонялся.
- Удалены 8 старых бандлов из `public/assets` (остался только текущий `index-WzrZWWNS.js`) и 10 неиспользуемых артов (`sucrose-1`, `iris-1`, `raiden-1`, `fischl-1`, `yume-1`, `arle-1`, `yuki-1..4`). `backdrop.jpg` используется в `styles.css` — оставлен.
- После чистки public = 8,78 МБ, превью задеплоилось. В `public/audio`: `theme.mp3` (1,55 МБ) и `battle.mp3` (1,47 МБ).


## Таймер напоминаний (2026-12-16)
- Платформа Freebuff Sites не умеет cron-триггеры (`scheduled` не вызывается), поэтому таймер — GitHub Actions в репозитории: `.github/workflows/notify-cron.yml`, ежедневно `0 17 * * *` UTC = 20:00 МСК, плюс ручной запуск `workflow_dispatch`.
- Авторизация: новый отдельный секрет `NOTIFY_CRON_SECRET` в заголовке `x-noyume-cron` (query `?secret=` убран). Старый webhook-секрет тоже принимается. Секрет создан и положен в Sites secrets production и preview, а также в GitHub Actions secret `NOYUME_CRON_SECRET`.
- `server/notify.ts`: `runEveningNotify` теперь идёт по всем игрокам страницами с курсором по `id` (раньше `LIMIT 100` навсегда отсекал всех после первых 100), `created_at` берётся из общего запроса.
- Тесты: `bun test` 93 pass / 0 fail (добавлены пагинация напоминаний и проверка секрета таймера). Воркер пересобран (`worker/index.js`), превью задеплоено: `POST /api/notify/run` отвечает `{"error":"Бот не настроен"}` (400) — маршрут жив, но на превью нет токена бота.
- Чтобы таймер заработал: (1) production-деплой с новым воркером (на production сейчас старая версия без этого маршрута), (2) `git push origin main`, чтобы workflow появился на GitHub. Оба шага ждут явного «да» пользователя.

## Итерация 6: профиль, связи, рейтинг, события (2026-12-16)
- Новая вкладка «Профиль» (7-я внизу, иконка сердце) с 4 подвкладками: Профиль, Связи, Рейтинг, События.
- Бонд-чаты: `content/bonds.ts` — 31 героиня × 3 рукописные главы (93 диалога), пороги побед 1/5/12, награды 40 искр / 60 искр + 1 эхо / 100 искр + 2 эхо. Победа в бою с картой героини в отряде даёт +1 (`bondEvent` в `battle-worker.ts`). Первое прочтение главы платит, повторное — нет.
- Профиль: `player_profile` (main + витрина до 3 карточек), выбирать можно только свои карточки из альбома; статистика (альбом, победы, башня, испытания, серия, эхо), кнопка «Поделиться». Публичный `GET /api/profile/:id` без личных балансов.
- Лидерборды: `tower` (этаж башни), `sparks` (положительные искры за ISO-неделю с понедельника UTC, без стартовых), `trials` (забранные шаги испытаний). Срезы «Моя неделя» (когорта по неделе первого входа) и «Все игроки», топ-30, недельный снапшот топ-20 в `leaderboard_snapshots`.
- События: `content/events.ts` — 8 авторских недельных событий по 3 задания, циклично по ISO-неделе; прогресс по реальным таблицам, награды искры/эхо, клейм один раз (`event_claims`). Архив — 8 прошлых недель с летописью, прогрессом и топом из снапшотов.
- Таблицы D1: `heroine_wins`, `bond_reads`, `player_profile`, `leaderboard_snapshots`, `event_claims`. В `LEDGER_SOURCE_TITLES` добавлены `bond` и `event`.
- Маршруты: `GET/POST /api/profile`, `GET /api/profile/:id`, `GET /api/bonds`, `POST /api/bonds/open`, `GET /api/leaderboards`, `GET /api/events`, `POST /api/events/claim`.
- Тесты: `server/social.test.ts` (7 тестов: покрытие, бонды и реальный бой, профиль, лидерборды, события); `bun test` 100 pass / 0 fail.
- Превью задеплоено (`iter6-social-preview-20261216a`), проверено в браузере 390×844: профиль, выбор main/витрины, связи, чат с наградой, рейтинг, событие с клеймом, архив. Production не трогали — ждёт «да».

## Итерация 7: боевой экран RPG «на первое время» (2026-12-16)
- Что посмотрели в интернете (лучшие практики мобильных пошаговых RPG): на маленьком экране главное — иерархия «кто сейчас ходит → что я могу сделать → что будет»; враги сверху/справа, отряд снизу/слева; крупные портреты и читаемые HP-полосы; строка очереди хода; фон-локация и разные сцены; обратная связь на действие (всплывающие числа урона, вспышка/толчок, лёгкий выпад активного юнита, звук); кнопки действий внизу под большой палец. Источники: dunia.gg/blog/turn-based-game-mobile, playermotion.games (turn-based animation list), anogame.net (battle layout), grasp.study (Battle UI).
- Сделано: новый боевой экран в `AdventureScreen.tsx` + `client/src/battle-scenes.ts` + стили `.arena*`, `.au*`, `.battle-dock` в `public/styles.css`.
  - Арена с фоном-локацией; у этапов 1–2 сцены и погода (дождь, туман, искры, лепестки, снег), выбираются по `battleId` — каждый заход выглядит иначе, но при перерисовке не прыгает.
  - Враги сверху справа, отряд игрока снизу слева: портреты-карточки (арт героини из `specs[uid].art`, арт врага по id), HP-полоса, числа HP, щит, энергия отряда, фазы/баффы.
  - Очередь хода (портреты в `state.order`), подпись локации/этапа, номер хода, интро-баннер с названием сцены.
  - Всплывающие числа урона/лечения/щита, толчок арены при уроне, пульсация активного юнита и цели, подсветка выбранной цели.
  - Нижняя панель действий: кто ходит, энергия, две большие кнопки («Атака» и приём с расходом ⚡), режим выбора цели с отменой, ожидание хода врага; компактный тикер последних событий; итоговый экран победы/поражения.
  - Сервер: в `UnitSpec` добавлены `art`, `cardId`, `heroineId`; `heroSpec` их заполняет. Числа боя v1 не менялись.
- Временные ассеты (пометить «на первое время»): `public/art/battle/` — 10 фонов (`bg-*.webp`) и 19 портретов врагов (`en-*.webp`), всего ~350 КБ. Сгенерированы бесплатными генераторами без ключа: встроенный генератор и Pollinations.ai; сжаты в WebP через Pillow. Пояснение в `public/art/battle/CREDITS.txt`. Заменить на финальный арт перед релизом.
- Тесты: `server/battle-scenes.test.ts` (вариативность сцен/погоды, наличие всех артов врагов, подписи этапов) + проверка `art/heroineId/cardId` в `social.test.ts`; `bun test` 102 pass / 0 fail.
- Превью задеплоено, бой проверен в браузере 390×844: старт боя, выбор цели, ход врага, урон/лог, победа и возврат. Production не трогали.
- Backlog: заменить временные фоны/портреты врагов на финальный арт; при желании — отдельные спрайты-анимации (idle/attack/hit) вместо CSS-эффектов.

## Ревью кода и исправления перед релизом (2026-12-17)
- Найдены и исправлены баги:
  1. `server/stars.ts` — возврат Stars не вызывал Telegram `refundStarPayment`: `Number("tg:123")` давал NaN. Теперь числовой id извлекается из префикса `tg:`.
  2. `server/telegram-worker.ts`, `server/notify.ts` — бот хранил `/notify` и сообщения поддержки под числовым id, а игра — под `tg:<id>`; вечерние напоминания отправляли `chat_id: "tg:<id>"`. Теперь id игрока единый `tg:<id>`, а в Telegram уходит числовой chat_id.
  3. `server/telegram-worker.ts` — `setupBot` больше не ставит `drop_pending_updates: true`, чтобы повторная настройка не теряла платежи и возвраты.
  4. `server/game-worker.ts` — `openChest` засчитывал квест «шкатулка» до проверки оплаты; `pickFromOffer` теперь атомарно помечает шкатулку использованной (защита от двух карт из одной шкатулки).
  5. `server/battle-worker.ts` — шаг боя сохраняется атомарно по `seq` и статусу `active`, чтобы параллельный запрос не выдал награды дважды.
  6. `server/quests.ts` — клейм задания через `INSERT OR IGNORE` (защита от двойной награды).
  7. `server/worker.ts` — `POST /api/profile` передаёт тело как есть (раньше при отсутствии поля main очищался); `/api/night/:id` декодирует id.
  8. `server/profile.ts` — повреждённый JSON витрины больше не роняет профиль (500).
- Тесты: 104 pass / 0 fail; smoke OK. Воркер пересобран (`worker/index.js`).
