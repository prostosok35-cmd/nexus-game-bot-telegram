# NoYume: как поднять качество и вовлечение (исследование, декабрь 2026)

Цель: игра должна читаться как «сделано человеком с помощью ИИ», а не «сгенерировано ИИ»,
и должна давать причины возвращаться каждый день. Ниже — выводы из внешних источников
и конкретные шаги под текущую сборку NoYume (Telegram Mini App, 31 героиня, PvE, магазин, Stars).

---

## 1. «Сделано человеком»: что именно считывают игроки

**Главный вывод:** слоп — это не наличие ИИ, а отсутствие авторского суждения.
«AI slop — это арт, который сделал генератор и который никто не довёл до конца»
(https://retrostylegames.com/blog/ai-slop-in-games/). Игроки судят по вложенности усилий.

Что ловят в первую очередь:

- **Лица, руки, логотипы, key art** — почти всегда выдают генерацию; фоны и текстуры держатся лучше.
  Правило: там, где игрок смотрит пристально, финальное слово за человеком
  (https://retrostylegames.com/blog/ai-slop-in-games/).
- **UI-дефолты:** бессмысленные градиенты, «почти одинаковые» отступы, все элементы равного веса,
  дефолтные шрифты, карточки в карточках, копирайт «Unlock your potential»
  (https://www.memorisely.com/blog/how-to-stop-ai-slop-in-your-ui).
- **Сырые вставки генерации** в тексте/локализации — самый быстрый путь к ярлыку
  (The Alters: https://www.eurogamer.net/the-alters-studio-responds-to-generative-ai-criticism-saying-use-was-temporary-or-very-limited).
- **Неотёсанные анимации и звук** читаются как «усилий не приложено»
  (Vapor World: https://www.gamesradar.com/games/action/after-25-percent-positive-steam-reviews-soulslike-dev-realizes-people-hate-ai-slop-and-admits-if-it-looks-like-the-effort-is-not-there-that-is-a-fair-reading-of-what-is-on-screen).
- **Скрытность.** Игры, раскрывающие генеративный ИИ, получают более низкий процент рекомендаций,
  если контент не доведён (анализ 508 192 отзывов Steam: https://dl.acm.org/doi/10.1145/3831347).
  Но прозрачность + доказательства процесса (devlog, таймлапсы) снимают подозрения
  (https://www.creativebloq.com/3d/video-game-design/how-should-game-developers-respond-to-ai-art-accusations).

Что делать (по источникам):

1. **Стайлшит до генерации, а не после.** Единая палитра, шрифты, правила света, запрет «ещё одного стиля».
2. **Ручная доводка ключевых точек:** лица, руки, key art, иконки, экран боя, экран победы.
3. **Типографика как быстрый анти-слоп ход:** один display-шрифт + один текстовый, консистентно
   (https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c).
4. **Авторский текст.** Любой AI-драфт проходит редактора и проверку на лор. Кейс Paradox:
   «ИИ — инструмент разработчика, а не разработчик»
   (https://www.gamesindustry.biz/paradox-explains-how-ai-is-used-in-development-workflows-following-crusader-kings-3-dlc-backlash).
5. **Прозрачность процесса:** страница «как сделана игра», devlog, кредиты, правило
   «ни одна генерация не выходит без ручной доводки» (пример: https://www.mutatefightpurr.com/ai.html).
6. **Комьюнити как QA:** канал «найди артефакт» — игроки приносят мелочи, вы правите.

Для NoYume сейчас: арт 31 героини сделан генератором (файлы PixAI). Это главный риск.
Нужен ручной проход по лицам/рукам/кадрам, единый грейд и честная страница об авторстве.

---

## 2. Вовлечение в Telegram Mini Apps

Бенчмарки (вендорские, официальных нет): D1 15–20%, D7 8–10%; «TMA умирают на 7-й день»
(https://monetag.com/blog/telegram-mini-app-metrics/, https://www.chainpeak.io/blog/telegram-mini-app-growth-playbook/).

Работает:

- **Ежедневный ритуал + стрик с прощающим днём.** Один пропуск в неделю не ломает стрик;
  мягкое восстановление лучше обнуления (https://tapcogame.io/article-telegram-retention-loops).
- **Уведомления только через бота.** Своих пушей у Mini App нет; нужно разрешение
  (`requestWriteAccess`, `allows_write_to_pm`), просить в естественный момент, не на старте
  (https://oneswitch.ru/en/blog/uvedleniya-v-telegram-mini-app — см. также
  https://core.telegram.org/bots/webapps). Рекомендация гайда TON: не больше одного
  retention-пуша в 24 часа, окно 17:00–19:00 по локальному времени, в каждом — кнопка запуска
  (https://tapps.center/TON-Ecosystem-Best%20Practices.pdf).
- **Иконка на домашнем экране** (`addToHomeScreen`) — просить после первой победы, не на первом запуске.
- **Шеринг как петля:** `shareMessage` / `savePreparedInlineMessage` (Bot API 8.0),
  `shareToStory`, `switchInlineQuery`; у каждого варианта — свой source-тег
  (https://core.telegram.org/bots/webapps, https://moonetix.com/academy/strategy/grow-telegram-mini-app).
- **Лидерборды и социальные структуры.** Публичный счёт провоцирует конкуренцию; командные
  механики удерживают сильнее соло-прогресса (https://magnetto.com/blog/viral-gaming-mechanics-on-telegram-mini-apps).
- **Рефералы/Affiliate:** официальные программы Telegram, комиссия Stars с покупок приглашённых
  (https://telegram.org/tour/affiliate-programs). Виральность ниже 1 без платного трафика — норма
  (K-factor ~0,58 в кейсе WhisprMe: https://dev.to/haskelldev/how-i-built-a-referral-system-that-pays-users-in-telegram-stars-and-actually-drives-growth-cil).
- **Ритм ивентов:** 2–3 повторяющихся формата в неделю, сезон каждые 4–8 недель
  (https://www.promoteapp-reviews.com/community-building-and-retention-strategies-for-telegram-miniapps).
- **Осторожно с tap-only петлями:** Hamster Kombat 300M → 40,9M после airdrop; удержание строят до запуска
  (https://surgence.io/blog/telegram-mini-apps).

Для NoYume уже есть: печать, ночь, задания, память, фарм, башня, испытания. Не хватает:
стрика, уведомлений, шеринга ночи/побед, лидербордов, сезонного ритма, рефералов.

---

## 3. Контент аниме-коллекционок: что цепляет

- Главный мотив — **история и персонажи**, а не рулетка: 80% опрошенных гача-игроков
  (https://www.theseus.fi/bitstream/handle/10024/908918/Halonen_Juho.pdf?sequence=2).
- Персонаж — «краеугольный камень»: владение открывает био, голосовые линии, профиль;
  игроки называют получение «coming home», а себя «-main». Отношения между персонажами
  иногда важнее самих персонажей; пауэркрип и забвение старых героинь убивают привязанность
  (https://dl.acm.org/doi/full/10.1145/3831332).
- **Ивэнт-сюжет без архива исчезает навсегда** — новые игроки теряют связь (там же).
- Дешёвый и ценный контент (по возрастанию стоимости):
  1. **Текстовые бонд-чаты** (MomoTalk в Blue Archive: 3–4 ветки на персонажа, открываются по Affection,
     награда — внутренняя валюта): https://bluearchive.wiki/wiki/MomoTalk
  2. **Один «лобби»-экран на героиню** как награда за привязанность
     (https://bluearchive.wiki/wiki/Memorial_Lobby).
  3. **Голосовые/текстовые линии и дни рождения** — календарь контента сам себя наполняет.
  4. **Сезонные арки с архивом.**
  5. **Коллекционные цели:** сеты, нумерованные лимитки, шарды-крафт, награда за 100% коллекции.
  6. **Публикация шансов + pity + «дубликат не в мусор»** (AnyDeck публикует 59/27/9,5/4/0,5%:
     https://minitelegram.com/en/apps/anydeck).
  7. **Фан-кит и конкурсы:** категории «скриншот из игры», косплей, эдит — почти нулевая стоимость
     (Blue Archive: https://bluearchive.gg/blue-archive-5th-anniversary-community-contest-special-anniversary-illustration).
  8. **Мини-игра на переиспользовании ассетов** (Nikke Advise — вопрос про персонажа:
     https://www.prydwen.gg/nikke/guides/bond-ranks).
  9. **Тир-лист/билд-хаб, отданный сообществу** (https://game8.co/games/Honkai-Star-Rail/archives/565241).
  10. **Витрина профиля и «мой main»** — социальный флекс дешевле ивэнта.
  11. **Один клип 15–30 сек + трек** под Shorts/эдиты.

Для NoYume: у героинь уже есть по 2 авторские строки — это хороший фундамент.
Дальше: бонд-чаты, дни рождения, «мой main» в профиле, архив историй, конкурс скриншотов.

---

## 4. Stars: правила и деньги

- Цифровое — только Stars (`currency: "XTR"`, пустой `provider_token`); иначе Mini App
  не показывается мобильным пользователям (https://core.telegram.org/bots/payments-stars).
- Обязательны `/terms`, `/support`, **`/paysupport`** и фраза, что поддержка Telegram
  не занимается покупками в боте (там же).
- Возврат делает разработчик: `refundStarPayment`; при возврате приходит `refunded_payment`,
  доступ надо отзывать (https://core.telegram.org/bots/api#refundstarpayment).
- Telegram **не рекомендует** продавать необратимые цифровые предметы из-за чарджбэков
  (https://telegram.org/tos/bot-developers). Наши портреты отзываются при возврате — это правильно.
- Платные лутбоксы: прямого запрета в ToS нет, но Apple 3.1.1 / Google Play требуют раскрывать шансы
  до покупки; реклама гемблинга в Telegram Ads запрещена. Безопаснее прямые продажи + pity + открытые шансы
  (https://developer.apple.com/app-store/review/guidelines/).
- Подписка: `subscription_period` только 30 дней, цена ≤ 10 000★, продления приходят как
  `successful_payment` с `is_recurring` и `subscription_expiration_date`
  (https://core.telegram.org/bots/api/methods/createinvoicelink).
- Экономика: пользователь платит ~$0.02/★, разработчик получает $0.013/★ (~65%);
  холд 21 день, срок жизни 3 года (https://telegram.org/tos/bot-developers).
- Что продаётся: косметика (конверсия 3–15% MAU), battle pass/сезонка, monthly card,
  прямые персонажи (высокий ARPPU, но риск чарджбэков), расходуемая валюта
  (https://telegram.a2ex.cc/guides/mini-app-monetization-patterns/).
- Психология: первый чек < 100★, лестница 49 → 149 → 499 → 1 499★; 90% покупок — в день 0,
  но хард-пейвол на первой сессии убивает конверсию; оффер показывать после первой ценности
  (https://omisoft.net/blog/how-to-monetize-telegram-mini-app).

Для NoYume: добавить `/paysupport`, `/terms`, `/support`, обработку `refunded_payment`,
дешёвый первый товар (50★ «Свет зала» уже есть), 30-дневную подписку как альтернативу пропуску,
и не продавать «вечные» дорогие предметы без возможности отзыва.

---

## 5. План для NoYume по приоритетам

### P0 — «человечность» (2–3 недели работы, без нового геймплея)

1. **Аудит арта:** ручной проход по 31 героине — лица, руки, кадрирование, единый грейд.
   Заменить/перерисовать проблемные. Завести стайлшит (палитра, свет, кроп, запреты).
2. **Авторский текст:** у каждой героини 3–5 строк голоса (бой, победа, поражение, подарок, ночь),
   день рождения, «цитата дня». Редакторский проход по всем строкам, единый голос.
3. **Звук и микро-анимации:** 6–8 коротких звуков (тап, шкатулка, победа, поражение, покупка,
   печать, уведомление) + кнопка «выключить звук»; довести анимации ударов и наград.
4. **Страница «Как сделана игра»** + devlog-посты: что делал человек, что ИИ, кто отвечает за качество.
5. **Кредиты и «найди артефакт»:** канал/форма, куда игроки приносят странности.

### P1 — удержание (следующие 3–4 недели)

6. **Стрик входа** с одним прощающим днём и мягким восстановлением; награда растёт 7/14/28 дней.
7. **Уведомления бота:** opt-in через `requestWriteAccess` в момент награды; 1 сообщение в сутки,
   локальное 17:00–19:00, кнопка запуска, сегменты «пропустил день» / «не был неделю».
8. **Иконка на домашний экран** после первой победы + **шеринг ночи** (`shareMessage`/`shareToStory`)
   с source-тегами и красивой карточкой зала.
9. **Бонд-чаты героинь:** 3 коротких диалога на героиню, открываются по «привязанности»
   (очки за бои с ней), награда — искры/эхо. Самый дешёвый ежедневный повод заходить.
10. **Дни рождения героинь** + календарь: небольшой бонус и особая строка в этот день.
11. **Витрина профиля:** 3 карточки, «мой main», купленная косметика видна другим.

### P2 — контент и сообщество (месяц+)

12. **Недельный ивент** с модификатором + **архив историй** (иначе контент исчезает).
13. **Лидерборды:** этажи башни, искры за неделю, испытания — по когортам, недельные снапшоты.
14. **Фан-кит и конкурс** (скриншот из игры, косметика в призах), генератор аватарки с шарингом.
15. **Рефералы/Affiliate** Telegram с комиссией Stars.
16. **Тир-лист/билд-хаб** для сообщества.

### Монетизация (параллельно P1)

17. `/paysupport`, `/terms`, `/support`; обработка `refunded_payment` в вебхуке.
18. Дешёвый первый товар (49–99★), 30-дневная подписка как «месячная карта».
19. Раскрытые шансы и pity уже есть — сохранить; никаких платных случайных шкатулок.

### Метрики

D1/D7/D30, доля забирающих дневную награду, длина стрика, доля шерингов, конверсия в первую
покупку (день 0), доля активных пропусков, возвраты.

---

## 6. Источники (основные)

- AI slop в играх: https://retrostylegames.com/blog/ai-slop-in-games/ · https://pokeindie.com/blog/what-ai-slop-really-means-in-game-development
- UI-слоп: https://www.memorisely.com/blog/how-to-stop-ai-slop-in-your-ui · https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c
- Кейсы студий: https://www.eurogamer.net/the-alters-studio-responds-to-generative-ai-criticism-saying-use-was-temporary-or-very-limited · https://www.gamesradar.com/games/action/after-25-percent-positive-steam-reviews-soulslike-dev-realizes-people-hate-ai-slop-and-admits-if-it-looks-like-the-effort-is-not-there-that-is-a-fair-reading-of-what-is-on-screen
- Прозрачность: https://www.mutatefightpurr.com/ai.html · https://www.creativebloq.com/3d/video-game-design/how-should-game-developers-respond-to-ai-art-accusations
- TMA-метрики и рост: https://monetag.com/blog/telegram-mini-app-metrics/ · https://www.chainpeak.io/blog/telegram-mini-app-growth-playbook/ · https://surgence.io/blog/telegram-mini-apps
- Стрики и уведомления: https://tapcogame.io/article-telegram-retention-loops · https://oneswitch.ru/en/blog/uvedleniya-v-telegram-mini-app · https://tapps.center/TON-Ecosystem-Best%20Practices.pdf
- Telegram Web Apps API: https://core.telegram.org/bots/webapps
- Аниме-гача и контент: https://dl.acm.org/doi/full/10.1145/3831332 · https://bluearchive.wiki/wiki/MomoTalk · https://www.theseus.fi/bitstream/handle/10024/908918/Halonen_Juho.pdf?sequence=2
- Stars: https://core.telegram.org/bots/payments-stars · https://telegram.org/tos/bot-developers · https://core.telegram.org/bots/api/methods/createinvoicelink · https://telegram.a2ex.cc/guides/mini-app-monetization-patterns/
