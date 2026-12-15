// Тесты экономики (итерация 4): журнал искр с источником, магазин, Stars-платежи.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import { ensurePlayer, openChest, manifestCard, dailySeal } from "./game-worker";
import { creditSparks, ledgerView } from "./economy";
import { battleAction, setTeam, startBattleApi } from "./battle-worker";
import { questEvent, claimQuest } from "./quests";
import { achievementEvent, claimAchievement } from "./achievements";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

async function sparksOf(store: D1Store, id: string): Promise<number> {
  return (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", id))!.sparks;
}

async function playWin(store: D1Store, playerId: string, stageId: string, difficulty = "normal") {
  const started = await startBattleApi(store, playerId, stageId, difficulty);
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
    res = await battleAction(store, playerId, started.battleId, { type, unitIdx: s.cursor, targetIdx });
    s = res.state;
    if (res.status !== "active") break;
  }
  return res!;
}

describe("журнал искр с источником (4.1)", () => {
  test("старт игрока пишет запись +600 и баланс 600", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1", { name: "Тест" });
    const { entries } = await ledgerView(store, "p1");
    expect(entries.length).toBe(1);
    expect(entries[0]).toMatchObject({ delta: 600, source: "start", balanceAfter: 600 });
    expect(entries[0].sourceTitle).toBe("стартовый капитал");
  });

  test("каждая мутация баланса оставляет запись с источником", async () => {
    const store = makeStore();
    const player = await ensurePlayer(store, "p1", { name: "Тест" });
    const teamCards = ["raiden-1", "ganyu-1", "dehya-1"];
    for (let i = 0; i < teamCards.length; i++) {
      await store.run(
        "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, 'p1', ?2, 0, 1, 'test')",
        `i${i + 1}`,
        teamCards[i],
      );
    }
    await setTeam(store, "p1", ["i1", "i2", "i3"]);

    await openChest(store, player, "spark", "dev"); // -200
    const fresh = (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = 'p1'"))!;
    // проявка копии из шкатулки: берём offer, выбираем карту, проявляем
    const offer = await store.get<{ id: string; cards: string }>(
      "SELECT id, cards FROM offers WHERE player_id = 'p1' ORDER BY created_at DESC LIMIT 1",
    );
    const cardId = (JSON.parse(offer!.cards) as string[])[0];
    const p2 = { ...fresh, id: "p1" } as typeof player;
    // pickFromOffer через game-worker
    const { pickFromOffer } = await import("./game-worker");
    const picked = await pickFromOffer(store, { ...p2, sparks: fresh.sparks } as never, offer!.id, cardId);
    if (picked.instanceId) {
      const afterPick = (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = 'p1'"))!;
      await manifestCard(store, { ...p2, sparks: afterPick.sparks } as never, picked.instanceId);
    }
    const afterSeal = await dailySeal(store, { ...p2, lastSeal: null } as never);
    expect(afterSeal.gained).toBe(40);

    await questEvent(store, "p1", "chest");
    await claimQuest(store, "p1", "chest");
    await achievementEvent(store, "p1", "win");
    await claimAchievement(store, "p1", "first-win");

    // победа на этапе и повтор
    const first = await playWin(store, "p1", "ch1-1");
    expect(first.status).toBe("win");
    const second = await playWin(store, "p1", "ch1-1");

    const { entries } = await ledgerView(store, "p1", 100);
    const sources = entries.map((e) => e.source);
    expect(sources).toContain("chest");
    expect(sources).toContain("seal");
    expect(sources).toContain("quest");
    expect(sources).toContain("achievement");
    expect(sources).toContain("stage");
    expect(sources).toContain("farm");
    // Честность журнала: сумма всех дельт равна балансу, остаток в записи — реальный.
    const total = entries.reduce((s, e) => s + e.delta, 0);
    const balance = await sparksOf(store, "p1");
    expect(total).toBe(balance);
    expect(second.status).toBe("win");
    const newest = entries[0];
    expect(newest.balanceAfter).toBe(balance);

    // ручное начисление тоже пишется
    await creditSparks(store, "p1", 7, "admin", "тест");
    const after = await ledgerView(store, "p1", 1);
    expect(after.entries[0]).toMatchObject({ delta: 7, source: "admin", balanceAfter: balance + 7 });
  });

  test("ledgerView: новые сверху и лимит", async () => {
    const store = makeStore();
    await ensurePlayer(store, "p1");
    for (let i = 0; i < 5; i++) await creditSparks(store, "p1", i + 1, "admin", `n${i}`);
    const { entries } = await ledgerView(store, "p1", 3);
    expect(entries.length).toBe(3);
    expect(entries.map((e) => e.delta)).toEqual([5, 4, 3]);
  });
});
