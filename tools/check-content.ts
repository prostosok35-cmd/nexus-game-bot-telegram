import { createHash } from "node:crypto";
import { CARDS, HEROINES, SERIES, WALLPAPERS } from "../server/content";
import { albumScreen } from "../public/js/screens.js";

const assets = [...CARDS, ...WALLPAPERS];
const paths = assets.map((item) => item.art);
if (new Set(paths).size !== paths.length) throw new Error("Duplicate asset paths");
const hashes = new Set<string>();
for (const path of paths) {
  const file = Bun.file(`public${path}`);
  if (!(await file.exists())) throw new Error(`Missing asset: ${path}`);
  const hash = createHash("sha256").update(new Uint8Array(await file.arrayBuffer())).digest("hex");
  if (hashes.has(hash)) throw new Error(`Duplicate image content: ${path}`);
  hashes.add(hash);
}
const cards = CARDS.map((card) => ({ ...card, owned: false, copies: 0 }));
const base = {
  filter: "all",
  album: { owned: 0, total: CARDS.length, cards },
  meta: { series: SERIES, heroines: HEROINES, wallpapers: WALLPAPERS },
};
if (!albumScreen({ ...base, albumView: "cards" }).includes("album-grid")) {
  throw new Error("Card album render failed");
}
const wallpaperHtml = albumScreen({ ...base, albumView: "wallpapers" });
if (!wallpaperHtml.includes("wallpaper-grid") || wallpaperHtml.includes('class="album-grid"')) {
  throw new Error("Wallpaper separation failed");
}
for (const series of SERIES) {
  const html = albumScreen({ ...base, albumView: "cards", filter: series.id });
  const expected = CARDS.filter((card) => HEROINES.find((heroine) => heroine.id === card.heroine)?.series === series.id).length;
  const rendered = (html.match(/<article class="card /g) ?? []).length;
  if (rendered !== expected) throw new Error(`Category ${series.id}: ${rendered} != ${expected}`);
}
console.log(`Content OK: ${CARDS.length} cards, ${WALLPAPERS.length} wallpaper, ${SERIES.length} categories; paths, hashes and renders checked.`);
