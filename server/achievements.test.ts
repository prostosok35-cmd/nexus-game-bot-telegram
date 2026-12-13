// Тесты достижений v1 (задача 2.6): события, повторная выдача закрыта.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer } from "./game-worker";
import { achievementEvent, achievementsView, claimAchievement } from "./achievements";
import { ACHIEVEMENTS } from "../content/balance";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

describe("достижения", () => {
  test("первая победа выдаётся один раз; прогресс не даёт забрать раньше", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    await expect(claimAchievement(store, "p1", "first-win")).rejects.toThrow("ещё не выполнено");
    await achievementEvent(store, "p1", "win");
    let v = await achievementsView(store, "p1");
    const first = v.list.find((a) => a.id === "first-win")!;
    expect(first.progress).toBe(1);
    expect(first.claimed).toBe(false);
    const res = await claimAchievement(store, "p1", "first-win");
    expect(res.sparks).toBe(50);
    // Стартовые 600 искр + награда.
    expect(res.totalSparks).toBe(650);
    await expect(claimAchievement(store, "p1", "first-win")).rejects.toThrow("уже забрана");
    v = await achievementsView(store, "p1");
    expect(v.list.find((a) => a.id === "first-win")!.claimed).toBe(true);
  });

  test("10 побед и счётчик win; merge считается отдельно", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    for (let i = 0; i < 10; i++) await achievementEvent(store, "p1", "win");
    await achievementEvent(store, "p1", "merge");
    const v = await achievementsView(store, "p1");
    expect(v.list.find((a) => a.id === "wins-10")!.progress).toBe(10);
    expect(v.list.find((a) => a.id === "wins-50")!.progress).toBe(10);
    expect(v.list.find((a) => a.id === "merge-10")!.progress).toBe(1);
  });

  test("maxRank/maxLevel/stagesDone берутся из живых данных", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    await store.run(
      "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES ('i1','p1','raiden-1',0,1,'chest')",
    );
    await store.run("INSERT INTO card_progress (player_id, instance_id, card_id, level, xp) VALUES ('p1','i1','raiden-1',10,0)");
    await store.run("INSERT INTO card_ranks (player_id, card_id, rank) VALUES ('p1','raiden-1',3)");
    await store.run("INSERT INTO battle_results (battle_id, player_id, stage_id, win, rewards, at) VALUES ('b1','p1','ch1-1',1,'{}',1)");
    await achievementEvent(store, "p1", "battleEnd");
    const v = await achievementsView(store, "p1");
    expect(v.list.find((a) => a.id === "rank-3")!.progress).toBe(3);
    expect(v.list.find((a) => a.id === "level-10")!.progress).toBe(1);
    expect(v.list.find((a) => a.id === "stages-6")!.progress).toBe(1);
    // Все определения достижений имеют уникальные id.
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
});
