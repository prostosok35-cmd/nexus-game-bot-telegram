// Тесты заданий и XP аккаунта (задача 2.5).
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer } from "./game-worker";
import { addAccountXp, claimQuest, questEvent, questsView } from "./quests";
import { DAILY_QUESTS, accountXpForLevel } from "../content/balance";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

describe("задания", () => {
  test("события считаются; view показывает прогресс и цели", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    await questEvent(store, "p1", "chest");
    await questEvent(store, "p1", "chest");
    await questEvent(store, "p1", "unknown-kind"); // игнорируется
    const v = await questsView(store, "p1");
    const chest = v.quests.find((q) => q.id === "chest")!;
    // В хранилище счётчик 2, во вьюхе — обрезан до цели.
    const stored = await store.get<{ progress: string }>("SELECT progress FROM quest_days WHERE player_id = ?1", "p1");
    expect((JSON.parse(stored!.progress) as Record<string, number>).chest).toBe(2);
    expect(chest.progress).toBe(1);
    expect(chest.goal).toBe(1);
    expect(chest.claimed).toBe(false);
    expect(v.quests.length).toBe(DAILY_QUESTS.length);
  });

  test("claim даёт награду один раз; невыполненное → 400", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    await expect(claimQuest(store, "p1", "win")).rejects.toThrow("не выполнено");
    await questEvent(store, "p1", "win");
    const res = await claimQuest(store, "p1", "win");
    expect(res.sparks).toBe(50);
    expect(res.xp).toBe(40);
    await expect(claimQuest(store, "p1", "win")).rejects.toThrow("уже забрана");
    // Неизвестное задание.
    await expect(claimQuest(store, "p1", "nope")).rejects.toThrow("не найдено");
  });

  test("XP аккаунта растёт и повышает уровень по кривой 50×level^1.4", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    await addAccountXp(store, "p1", 10);
    let v = await questsView(store, "p1");
    expect(v.account.level).toBe(1);
    expect(v.account.xp).toBe(10);
    expect(v.account.xpNext).toBe(accountXpForLevel(1));
    // Порог 1 уровня: 50 → 40 XP остаётся, уровень 2.
    await addAccountXp(store, "p1", 40);
    v = await questsView(store, "p1");
    expect(v.account.level).toBe(2);
    expect(v.account.xp).toBe(0);
  });
});
