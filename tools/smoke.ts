// Дымовой тест: проходит весь вечерний цикл и печатает отчёт.
// Запуск: bun tools/smoke.ts   (сервер должен быть запущен)

const BASE = process.env.BASE ?? "http://127.0.0.1:4173";
const PLAYER = process.env.PLAYER ?? `smoke-${Date.now().toString(36)}`;
const headers = { "content-type": "application/json", "x-dev-player": PLAYER };

let failures = 0;

function check(label: string, condition: unknown, detail = "") {
  if (condition) {
    console.log(`  ok   ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function get<T = any>(path: string): Promise<T> {
  const res = await fetch(BASE + path, { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

async function post<T = any>(path: string, body: any = {}): Promise<T> {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

console.log(`NoYume smoke · ${BASE} · player=${PLAYER}\n`);

// 1. Пустой старт
let state = await get("/api/state");
check("новичок получает искры", state.player.sparks === 600, `${state.player.sparks}`);
check("тема дня есть", Boolean(state.theme?.title), state.theme?.title);
check("шкатулок ещё не было", state.pity.epic === 0);

// 2. Печать дня
const seal = await post("/api/seal");
check("печать даёт 40", seal.gained === 40, `sparks=${seal.sparks}`);
let sealAgain = false;
try {
  await post("/api/seal");
} catch {
  sealAgain = true;
}
check("печать нельзя взять дважды", sealAgain);

// 3. Три шкатулки: открыть -> выбрать -> проявить
const instances: string[] = [];
const rarities: string[] = [];
for (let i = 0; i < 3; i++) {
  const opened = await post("/api/chest/open", { kind: "spark" });
  check(`шкатулка ${i + 1}: три кандидата`, opened.offer.cards.length === 3);
  check(
    `шкатулка ${i + 1}: все одной редкости`,
    new Set(opened.offer.cards.map((c: any) => c.rarity)).size === 1,
    opened.rarity,
  );
  rarities.push(opened.rarity);

  const picked = await post("/api/chest/pick", {
    offerId: opened.offer.id,
    cardId: opened.offer.cards[0].id,
  });
  check(`шкатулка ${i + 1}: карта выдана`, Boolean(picked.instanceId), picked.card.name);
  instances.push(picked.instanceId);

  const manifested = await post("/api/manifest", { instanceId: picked.instanceId });
  check(`шкатулка ${i + 1}: проявка даёт 25`, manifested.gained === 25);
}

check("пити растёт", (await get("/api/state")).pity.epic === 3 || rarities.includes("epic"));

// 4. Без искр шкатулка не открывается
state = await get("/api/state");
let broke = false;
if (state.player.sparks < 200) {
  try {
    await post("/api/chest/open", { kind: "spark" });
  } catch {
    broke = true;
  }
  check("без искр — отказ", broke, `sparks=${state.player.sparks}`);
} else {
  console.log(`  skip без искр — на счету ${state.player.sparks}`);
}

// 5. Ночь
const night = await post("/api/night", { instanceIds: instances });
check("ночь опубликована", Boolean(night.night?.id), `${night.hits}/6`);
check("искры начислены", night.gained > 0, `+${night.gained}`);
check("счёт в диапазоне 30..80", night.score >= 30 && night.score <= 80, `${night.score}`);

const again = await post("/api/night", { instanceIds: instances });
check("повтор не платит дважды", again.gained === 0, `+${again.gained}`);

// 6. Нельзя поставить непроявленное
const second = await post("/api/chest/open", { kind: "spark" }).catch(() => null);
if (second) {
  const raw = await post("/api/chest/pick", {
    offerId: second.offer.id,
    cardId: second.offer.cards[0].id,
  });
  let blocked = false;
  try {
    await post("/api/night", { instanceIds: [raw.instanceId, instances[0], instances[1]] });
  } catch {
    blocked = true;
  }
  check("непроявленную карточку в зал не пускает", blocked);
}

// 7. Чужие залы и печати
const halls = await get("/api/halls");
check("залов четыре", halls.halls.length === 4);
const firstHall = halls.halls[0];
const sealed = await post("/api/hall/seal", { hallId: firstHall.id });
check("печать в чужом зале даёт 5", sealed.gained === 5);
let duplicate = false;
try {
  await post("/api/hall/seal", { hallId: firstHall.id });
} catch {
  duplicate = true;
}
check("в один зал — одна печать", duplicate);

// 8. Публичная ночь
const shared = await get(`/api/night/${night.night.id}`);
check("ночь открывается по ссылке", shared.cards.length === 3, shared.author);

// 9. Альбом
const album = await get("/api/album");
check("в альбоме 31 карточка", album.total === 31);
const meta = await get("/api/meta");
check("обои отдельно от альбома", (meta.wallpapers ?? []).length === 1, `${meta.wallpapers?.length}`);
check("есть открытые", album.owned >= 1, `${album.owned}/${album.total}`);

// 10. Разбор дубликата
const usedTonight = new Set(instances);
const spare = album.cards
  .filter((c: any) => c.copies > 1 && c.rarity !== "mythic")
  .flatMap((c: any) => c.instanceIds)
  .find((id: string) => !usedTonight.has(id));
if (spare) {
  const before = (await get("/api/state")).player.pigment;
  const res = await post("/api/dismantle", { instanceId: spare });
  check("разбор даёт пигмент", res.pigmentTotal > before, `+${res.pigment}`);
} else {
  console.log("  skip разбор — нет свободной немифической копии вне зала");
}

console.log(`\n${failures === 0 ? "ВСЁ ХОРОШО" : `ОШИБОК: ${failures}`}`);
process.exit(failures === 0 ? 0 : 1);
