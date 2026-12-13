import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { D1Store } from "./d1-store";
import { SqliteD1 } from "./sqlite-d1";
import { ensurePlayer } from "./game-worker";
import { memoryStart, memoryFinish, MEMORY_GAMES_PER_DAY, moonsForGame } from "./memory-game";

function store(): D1Store {
  return new D1Store(new SqliteD1(new Database(":memory:")) as unknown as D1Database);
}

describe("мини-игра «Память ночи»", () => {
  test("start детерминирован, finish принимает верный ответ и платит искры", async () => {
    const s = store();
    await ensurePlayer(s, "p1");
    const g1 = await memoryStart(s, "p1");
    const g2 = await memoryStart(s, "p1");
    // Один и тот же день+игрок: последовательности разных игр различаются,
    // но длина растёт (6 → 8).
    expect(g1.moons.length).toBe(6);
    expect(g2.moons.length).toBe(8);
    expect(g1.moons.every((n) => n >= 1 && n <= 4)).toBe(true);
    expect((await gamesOf(s, "p1")).length).toBe(2);

    // Слишком быстрый ответ отклоняется.
    await expect(memoryFinish(s, "p1", 1, g1.moons, Date.now())).rejects.toMatchObject({ status: 400 });

    // Верный ответ с нормальной скоростью — награда, игра закрыта.
    const res = await memoryFinish(s, "p1", 1, g1.moons, Date.now() + 6 * 400 + 50);
    expect(res.correct).toBe(true);
    expect(res.sparks).toBe(22); // 10 + 2 × 6, кэп 40 не задет
    const p1 = await s.get<{ sparks: number }>("SELECT sparks FROM players WHERE id = 'p1'");
    expect(p1?.sparks).toBe(600 + 22);
    await expect(memoryFinish(s, "p1", 1, g1.moons)).rejects.toMatchObject({ status: 409 });
  });

  test("неверная последовательность платит 0 и не даёт переиграть", async () => {
    const s = store();
    await ensurePlayer(s, "p1");
    const g = await memoryStart(s, "p1");
    const wrong = g.moons.map((n) => (n === 4 ? 1 : n + 1));
    const res = await memoryFinish(s, "p1", 1, wrong, Date.now() + 10_000);
    expect(res.correct).toBe(false);
    expect(res.sparks).toBe(0);
    await expect(memoryFinish(s, "p1", 1, g.moons)).rejects.toMatchObject({ status: 409 });
  });

  test("лимит 3 игры в день не обходится, чужая игра не видна", async () => {
    const s = store();
    await ensurePlayer(s, "p1");
    await ensurePlayer(s, "p2");
    for (let i = 0; i < MEMORY_GAMES_PER_DAY; i++) {
      const g = await memoryStart(s, "p1");
      await memoryFinish(s, "p1", g.gameNo, g.moons, Date.now() + moonsForGame(g.gameNo) * 400 + 100);
    }
    await expect(memoryStart(s, "p1")).rejects.toMatchObject({ status: 409 });
    // Чужая игра недоступна: p1 не может закрыть игру p2 — его ряд уже done.
    const gp2 = await memoryStart(s, "p2");
    await expect(memoryFinish(s, "p1", gp2.gameNo, gp2.moons, Date.now() + 10_000)).rejects.toMatchObject({
      status: 409,
    });
    // Игра p2 не задета и завершается её владельцем.
    const res2 = await memoryFinish(s, "p2", gp2.gameNo, gp2.moons, Date.now() + moonsForGame(gp2.gameNo) * 400 + 100);
    expect(res2.correct).toBe(true);
  });
});

async function gamesOf(s: D1Store, playerId: string) {
  return s.all("SELECT * FROM memory_days WHERE player_id = ?1", playerId);
}
