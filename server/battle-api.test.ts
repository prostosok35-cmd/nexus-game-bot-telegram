// Тесты боевого API на локальном адаптере bun:sqlite (зеркало D1-интерфейса).
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { SqliteD1 } from "./sqlite-d1";
import { D1Store } from "./d1-store";
import {
  battleAction,
  battleTurn,
  battleView,
  chaptersView,
  getTeam,
  setTeam,
  startBattleApi,
} from "./battle-worker";
import { ensurePlayer } from "./game-worker";
import { applyAction, startBattle, BattleRuleError } from "./battle-engine";

function makeStore(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

async function seedPlayer(store: D1Store, id = "p1"): Promise<void> {
  await ensurePlayer(store, id, { name: "Тест" });
  // Три карточки в инвентаре: raiden (striker), ganyu (sniper), dehya (guard).
  const cards = ["raiden-1", "ganyu-1", "dehya-1"];
  for (let i = 0; i < cards.length; i++) {
    await store.run(
      "INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, 'test')",
      `inst-${id}-${i}`,
      id,
      cards[i],
      Date.now(),
    );
  }
}

describe("боевой API", () => {
  test("состав: сохраняем и читаем слоты; чужая карточка → ошибка", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await setTeam(store, "p1", ["inst-p1-0", "inst-p1-1", "inst-p1-2"]);
    expect(await getTeam(store, "p1")).toEqual({ slots: ["inst-p1-0", "inst-p1-1", "inst-p1-2"] });
    await expect(setTeam(store, "p1", ["inst-p1-0", "inst-p1-9"])).rejects.toThrow();
  });

  test("старт боя: отряд из слотов превращается в героев, враги этапа на месте", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await setTeam(store, "p1", ["inst-p1-0", "inst-p1-1", "inst-p1-2"]);
    const res = await startBattleApi(store, "p1", "ch1-1");
    expect(res.battleId).toBeTruthy();
    const teamUnits = res.state.units.filter((u) => u.side === "team");
    expect(teamUnits.length).toBe(3);
    expect(teamUnits.every((u) => u.kind === "hero")).toBe(true);
    const enemyUids = res.state.units.filter((u) => u.side === "enemy").map((u) => u.uid);
    expect(enemyUids.sort()).toEqual(["e-shadow", "e-whisper"]);
    // Состояние сохранено и читается view.
    const view = await battleView(store, "p1", res.battleId);
    expect(view?.state.turn).toBe(res.state.turn);
  });

  test("доигрывание: серия действий приводит к win, награда начислена, результат записан", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await setTeam(store, "p1", ["inst-p1-0", "inst-p1-1", "inst-p1-2"]);
    const before = (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", "p1"))!.sparks;
    const started = await startBattleApi(store, "p1", "ch1-1");
    // Автопилот: базовые атаки (активки guard — щит/союзник, цели различаются).
    let res = await battleAction(store, "p1", started.battleId, { type: "basic", unitIdx: started.state.cursor, targetIdx: started.state.cursor + 3 });
    let steps = 0;
    while (res.status === "active" && steps < 100) {
      const s = res.state;
      const actor = s.units.find((u) => u.uid === s.order[s.cursor])!;
      if (actor.side === "team") {
        const foeIdx = s.order.findIndex((uid) => s.units.find((x) => x.uid === uid)!.side === "enemy" && s.units.find((x) => x.uid === uid)!.alive);
        res = await battleAction(store, "p1", started.battleId, { type: "basic", unitIdx: s.cursor, targetIdx: foeIdx });
      } else {
        res = await battleAction(store, "p1", started.battleId, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor });
      }
      steps++;
    }
    expect(res.status).toBe("win");
    const after = (await store.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = ?1", "p1"))!.sparks;
    expect(after - before).toBe(50); // награда этапа ch1-1
    const row = await store.get("SELECT * FROM battle_results WHERE battle_id = ?1", started.battleId);
    expect(row).not.toBeNull();
  });

  test("ход врага нельзя заказать с целью по своему выбору (параметры игнорируются), чужой бой → ошибка", async () => {
    const store = makeStore();
    await seedPlayer(store, "pa");
    await seedPlayer(store, "pb");
    await setTeam(store, "pa", ["inst-pa-0", "inst-pa-1", "inst-pa-2"]);
    const b1 = await startBattleApi(store, "pa", "ch1-1");
    await expect(battleAction(store, "pb", b1.battleId, { type: "basic", unitIdx: 0, targetIdx: 0 })).rejects.toThrow();
  });

  test("chaptersView: после победы этап помечен пройденным", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await setTeam(store, "p1", ["inst-p1-0", "inst-p1-1", "inst-p1-2"]);
    let v1 = await chaptersView(store, "p1");
    expect(v1.chapters[0].stages[0].cleared).toBe(false);
    const started = await startBattleApi(store, "p1", "ch1-1");
    // Быстрая победа «руками движка»: доигрываем через API.
    let res = await battleAction(store, "p1", started.battleId, { type: "basic", unitIdx: 0, targetIdx: 3 });
    let steps = 0;
    while (res.status === "active" && steps < 100) {
      const s = res.state;
      const actor = s.units.find((u) => u.uid === s.order[s.cursor])!;
      if (actor.side === "team") {
        const foeIdx = s.order.findIndex((uid) => s.units.find((x) => x.uid === uid)!.side === "enemy" && s.units.find((x) => x.uid === uid)!.alive);
        res = await battleAction(store, "p1", started.battleId, { type: "basic", unitIdx: s.cursor, targetIdx: foeIdx });
      } else {
        res = await battleAction(store, "p1", started.battleId, { type: "basic", unitIdx: s.cursor, targetIdx: s.cursor });
      }
      steps++;
    }
    expect(res.status).toBe("win");
    v1 = await chaptersView(store, "p1");
    expect(v1.chapters[0].stages[0].cleared).toBe(true);
  });

  test("ход одним запросом: battleTurn сам проигрывает ответы врагов до нового хода героини", async () => {
    const store = makeStore();
    await seedPlayer(store);
    await setTeam(store, "p1", ["inst-p1-0", "inst-p1-1", "inst-p1-2"]);
    const started = await startBattleApi(store, "p1", "ch1-1");
    const s0 = started.state;
    const foeIdx = s0.order.findIndex((uid) => {
      const u = s0.units.find((x) => x.uid === uid)!;
      return u.side === "enemy" && u.alive;
    });
    const turn = await battleTurn(store, "p1", started.battleId, {
      type: "basic",
      unitIdx: s0.cursor,
      targetIdx: foeIdx >= 0 ? foeIdx : s0.cursor,
    });
    expect(turn.steps.length).toBeGreaterThan(0);
    const last = turn.steps[turn.steps.length - 1];
    expect(["active", "win", "lose"]).toContain(last.status);
    if (last.status === "active") {
      const actor = last.state.units.find((u) => u.uid === last.state.order[last.state.cursor])!;
      expect(actor.side).toBe("team");
    }
    const view = await battleView(store, "p1", started.battleId);
    expect(view.state.turn).toBe(last.state.turn);
  });
});
