// Тесты боевого экрана (итерация 7): сцены, погода и наличие всех временных артов.
import { describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { ENEMY_DEFS } from "../content/enemies";
import { enemyArt, enemyArtKey, sceneForBattle, stageLabel } from "../client/src/battle-scenes";

const PUBLIC = join(process.cwd(), "public");

describe("боевые сцены и арты (7)", () => {
  test("каждый заход в бой получает сцену и погоду; у одной локации бывают разные варианты", () => {
    const scenes = new Set<string>();
    const weathers = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const s = sceneForBattle("ch1-1", `battle-${i}`);
      scenes.add(s.id);
      weathers.add(s.weather);
      expect(existsSync(join(PUBLIC, s.bg.slice(1)))).toBe(true);
    }
    // ch1-1 имеет две сцены (переулок и крыши); погода тоже варьируется.
    expect(scenes.size).toBeGreaterThan(1);
    expect(weathers.size).toBeGreaterThan(1);
    // Один и тот же battleId даёт одну и ту же сцену (стабильность при перерисовке).
    expect(sceneForBattle("ch2-3", "same-id").id).toBe(sceneForBattle("ch2-3", "same-id").id);
    // Башня и боссы тоже показывают локацию, а не пустоту.
    expect(sceneForBattle("tower-10", "t-10").bg).toContain("/art/battle/");
    expect(sceneForBattle("ch4-6", "b-6").bg).toContain("/art/battle/");
  });

  test("подписи этапов и арты всех врагов на месте", () => {
    expect(stageLabel("ch1-3")).toBe("Глава 1 · этап 3");
    expect(stageLabel("tower-12")).toBe("Башня испытаний · этаж 12");
    expect(stageLabel("unknown")).toBe("Приключение");

    const keys = new Set<string>();
    for (const id of Object.keys(ENEMY_DEFS)) {
      const art = enemyArt(id);
      keys.add(enemyArtKey(id));
      const file = join(PUBLIC, art.slice(1));
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(1000);
    }
    // Артов-архетипов много, а не один на всех.
    expect(keys.size).toBeGreaterThanOrEqual(15);
  });
});
