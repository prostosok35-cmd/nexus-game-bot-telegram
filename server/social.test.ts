// Тесты итерации 6: бонд-чаты, профиль и main, лидерборды, недельные события и архив.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer, stateView, ApiError } from "./game-worker";
import { setTeam, startBattleApi, battleAction } from "./battle-worker";
import { bondsCoverage, bondsView, bondEvent, openBond } from "./bonds";
import { profileView, saveProfile, publicProfile } from "./profile";
import { leaderboardsView, weekInfo, weekSnapshot, isoWeekOf } from "./leaderboards";
import { eventsView, claimEventGoal, eventsCoverage } from "./events";
import { eventForWeek } from "../content/events";


function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

async function fail(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await p;
    return { status: 0, message: "no error" };
  } catch (e) {
    return { status: (e as ApiError).status ?? 0, message: (e as Error).message };
  }
}

async function ownCard(store: D1Store, playerId: string, cardId: string, source = "test") {
  await store.run(
    "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, ?5)",
    `${playerId}-${cardId}`,
    playerId,
    cardId,
    Date.now(),
    source,
  );
  await store.run(
    "INSERT OR IGNORE INTO album (player_id, card_id, first_at, source) VALUES (?1, ?2, ?3, ?4)",
    playerId,
    cardId,
    Date.now(),
    source,
  );
}

describe("бонд-чаты (6.1)", () => {
  test("у всех 31 героини по 3 главы с порогами 1/5/12 и живыми строками", () => {
    const cov = bondsCoverage();
    expect(cov.missing).toEqual([]);
    expect(cov.badNeeds).toEqual([]);
    expect(cov.heroines).toBe(31);
    expect(cov.total).toBe(93);
  });

  test("победа с героиней в отряде даёт привязанность; главы открываются по порогам и платят один раз", async () => {
    const store = makeStore();
    const p = await ensurePlayer(store, "b1", { name: "Бонд" });
    await ownCard(store, "b1", "raiden-1");
    await ownCard(store, "b1", "ganyu-1");

    await bondEvent(store, "b1", ["raiden-1", "raiden-1", "ganyu-1"]);
    const row = await store.get<{ wins: number }>(
      "SELECT wins FROM heroine_wins WHERE player_id = 'b1' AND heroine_id = 'raiden'",
    );
    expect(row?.wins).toBe(1);
    const ganyu = await store.get<{ wins: number }>(
      "SELECT wins FROM heroine_wins WHERE player_id = 'b1' AND heroine_id = 'ganyu'",
    );
    expect(ganyu?.wins).toBe(1);

    const view = await bondsView(store, "b1");
    const raiden = view.heroines.find((h) => h.heroineId === "raiden")!;
    expect(raiden.chapters.map((c) => c.unlocked)).toEqual([true, false, false]);
    expect(raiden.unread).toBe(1);
    expect(view.totalUnread).toBeGreaterThanOrEqual(2);

    const locked = await fail(openBond(store, "b1", "raiden", 2));
    expect(locked.status).toBe(400);
    expect(locked.message).toContain("5 побед");

    const before = p.sparks;
    const opened = await openBond(store, "b1", "raiden", 1);
    expect(opened.firstRead).toBe(true);
    expect(opened.gained).toEqual({ sparks: 40, echo: 0 });
    expect(opened.sparks).toBe(before + 40);
    expect(opened.messages.length).toBeGreaterThanOrEqual(3);
    expect(opened.messages.some((m) => m.from === "h")).toBe(true);

    const again = await openBond(store, "b1", "raiden", 1);
    expect(again.firstRead).toBe(false);
    expect(again.gained).toEqual({ sparks: 0, echo: 0 });
    expect(again.sparks).toBe(before + 40);

    for (let i = 0; i < 4; i++) await bondEvent(store, "b1", ["raiden-1"]);
    const second = await openBond(store, "b1", "raiden", 2);
    expect(second.firstRead).toBe(true);
    expect(second.gained).toEqual({ sparks: 60, echo: 1 });
    expect(second.echo).toBe(1);
  });

  test("победа в настоящем бою засчитывается героиням отряда", async () => {
    const store = makeStore();
    await ensurePlayer(store, "battle-bond", { name: "Боец" });
    await ownCard(store, "battle-bond", "raiden-1");
    await ownCard(store, "battle-bond", "ganyu-1");
    await ownCard(store, "battle-bond", "dehya-1");
    await setTeam(store, "battle-bond", ["battle-bond-raiden-1", "battle-bond-ganyu-1", "battle-bond-dehya-1"]);
    const started = await startBattleApi(store, "battle-bond", "ch1-1", "normal");
    // Боевой экран получает арт героини и её карточку прямо из спецификации юнита.
    expect(started.state.specs.h0.art).toContain("/art/");
    expect(started.state.specs.h0.heroineId).toBe("raiden");
    expect(started.state.specs.h0.cardId).toBe("raiden-1");
    let s = started.state;
    for (let step = 0; step < 500; step++) {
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
      const res = await battleAction(store, "battle-bond", started.battleId, {
        type,
        unitIdx: s.cursor,
        targetIdx,
      });
      s = res.state;
      if (res.status !== "active") break;
    }
    expect(s.status).toBe("win");
    const wins = await store.all<{ heroine_id: string; wins: number }>(
      "SELECT heroine_id, wins FROM heroine_wins WHERE player_id = 'battle-bond' ORDER BY heroine_id",
    );
    expect(wins.map((w) => w.heroine_id)).toEqual(["dehya", "ganyu", "raiden"]);
    expect(wins.every((w) => w.wins === 1)).toBe(true);
  });
});

describe("профиль и «мой main» (6.2)", () => {
  test("витрина из трёх карточек и main выбираются только из своих карточек", async () => {
    const store = makeStore();
    await ensurePlayer(store, "pf1", { name: "Витрина" });
    await ownCard(store, "pf1", "raiden-1");
    await ownCard(store, "pf1", "gura-1");
    const view = await profileView(store, "pf1");
    expect(view.main).toBeNull();
    expect(view.showcase).toEqual([null, null, null]);
    expect(view.ownedCards?.length).toBe(2);

    const saved = await saveProfile(store, "pf1", { mainCardId: "raiden-1", showcase: ["raiden-1", "gura-1"] });
    expect(saved.main).toMatchObject({ id: "raiden-1", heroine: "raiden", art: "/art/from-PixAI-2084917845742149500.jpg" });
    expect(saved.showcase.map((c) => (c ? c.id : null))).toEqual(["raiden-1", "gura-1", null]);
    expect(saved.stats.albumOwned).toBe(2);

    const unowned = await fail(saveProfile(store, "pf1", { mainCardId: "asuna-1", showcase: [] }));
    expect(unowned.status).toBe(400);
    const tooMany = await fail(saveProfile(store, "pf1", { showcase: ["raiden-1", "raiden-1", "gura-1", "gura-1"] }));
    expect(tooMany.status).toBe(400);
    const dup = await saveProfile(store, "pf1", { showcase: ["raiden-1", "raiden-1", "gura-1"] });
    expect(dup.showcase.map((c) => (c ? c.id : null))).toEqual(["raiden-1", "gura-1", null]);

    const pub = await publicProfile(store, "pf1");
    expect(pub?.main?.id).toBe("raiden-1");
    expect(pub?.ownedCards).toBeUndefined();
    expect(await publicProfile(store, "nobody")).toBeNull();
  });
});

describe("лидерборды (6.3)", () => {
  test("неделя начинается в понедельник UTC; доски считают башню, искры за неделю и испытания по когортам", async () => {
    const now = Date.UTC(2026, 11, 16, 12, 0, 0); // среда, 16 декабря 2026
    const w = weekInfo(now);
    expect(w.start).toBe(Date.UTC(2026, 11, 14, 0, 0, 0));
    expect(w.end).toBe(Date.UTC(2026, 11, 21, 0, 0, 0));
    expect(w.key).toBe("2026-W51");

    const store = makeStore();
    for (const [id, createdAt] of [
      ["lb1", Date.UTC(2026, 11, 15, 10, 0, 0)],
      ["lb2", Date.UTC(2026, 11, 1, 10, 0, 0)],
      ["lb3", Date.UTC(2026, 11, 15, 12, 0, 0)],
    ] as const) {
      await ensurePlayer(store, id, { name: id.toUpperCase() });
      await store.run("UPDATE players SET created_at = ?1 WHERE id = ?2", createdAt, id);
    }
    await ownCard(store, "lb1", "raiden-1");
    await saveProfile(store, "lb1", { mainCardId: "raiden-1", showcase: ["raiden-1"] });

    // Башня: lb2 выше всех, в когорте lb1 выше lb3.
    await store.run("INSERT INTO tower_progress (player_id, floor, updated_at) VALUES ('lb1', 3, ?1)", now);
    await store.run("INSERT INTO tower_progress (player_id, floor, updated_at) VALUES ('lb2', 5, ?1)", now);
    await store.run("INSERT INTO tower_progress (player_id, floor, updated_at) VALUES ('lb3', 2, ?1)", now);
    // Искры за неделю: старая запись lb1 не в счёт.
    const addLedger = (pid: string, delta: number, at: number) =>
      store.run(
        "INSERT INTO spark_ledger (player_id, delta, source, ref, balance_after, at) VALUES (?1, ?2, 'test', '', 0, ?3)",
        pid,
        delta,
        at,
      );
    await addLedger("lb1", 500, w.start - 1000);
    await addLedger("lb1", 100, w.start + 1000);
    await addLedger("lb2", 50, w.start + 2000);
    // Испытания: у lb3 больше всех закрытых шагов.
    await store.run("INSERT INTO trial_progress (player_id, heroine_id, step, progress, claimed) VALUES ('lb1', 'raiden', 1, 1, 1)");
    await store.run("INSERT INTO trial_progress (player_id, heroine_id, step, progress, claimed) VALUES ('lb3', 'raiden', 1, 1, 1)");
    await store.run("INSERT INTO trial_progress (player_id, heroine_id, step, progress, claimed) VALUES ('lb3', 'raiden', 2, 1, 1)");

    const view = await leaderboardsView(store, "lb1", now);
    expect(view.week.key).toBe("2026-W51");
    expect(view.cohort.size).toBe(2);
    expect(view.boards.tower.all.top.map((r) => [r.playerId, r.score])).toEqual([
      ["lb2", 5],
      ["lb1", 3],
      ["lb3", 2],
    ]);
    expect(view.boards.tower.cohort.top.map((r) => [r.playerId, r.rank])).toEqual([
      ["lb1", 1],
      ["lb3", 2],
    ]);
    expect(view.boards.tower.all.top[1]).toMatchObject({ isMe: true, main: { id: "raiden-1" } });
    expect(view.boards.sparks.all.top.map((r) => [r.playerId, r.score])).toEqual([
      ["lb1", 100],
      ["lb2", 50],
    ]);
    expect(view.boards.trials.all.top.map((r) => [r.playerId, r.score])).toEqual([
      ["lb3", 2],
      ["lb1", 1],
    ]);
    expect(view.boards.tower.cohort.me).toEqual({ rank: 1, score: 3 });

    // Недельные снапшоты сохраняются для архива.
    const snap = await weekSnapshot(store, w.key, "sparks", 3);
    expect(snap.map((s) => [s.rank, s.name, s.score])).toEqual([
      [1, "LB1", 100],
      [2, "LB2", 50],
    ]);
    expect(snap[0].main?.art).toContain("/art/");
  });
});

async function seedGoal(store: D1Store, playerId: string, kind: string, n: number, now: number) {
  const m = now - 1000;
  if (kind === "wins") {
    for (let i = 0; i < n; i++) {
      await store.run(
        "INSERT OR REPLACE INTO battle_results (battle_id, player_id, stage_id, win, rewards, at) VALUES (?1, ?2, 'ch1-1', 1, '{}', ?3)",
        `${playerId}-w-${i}`,
        playerId,
        m,
      );
    }
    return;
  }
  {
    if (kind === "chests") {
      for (let i = 0; i < n; i++) {
        await store.run(
          "INSERT INTO offers (id, player_id, kind, cards, created_at, used) VALUES (?1, ?2, 'spark', '[]', ?3, 1)",
          `${playerId}-c-${i}`,
          playerId,
          m,
        );
      }
    } else if (kind === "seals") {
      for (let i = 0; i < n; i++) {
        await store.run(
          "INSERT INTO spark_ledger (player_id, delta, source, ref, balance_after, at) VALUES (?1, 40, 'seal', '', 0, ?2)",
          playerId,
          m - i,
        );
      }
    } else if (kind === "neighbours") {
      const w = weekInfo(now);
      for (let i = 0; i < n; i++) {
        await store.run(
          "INSERT OR IGNORE INTO hall_seals (player_id, hall_id, day, at) VALUES (?1, ?2, ?3, ?4)",
          playerId,
          `hall-${i}`,
          w.startDay,
          m,
        );
      }
    } else if (kind === "night") {
      for (let i = 0; i < n; i++) {
        await store.run(
          "INSERT OR IGNORE INTO nights (id, player_id, day, theme_id, cards, hits, score, best, published_at) VALUES (?1, ?2, ?3, 'moon', '[]', 0, 10, 10, ?4)",
          `${playerId}-n-${i}`,
          playerId,
          `2026-12-1${i}`,
          m,
        );
      }
    } else if (kind === "memory") {
      const w = weekInfo(now);
      for (let i = 0; i < n; i++) {
        await store.run(
          "INSERT OR REPLACE INTO memory_days (player_id, day, game_no, seq, started_at, status, score) VALUES (?1, ?2, ?3, '[]', ?4, 'done', 0)",
          playerId,
          w.startDay,
          i + 1,
          m,
        );
      }
    } else if (kind === "towerFloor") {
      await store.run(
        "INSERT OR REPLACE INTO tower_progress (player_id, floor, updated_at) VALUES (?1, ?2, ?3)",
        playerId,
        n,
        m,
      );
    }
  }
}

describe("недельные события и архив (6.4)", () => {
  test("восемь событий с тремя заданиями, летописью и живыми наградами", () => {
    const cov = eventsCoverage(8);
    expect(cov.bad).toEqual([]);
    expect(cov.events).toBe(8);
  });

  test("прогресс считается по действиям, награда выдаётся один раз, архив хранит 8 прошлых недель", async () => {
    const now = Date.UTC(2026, 11, 16, 12, 0, 0);
    const week = weekInfo(now);
    const ev = eventForWeek(isoWeekOf(week.start));
    const store = makeStore();
    await ensurePlayer(store, "ev1", { name: "Событие" });

    const initial = await eventsView(store, "ev1", now);
    expect(initial.current.eventId).toBe(ev.id);
    expect(initial.current.goals.length).toBe(3);
    expect(initial.current.goals.every((g) => g.progress === 0 && !g.ready)).toBe(true);
    expect(initial.archive.length).toBe(8);
    expect(initial.archive.every((a) => a.story.length > 80 && a.goals.length === 3)).toBe(true);

    const firstGoal = ev.goals[0];
    const notReady = await fail(claimEventGoal(store, "ev1", firstGoal.id, now));
    expect(notReady.status).toBe(400);

    await seedGoal(store, "ev1", firstGoal.kind, firstGoal.goal, now);
    const before = (await stateView(store, await ensurePlayer(store, "ev1"), "dev")).player.sparks;
    const claimed = await claimEventGoal(store, "ev1", firstGoal.id, now);
    expect(claimed.gained).toEqual({ sparks: firstGoal.sparks, echo: firstGoal.echo });
    expect(claimed.sparks).toBe(before + firstGoal.sparks);
    expect(claimed.echo).toBe(firstGoal.echo);

    const again = await fail(claimEventGoal(store, "ev1", firstGoal.id, now));
    expect(again.status).toBe(409);

    const after = await eventsView(store, "ev1", now);
    const g = after.current.goals.find((x) => x.id === firstGoal.id)!;
    expect(g).toMatchObject({ claimed: true, ready: false, progress: firstGoal.goal });
    expect(after.current.claimedCount).toBe(1);
    expect(after.current.done).toBe(false);
  });
});
