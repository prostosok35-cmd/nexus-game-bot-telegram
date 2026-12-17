// Тесты итерации 5: авторские строки, дни рождения, серия печатей, напоминания,
// команды бота, возврат по вебхуку.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer, stateView, dailySeal, manifestCard } from "./game-worker";
import { HEROINES } from "./content";
import { HEROINE_VOICES } from "../content/voices";
import { voicesCoverage, birthdayView, claimBirthday, battleVoiceLine, lineOfNight } from "./voices";
import { touchStreak, streakView, milestoneBonus } from "./streak";
import { setNotify, notifyEnabled, runEveningNotify } from "./notify";
import { ledgerView } from "./economy";
import { battleAction, setTeam, startBattleApi } from "./battle-worker";
import { createDevInvoice, devPay, starsPaymentsView, starsView } from "./stars";
import { checkCronSecret, handleUpdate, webhookSecret } from "./telegram-worker";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

async function fail(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
    return { status: 0, message: "no error" };
  } catch (e) {
    return { status: (e as { status?: number }).status ?? 0, message: (e as Error).message };
  }
}

describe("авторские строки героинь (5.1)", () => {
  test("у всех 31 героини есть победа, поражение, подарок, ночная строка и дата рождения", () => {
    const cov = voicesCoverage();
    expect(cov.missing).toEqual([]);
    expect(cov.heroines).toBe(31);
    expect(cov.voices).toBe(31);
    for (const h of HEROINES) {
      const v = HEROINE_VOICES[h.id];
      expect(v.win.length).toBeGreaterThan(8);
      expect(v.lose.length).toBeGreaterThan(8);
      expect(v.gift.length).toBeGreaterThan(8);
      expect(v.night.length).toBeGreaterThan(8);
      const [m, d] = v.birthday.split("-").map(Number);
      expect(m).toBeGreaterThanOrEqual(1);
      expect(m).toBeLessThanOrEqual(12);
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(31);
    }
  });

  test("бой возвращает строку героини на победу; manifest отдаёт строку-подарок", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1", { name: "Тест" });
    for (const [i, cardId] of ["raiden-1", "ganyu-1", "dehya-1"].entries()) {
      await store.run(
        "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, 'p1', ?2, 0, 1, 'test')",
        `i${i + 1}`,
        cardId,
      );
    }
    await setTeam(store, "p1", ["i1", "i2", "i3"]);
    const man = await manifestCard(store, (await store.get<{ id: string }>("SELECT id FROM players WHERE id = 'p1'"))! as never, "i1");
    expect(man.gift).toMatchObject({ heroineId: "raiden", line: HEROINE_VOICES.raiden.gift });

    const started = await startBattleApi(store, "p1", "ch1-1", "normal");
    let s = started.state;
    let res: Awaited<ReturnType<typeof battleAction>> | null = null;
    for (let steps = 0; steps < 500; steps++) {
      const actor = s.units.find((u) => u.uid === s.order[s.cursor])!;
      let targetIdx = s.cursor;
      let type: "basic" | "ability" = "basic";
      if (actor.side === "team") {
        targetIdx = s.order.findIndex((uid) => {
          const x = s.units.find((u) => u.uid === uid)!;
          return x.side === "enemy" && x.alive;
        });
        const active = s.specs[actor.uid].active;
        if (active.kind === "damage" && actor.energy >= active.cost) type = "ability";
      }
      res = await battleAction(store, "p1", started.battleId, { type, unitIdx: s.cursor, targetIdx });
      s = res.state;
      if (res.status !== "active") break;
    }
    expect(res!.status).toBe("win");
    expect(res!.voice).toMatchObject({ heroineId: "raiden", name: "Райдэн", line: HEROINE_VOICES.raiden.win });

    expect(battleVoiceLine("skirk", false)).toMatchObject({ heroineId: "skirk", line: HEROINE_VOICES.skirk.lose });
    expect(battleVoiceLine(undefined, true)).toBeNull();
    const lotn = lineOfNight(0);
    expect(lotn && HEROINE_VOICES[lotn.heroineId].night).toBe(lotn!.line);
  });

  test("stateView отдаёт строку ночи и уведомления", async () => {
    const store = makeStore();
    const player = await ensurePlayer(store, "p1");
    const view = await stateView(store, player, "dev");
    expect(view.lineOfNight).toMatchObject({ line: expect.any(String) });
    expect(view.notify).toBe(false);
    expect(view.streak.current).toBe(0);
    expect(Array.isArray(view.birthdays)).toBe(true);
  });
});

describe("миграция старой базы (найдено на превью)", () => {
  test("старая таблица album без source получает колонку, выбор карты из шкатулки работает", async () => {
    const db = new Database(":memory:");
    db.run("CREATE TABLE album (player_id TEXT NOT NULL, card_id TEXT NOT NULL, first_at INTEGER NOT NULL, PRIMARY KEY (player_id, card_id))");
    const store = new D1Store(new SqliteD1(db) as unknown as D1Database);
    const player = await ensurePlayer(store, "p1", { name: "Старый" });
    const cols = await store.all<{ name: string }>("SELECT name FROM pragma_table_info('album')");
    expect(cols.some((c) => c.name === "source")).toBe(true);
    const { openChest, pickFromOffer } = await import("./game-worker");
    const opened = await openChest(store, player, "spark", "dev");
    const cardId = opened.offer.cards[0].id;
    const picked = await pickFromOffer(store, player, opened.offer.id, cardId);
    expect(picked.instanceId).toBeTruthy();
    const row = await store.get<{ card_id: string; source: string }>("SELECT card_id, source FROM album WHERE player_id = 'p1' AND card_id = ?1", cardId);
    expect(row).toMatchObject({ card_id: cardId, source: "chest" });
  });
});

describe("серия дневных печатей (5.2)", () => {
  test("первый день, подряд, прощающий день, срыв серии", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    let r = await touchStreak(store, "p1", "2026-03-01");
    expect(r).toMatchObject({ current: 1, best: 1, bonus: 0 });
    r = await touchStreak(store, "p1", "2026-03-02");
    expect(r.current).toBe(2);
    // пропуск одного дня прощается (один раз в неделю)
    r = await touchStreak(store, "p1", "2026-03-04");
    expect(r).toMatchObject({ current: 3, best: 3, graceUsed: true, bonus: 20 });
    expect(await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = 'p1'")).toMatchObject({ sparks: 620 });
    // второй пропуск на той же неделе сбрасывает серию
    r = await touchStreak(store, "p1", "2026-03-06");
    expect(r.current).toBe(1);
    expect(r.best).toBe(3);
    expect(r.graceUsed).toBe(false);
    // повтор в тот же день ничего не меняет
    const same = await touchStreak(store, "p1", "2026-03-06");
    expect(same.current).toBe(1);
    const view = await streakView(store, "p1", "2026-03-07");
    expect(view.current).toBe(1);
  });

  test("рубежи 7/14/28 и далее каждые 28 дней дают бонус; журнал пишет источник", async () => {
    expect(milestoneBonus(7)).toBe(50);
    expect(milestoneBonus(14)).toBe(100);
    expect(milestoneBonus(28)).toBe(200);
    expect(milestoneBonus(56)).toBe(200);
    expect(milestoneBonus(5)).toBe(0);

    const store = makeStore();
    await ensurePlayer(store, "p1");
    let r = await touchStreak(store, "p1", "2026-01-01");
    for (let i = 2; i <= 28; i++) {
      const day = new Date(Date.UTC(2026, 0, i)).toISOString().slice(0, 10);
      r = await touchStreak(store, "p1", day);
    }
    expect(r.current).toBe(28);
    expect(r.bonus).toBe(200);
    const { entries } = await ledgerView(store, "p1", 100);
    const streakEntries = entries.filter((e) => e.source === "streak");
    expect(streakEntries.length).toBe(4); // 3, 7, 14, 28
    expect(streakEntries.reduce((s, e) => s + e.delta, 0)).toBe(20 + 50 + 100 + 200);
  });

  test("дневная печать продолжает серию", async () => {
    const store = makeStore();
    const player = await ensurePlayer(store, "p1");
    const res = await dailySeal(store, player);
    expect(res.gained).toBe(40);
    expect(res.streak.current).toBe(1);
    expect(res.sparks).toBe(640);
    const view = await streakView(store, "p1");
    expect(view.current).toBe(1);
    expect(view.best).toBe(1);
  });
});

describe("дни рождения героинь (5.3)", () => {
  test("подарок только в день рождения, один раз в год, +50 искр", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    const day = "2026-07-07"; // Юмэ
    const view = await birthdayView(store, "p1", day);
    expect(view.length).toBe(1);
    expect(view[0]).toMatchObject({ heroineId: "yume", claimed: false, sparks: 50 });

    expect((await fail(claimBirthday(store, "p1", "raiden", day))).status).toBe(400);
    const res = await claimBirthday(store, "p1", "yume", day);
    expect(res).toMatchObject({ gained: 50, sparks: 650 });
    expect(res.echoLine?.line).toBe(HEROINE_VOICES.yume.gift);
    expect((await fail(claimBirthday(store, "p1", "yume", day))).status).toBe(409);
    expect((await ledgerView(store, "p1", 1)).entries[0]).toMatchObject({ source: "birthday", delta: 50, ref: "yume" });
    expect((await birthdayView(store, "p1", day))[0].claimed).toBe(true);
    // в другой день не показывается
    expect(await birthdayView(store, "p1", "2026-07-08")).toEqual([]);
    // в следующем году можно снова
    expect((await birthdayView(store, "p1", "2027-07-07"))[0].claimed).toBe(false);
  });
});

describe("напоминания бота (5.4)", () => {
  test("opt-in сохраняется; вечерний проход пишет один раз в сутки и только без печати", async () => {
    const store = makeStore();
    await ensurePlayer(store, "101", { name: "Соня" });
    await ensurePlayer(store, "102", { name: "Гость" });
    expect(await notifyEnabled(store, "101")).toBe(false);
    expect(await setNotify(store, "101", true)).toEqual({ enabled: true });
    expect(await notifyEnabled(store, "101")).toBe(true);
    await setNotify(store, "102", true);

    const calls: Array<{ url: string; body: any }> = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      calls.push({ url: String(input), body: init?.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }) as typeof fetch;
    try {
      // свежий игрок без печати — не спамим в первый день
      const fresh = await runEveningNotify(store, "123:tok", "https://game.test", "2026-12-16");
      expect(fresh).toMatchObject({ sent: 0, skipped: 2 });

      // состариваем игроков
      await store.run("UPDATE players SET created_at = created_at - 172800000");
      const first = await runEveningNotify(store, "123:tok", "https://game.test", "2026-12-16");
      expect(first).toMatchObject({ sent: 2, skipped: 0, failed: 0 });
      expect(calls.length).toBe(2);
      const msg = calls.find((c) => c.url.includes("sendMessage"))!.body;
      expect(msg.reply_markup.inline_keyboard[0][0].web_app.url).toBe("https://game.test");
      expect(msg.text).toContain("Печать");

      const second = await runEveningNotify(store, "123:tok", "https://game.test", "2026-12-16");
      expect(second.sent).toBe(0);

      // печать уже стоит — пропускаем
      await store.run("UPDATE players SET last_seal = '2026-12-17' WHERE id = '101'");
      const third = await runEveningNotify(store, "123:tok", "https://game.test", "2026-12-17");
      expect(third.sent).toBe(1);
      expect(calls[calls.length - 1].body.chat_id).toBe("102");
    } finally {
      globalThis.fetch = real;
    }
  });

  test("вечерний проход обходит всех игроков страницами и не теряет их после лимита страницы", async () => {
    const store = makeStore();
    const ids = ["201", "202", "203", "204", "205"];
    for (const id of ids) {
      await ensurePlayer(store, id, { name: `Игрок ${id}` });
      await setNotify(store, id, true);
    }
    await store.run("UPDATE players SET created_at = created_at - 172800000");
    const sentTo: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (_input: any, init?: any) => {
      sentTo.push(JSON.parse(init.body).chat_id);
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }) as typeof fetch;
    try {
      const res = await runEveningNotify(store, "123:tok", "https://game.test", "2026-12-18", 2);
      expect(res).toEqual({ sent: 5, skipped: 0, failed: 0 });
      expect(sentTo).toEqual(ids);
      const again = await runEveningNotify(store, "123:tok", "https://game.test", "2026-12-18", 2);
      expect(again.sent).toBe(0);
    } finally {
      globalThis.fetch = real;
    }
  });

  test("напоминание игроку tg:<id> уходит с числовым chat_id", async () => {
    const store = makeStore();
    await ensurePlayer(store, "tg:555", { name: "Гость" });
    await setNotify(store, "tg:555", true);
    await store.run("UPDATE players SET created_at = created_at - 172800000 WHERE id = 'tg:555'");
    const chats: unknown[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (_input: any, init?: any) => {
      chats.push(JSON.parse(init.body).chat_id);
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }) as typeof fetch;
    try {
      const res = await runEveningNotify(store, "123:tok", "https://game.test", "2026-12-19");
      expect(res).toEqual({ sent: 1, skipped: 0, failed: 0 });
      expect(chats).toEqual([555]);
    } finally {
      globalThis.fetch = real;
    }
  });

  test("секрет таймера: принимает отдельный ключ и webhook-секрет, отклоняет чужой и пустой", () => {
    const token = "123:tok";
    expect(checkCronSecret(webhookSecret(token), token, "dedicated-secret")).toBe(true);
    expect(checkCronSecret("dedicated-secret", token, "dedicated-secret")).toBe(true);
    expect(checkCronSecret("wrong", token, "dedicated-secret")).toBe(false);
    expect(checkCronSecret("", token, "dedicated-secret")).toBe(false);
    expect(checkCronSecret("", token, "")).toBe(false);
  });
});

describe("бот: команды и возвраты (5.5)", () => {
  test("/paysupport, /terms, /support отвечают текстом; обычное сообщение сохраняется в поддержку", async () => {
    const store = makeStore();
    const calls: Array<{ method: string; body: any }> = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      const method = String(input).split("/bot")[1]?.split("/")[1] ?? "";
      calls.push({ method, body: init?.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }) as typeof fetch;
    try {
      const base = { chat: { id: 77 }, from: { id: 77, first_name: "Тестер" } };
      await handleUpdate("123:tok", { update_id: 1, message: { ...base, text: "/terms" } }, "https://game.test", store);
      await handleUpdate("123:tok", { update_id: 2, message: { ...base, text: "/paysupport" } }, "https://game.test", store);
      await handleUpdate("123:tok", { update_id: 3, message: { ...base, text: "/support" } }, "https://game.test", store);
      await handleUpdate("123:tok", { update_id: 4, message: { ...base, text: "У меня не пришёл пропуск" } }, "https://game.test", store);
      const texts = calls.filter((c) => c.method === "sendMessage").map((c) => c.body.text as string);
      expect(texts.length).toBe(4);
      expect(texts[0]).toContain("Условия NoYume");
      expect(texts[1]).toContain("Поддержка Telegram звёзды за покупки в боте не возвращает");
      expect(texts[2]).toContain("Поддержка NoYume");
      expect(texts[3]).toContain("Сообщение передано");
      const saved = await store.get<{ text: string }>("SELECT text FROM support_messages WHERE player_id = 'tg:77'");
      expect(saved?.text).toBe("У меня не пришёл пропуск");
    } finally {
      globalThis.fetch = real;
    }
  });

  test("/notify переключает напоминания", async () => {
    const store = makeStore();
    await ensurePlayer(store, "77");
    const texts: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).includes("sendMessage")) texts.push(JSON.parse(init.body).text);
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }) as typeof fetch;
    try {
      await handleUpdate("123:tok", { update_id: 1, message: { chat: { id: 77 }, from: { id: 77 }, text: "/notify" } }, "https://g.test", store);
      expect(await notifyEnabled(store, "tg:77")).toBe(true);
      expect(texts[0]).toContain("Напоминания включены");
      await handleUpdate("123:tok", { update_id: 2, message: { chat: { id: 77 }, from: { id: 77 }, text: "/notify" } }, "https://g.test", store);
      expect(await notifyEnabled(store, "tg:77")).toBe(false);
      expect(texts[1]).toContain("Напоминания выключены");
    } finally {
      globalThis.fetch = real;
    }
  });

  test("вебхук refunded_payment помечает возврат и отзывает пропуск", async () => {
    const store = makeStore();
    await ensurePlayer(store, "77");
    const inv = await createDevInvoice(store, "77", "pass", "");
    await devPay(store, "77", inv.invoiceId);
    expect((await starsView(store, "77")).pass.active).toBe(true);
    const charge = `dev-${inv.invoiceId}`;
    const rp = { currency: "XTR", total_amount: 250, invoice_payload: `noyume-pay:${inv.invoiceId}`, telegram_payment_charge_id: charge };
    await handleUpdate("123:tok", { update_id: 1, message: { chat: { id: 77 }, refunded_payment: rp } }, "https://g.test", store);
    const hist = await starsPaymentsView(store, "77");
    expect(hist[0].status).toBe("refunded");
    expect(hist[0].refundedAt).toBeTruthy();
    expect((await starsView(store, "77")).pass.active).toBe(false);
    // повтор не ломает
    await handleUpdate("123:tok", { update_id: 2, message: { chat: { id: 77 }, refunded_payment: rp } }, "https://g.test", store);
    expect((await starsPaymentsView(store, "77"))[0].status).toBe("refunded");
  });
});
