// @bun
// server/auth-worker.ts
import { createHmac, timingSafeEqual } from "node:crypto";
function safeEqual(a, b) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length)
    return false;
  return timingSafeEqual(ba, bb);
}
function verifyInitData(initData, botToken) {
  if (!botToken)
    return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash)
    return null;
  params.delete("hash");
  const dataCheckString = [...params.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => `${k}=${v}`).join(`
`);
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computed = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  if (!safeEqual(computed, hash))
    return null;
  const authDate = Number(params.get("auth_date") ?? 0);
  if (authDate && Date.now() / 1000 - authDate > 86400)
    return null;
  try {
    const user = JSON.parse(params.get("user") ?? "null");
    if (!user?.id)
      return null;
    return {
      id: `tg:${user.id}`,
      name: [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username || "\u0413\u043E\u0441\u0442\u044C",
      username: user.username ?? null,
      photo: user.photo_url ?? null
    };
  } catch {
    return null;
  }
}
function identify(req, botToken) {
  const token = botToken.trim();
  const authMode = token ? "telegram" : "dev";
  const initData = req.headers.get("x-telegram-init-data") ?? "";
  if (initData) {
    const user = verifyInitData(initData.trim(), token);
    if (user)
      return user;
    if (authMode === "telegram")
      throw new Response("\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u043F\u043E\u0434\u043F\u0438\u0441\u044C Telegram", { status: 401 });
  }
  if (authMode === "telegram") {
    throw new Response("\u041D\u0443\u0436\u0435\u043D \u0432\u0445\u043E\u0434 \u0447\u0435\u0440\u0435\u0437 Telegram", { status: 401 });
  }
  const devId = (req.headers.get("x-dev-player") ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
  const name = (req.headers.get("x-dev-name") ?? "").slice(0, 40) || "\u041D\u043E\u0447\u043D\u043E\u0439 \u0433\u043E\u0441\u0442\u044C";
  return {
    id: `dev:${devId || "local"}`,
    name,
    username: null,
    photo: null
  };
}

// server/content.ts
var TAGS = {
  moon: { title: "\u043B\u0443\u043D\u0430", hint: "\u0445\u043E\u043B\u043E\u0434\u043D\u044B\u0439 \u0441\u0432\u0435\u0442" },
  rain: { title: "\u0434\u043E\u0436\u0434\u044C", hint: "\u0432\u043E\u0434\u0430 \u0432 \u0432\u043E\u0437\u0434\u0443\u0445\u0435" },
  vermilion: { title: "\u043A\u0438\u043D\u043E\u0432\u0430\u0440\u044C", hint: "\u043A\u0440\u0430\u0441\u043D\u043E\u0435 \u0432 \u043A\u0430\u0434\u0440\u0435" },
  garden: { title: "\u0441\u0430\u0434", hint: "\u0436\u0438\u0432\u043E\u0435 \u0438 \u0437\u0435\u043B\u0451\u043D\u043E\u0435" },
  ink: { title: "\u0447\u0435\u0440\u043D\u0438\u043B\u0430", hint: "\u0431\u0443\u043C\u0430\u0433\u0430 \u0438 \u043B\u0438\u043D\u0438\u044F" },
  gold: { title: "\u0437\u043E\u043B\u043E\u0442\u043E", hint: "\u0442\u0451\u043F\u043B\u044B\u0439 \u043C\u0435\u0442\u0430\u043B\u043B" },
  mist: { title: "\u0442\u0443\u043C\u0430\u043D", hint: "\u043C\u044F\u0433\u043A\u0438\u0439 \u043A\u043E\u043D\u0442\u0443\u0440" },
  ash: { title: "\u043F\u0435\u043F\u0435\u043B", hint: "\u0442\u043E, \u0447\u0442\u043E \u043E\u0441\u0442\u0430\u043B\u043E\u0441\u044C" },
  tide: { title: "\u043F\u0440\u0438\u043B\u0438\u0432", hint: "\u0432\u043E\u0434\u0430 \u043F\u0440\u0438\u0448\u043B\u0430" },
  snow: { title: "\u0441\u043D\u0435\u0433", hint: "\u0431\u0435\u043B\u0430\u044F \u0442\u0438\u0448\u0438\u043D\u0430" }
};
var RARITIES = {
  common: { title: "\u041E\u0431\u044B\u0447\u043D\u0430\u044F", chance: 62, pigment: 8, order: 1 },
  rare: { title: "\u0420\u0435\u0434\u043A\u0430\u044F", chance: 25, pigment: 20, order: 2 },
  epic: { title: "\u042D\u043F\u0438\u0447\u0435\u0441\u043A\u0430\u044F", chance: 10, pigment: 45, order: 3 },
  legendary: { title: "\u041B\u0435\u0433\u0435\u043D\u0434\u0430\u0440\u043D\u0430\u044F", chance: 2.5, pigment: 90, order: 4 },
  mythic: { title: "\u041C\u0438\u0444\u0438\u0447\u0435\u0441\u043A\u0430\u044F", chance: 0.5, pigment: 0, order: 5 }
};
var SERIES = [
  { id: "genshin", title: "Genshin Impact", accent: "#e7c07c" },
  { id: "hsr", title: "Honkai: Star Rail", accent: "#b06bff" },
  { id: "zzz", title: "Zenless Zone Zero", accent: "#ff4f7d" },
  { id: "anime", title: "\u0410\u043D\u0438\u043C\u0435", accent: "#5b9dff" }
];
var HEROINES = [
  { id: "raiden", name: "\u0420\u0430\u0439\u0434\u044D\u043D", kanji: "\u96F7", title: "\u0421\u0451\u0433\u0443\u043D \u0433\u0440\u043E\u043C\u0430", accent: "#a678ff", series: "genshin" },
  { id: "yume", name: "\u042E\u043C\u044D", kanji: "\u5922", title: "\u041F\u0435\u0440\u0447\u0430\u0442\u043A\u0430", accent: "#ff5f7a", series: "genshin" },
  { id: "fischl", name: "\u0424\u0438\u0448\u043B\u044C", kanji: "\u9D09", title: "\u041F\u0440\u0438\u043D\u0446\u0435\u0441\u0441\u0430 \u0432\u043E\u0440\u043E\u043D\u043E\u0432", accent: "#d8ab3a", series: "genshin" },
  { id: "sucrose", name: "\u0421\u0430\u0445\u0430\u0440\u043E\u0437\u0430", kanji: "\u8349", title: "\u0410\u043B\u0445\u0438\u043C\u0438\u043A", accent: "#54d6a6", series: "genshin" },
  { id: "arle", name: "\u0410\u0440\u043B\u0435\u043A\u0438\u043D\u043E", kanji: "\u7D05", title: "\u0421\u043B\u0443\u0433\u0430", accent: "#e0405e", series: "genshin" },
  { id: "iris", name: "\u0418\u0440\u0438\u0441", kanji: "\u785D", title: "\u041F\u043E\u043B\u043D\u043E\u0447\u043D\u0430\u044F \u043C\u0435\u0441\u0441\u0430", accent: "#5b9dff", series: "genshin" },
  { id: "clorinde", name: "\u041A\u043B\u043E\u0440\u0438\u043D\u0434\u0430", kanji: "\u5263", title: "\u0414\u0443\u044D\u043B\u044F\u043D\u0442\u043A\u0430", accent: "#6d7bff", series: "genshin" },
  { id: "dehya", name: "\u0414\u044D\u0445\u044C\u044F", kanji: "\u708E", title: "\u041F\u043B\u0430\u043C\u0435\u043D\u043D\u0430\u044F \u0433\u0440\u0438\u0432\u0430", accent: "#e07a3a", series: "genshin" },
  { id: "furina", name: "\u0424\u0443\u0440\u0438\u043D\u0430", kanji: "\u6C34", title: "\u0413\u0438\u0434\u0440\u043E \u0430\u0440\u0445\u043E\u043D\u0442", accent: "#6ec8ff", series: "genshin" },
  { id: "ganyu", name: "\u0413\u0430\u043D\u044C \u042E\u0439", kanji: "\u9E9F", title: "\u0421\u0435\u043A\u0440\u0435\u0442\u0430\u0440\u044C \u042E\u044D", accent: "#7fd0e8", series: "genshin" },
  { id: "mona", name: "\u041C\u043E\u043D\u0430", kanji: "\u661F", title: "\u0410\u0441\u0442\u0440\u043E\u043B\u043E\u0433", accent: "#7a6bff", series: "genshin" },
  { id: "skirk", name: "\u0421\u043A\u0438\u0440\u043A", kanji: "\u865A", title: "\u0411\u0435\u0437\u0434\u043D\u0430", accent: "#4ec8d8", series: "genshin" },
  { id: "yae", name: "\u042F\u044D \u041C\u0438\u043A\u043E", kanji: "\u72D0", title: "\u0413\u0443\u0434\u0437\u0438", accent: "#ff7aa2", series: "genshin" },
  { id: "yelan", name: "\u0415 \u041B\u0430\u043D\u044C", kanji: "\u862D", title: "\u0422\u0435\u043D\u0438 \u041B\u0438 \u042E\u044D", accent: "#3f8fce", series: "genshin" },
  { id: "blackswan", name: "\u0427\u0451\u0440\u043D\u044B\u0439 \u041B\u0435\u0431\u0435\u0434\u044C", kanji: "\u9D60", title: "\u041C\u0435\u043C", accent: "#c084f5", series: "hsr" },
  { id: "feixiao", name: "\u0424\u044D\u0439\u0441\u044F\u043E", kanji: "\u98DB", title: "\u041E\u0445\u043E\u0442\u043D\u0438\u0446\u0430", accent: "#7ddea0", series: "hsr" },
  { id: "astra", name: "\u0410\u0441\u0442\u0440\u0430 \u042F\u043E", kanji: "\u661F", title: "\u0413\u043E\u043B\u043E\u0441 \u041D\u044C\u044E-\u042D\u0440\u0438\u0434\u0443", accent: "#ffd36e", series: "zzz" },
  { id: "caesar", name: "\u0426\u0435\u0437\u0430\u0440\u044C", kanji: "\u738B", title: "\u041A\u043E\u0440\u043E\u043B\u044C \u0431\u0430\u0439\u043A\u0435\u0440\u043E\u0432", accent: "#f0a636", series: "zzz" },
  { id: "ellen", name: "\u042D\u043B\u043B\u0435\u043D", kanji: "\u9BAB", title: "\u0410\u043A\u0443\u043B\u0430", accent: "#6ec8ff", series: "zzz" },
  { id: "evelyn", name: "\u042D\u0432\u0435\u043B\u0438\u043D", kanji: "\u8594", title: "\u0428\u0435\u0432\u0430\u043B\u044C\u0435", accent: "#e0475e", series: "zzz" },
  { id: "sunbringer", name: "\u0421\u0430\u043D\u0431\u0440\u0438\u043D\u0433\u0435\u0440", kanji: "\u967D", title: "\u0421\u043E\u043B\u043D\u0446\u0435", accent: "#ffb347", series: "zzz" },
  { id: "trigger", name: "\u0422\u0440\u0438\u0433\u0433\u0435\u0440", kanji: "\u72D9", title: "\u0421\u043D\u0430\u0439\u043F\u0435\u0440", accent: "#9aa4ff", series: "zzz" },
  { id: "zhuyuan", name: "\u0427\u0436\u0443 \u042E\u0430\u043D\u044C", kanji: "\u6731", title: "\u041A\u0430\u043F\u0438\u0442\u0430\u043D", accent: "#ff6b6b", series: "zzz" },
  { id: "asuna", name: "\u0410\u0441\u0443\u043D\u0430", kanji: "\u9EBB", title: "\u0418\u0447\u0438\u043D\u043E\u0441\u044D", accent: "#ffd36e", series: "anime" },
  { id: "echidna", name: "\u042D\u0445\u0438\u0434\u043D\u0430", kanji: "\u9B54\u5973", title: "\u0412\u0435\u0434\u044C\u043C\u0430 \u0436\u0430\u0434\u043D\u043E\u0441\u0442\u0438", accent: "#efeaf7", series: "anime" },
  { id: "emilia", name: "\u042D\u043C\u0438\u043B\u0438\u044F", kanji: "\u9280", title: "\u041F\u043E\u043B\u0443\u044D\u043B\u044C\u0444", accent: "#c9b6ff", series: "anime" },
  { id: "gura", name: "\u0413\u0443\u0440\u0430", kanji: "\u9BAB", title: "\u0410\u043A\u0443\u043B\u0430", accent: "#7fd0e8", series: "anime" },
  { id: "makima", name: "\u041C\u0430\u043A\u0438\u043C\u0430", kanji: "\u652F\u914D", title: "\u041A\u043E\u043D\u0442\u0440\u043E\u043B\u044C", accent: "#e0475e", series: "anime" },
  { id: "marin", name: "\u041C\u0430\u0440\u0438\u043D", kanji: "\u604B", title: "\u041A\u0438\u0442\u0430\u0433\u0430\u0432\u0430", accent: "#ff7aa2", series: "anime" },
  { id: "rem", name: "\u0420\u0435\u043C", kanji: "\u96F7", title: "\u041E\u043D\u0438", accent: "#7aa8ff", series: "anime" },
  { id: "yoruichi", name: "\u0419\u043E\u0440\u0443\u0438\u0442\u0438", kanji: "\u591C", title: "\u0411\u043E\u0433\u0438\u043D\u044F \u0432\u0441\u043F\u044B\u0448\u043A\u0438", accent: "#c084f5", series: "anime" }
];
var LOOKS = {
  raiden: [{ name: "\u0420\u0430\u0439\u0434\u044D\u043D", rarity: "epic", tags: ["vermilion", "rain", "moon"], lines: ["\u0413\u0440\u043E\u0437\u0430 \u0438\u0434\u0451\u0442 \u043F\u043E \u0441\u0442\u0443\u043F\u0435\u043D\u044F\u043C, \u043D\u0435 \u0437\u0430\u0434\u0435\u0432\u0430\u044F \u0444\u043E\u043D\u0430\u0440\u0435\u0439.", "\u041E\u043D\u0430 \u0441\u0447\u0438\u0442\u0430\u0435\u0442 \u0443\u0434\u0430\u0440\u044B \u0433\u0440\u043E\u043C\u0430 \u2014 \u0435\u0439 \u0432\u0441\u0435\u0433\u0434\u0430 \u043D\u0435 \u0445\u0432\u0430\u0442\u0430\u0435\u0442 \u043E\u0434\u043D\u043E\u0433\u043E."] }],
  yume: [{ name: "\u042E\u043C\u044D", rarity: "rare", tags: ["gold", "ash", "vermilion"], lines: ["\u041E\u043D\u0430 \u0431\u043E\u043A\u0441\u0438\u0440\u0443\u0435\u0442 \u0441 \u0441\u043E\u0431\u0441\u0442\u0432\u0435\u043D\u043D\u043E\u0439 \u0442\u0435\u043D\u044C\u044E \u0438 \u0432\u0441\u0435\u0433\u0434\u0430 \u043F\u0440\u043E\u0438\u0433\u0440\u044B\u0432\u0430\u0435\u0442.", "\u0422\u0435\u043D\u044C \u0437\u043D\u0430\u0435\u0442 \u0435\u0451 \u043D\u0430\u0438\u0437\u0443\u0441\u0442\u044C."] }],
  fischl: [{ name: "\u0424\u0438\u0448\u043B\u044C", rarity: "rare", tags: ["ink", "gold", "mist"], lines: ["\u041E\u043D\u0430 \u0447\u0438\u0442\u0430\u0435\u0442 \u043F\u0440\u0438 \u0441\u0432\u0435\u0447\u0435, \u043F\u043E\u0442\u043E\u043C\u0443 \u0447\u0442\u043E \u043F\u0440\u0438 \u0441\u0432\u0435\u0442\u0435 \u043D\u0435\u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043D\u043E.", "\u0412\u043E\u0440\u043E\u043D \u043D\u0430 \u0435\u0451 \u043F\u043B\u0435\u0447\u0435 \u0441\u043F\u0438\u0442 \u0438 \u0432\u0438\u0434\u0438\u0442 \u0442\u0435 \u0436\u0435 \u0441\u043D\u044B."] }],
  sucrose: [{ name: "\u0421\u0430\u0445\u0430\u0440\u043E\u0437\u0430", rarity: "common", tags: ["garden", "mist", "gold"], lines: ["\u041E\u043D\u0430 \u0440\u0430\u0437\u0433\u043E\u0432\u0430\u0440\u0438\u0432\u0430\u0435\u0442 \u0441 \u0440\u0430\u0441\u0442\u0435\u043D\u0438\u044F\u043C\u0438 \u0448\u0451\u043F\u043E\u0442\u043E\u043C.", "\u0422\u0435 \u043E\u0442\u0432\u0435\u0447\u0430\u044E\u0442 \u0435\u0439 \u0442\u043E\u043B\u044C\u043A\u043E \u043D\u043E\u0447\u044C\u044E."] }],
  arle: [{ name: "\u0410\u0440\u043B\u0435\u043A\u0438\u043D\u043E", rarity: "legendary", tags: ["vermilion", "ash", "moon"], lines: ["\u041E\u043D\u0430 \u0441\u0438\u0434\u0438\u0442, \u0431\u0443\u0434\u0442\u043E \u043D\u0430 \u0442\u0440\u043E\u043D\u0435, \u0438 \u0436\u0434\u0451\u0442.", "\u0416\u0434\u0430\u0442\u044C \u043E\u043D\u0430 \u0443\u043C\u0435\u0435\u0442 \u043B\u0443\u0447\u0448\u0435 \u0432\u0441\u0435\u0445."] }],
  iris: [{ name: "\u0418\u0440\u0438\u0441", rarity: "epic", tags: ["snow", "moon", "mist"], lines: ["\u0421\u043D\u0435\u0433 \u043F\u0430\u0434\u0430\u0435\u0442 \u0434\u0430\u0436\u0435 \u0432\u043D\u0443\u0442\u0440\u0438 \u0441\u043E\u0431\u043E\u0440\u0430.", "\u041D\u0438\u043A\u0442\u043E \u043D\u0435 \u0441\u043F\u0440\u0430\u0448\u0438\u0432\u0430\u0435\u0442, \u043E\u0442\u043A\u0443\u0434\u0430 \u0432 \u043F\u043E\u0442\u043E\u043B\u043A\u0435 \u0434\u044B\u0440\u0430."] }],
  clorinde: [{ name: "\u041A\u043B\u043E\u0440\u0438\u043D\u0434\u0430", rarity: "epic", tags: ["ink", "moon", "gold"], lines: ["\u0428\u043F\u0430\u0433\u0430 \u043D\u0435 \u043F\u043E\u043A\u0438\u0434\u0430\u0435\u0442 \u043D\u043E\u0436\u0435\u043D \u0431\u0435\u0437 \u043F\u0440\u0438\u0447\u0438\u043D\u044B.", "\u041F\u0440\u0438\u0447\u0438\u043D\u0443 \u043E\u043D\u0430 \u043D\u0430\u0437\u044B\u0432\u0430\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u0441\u043B\u0435 \u0443\u0434\u0430\u0440\u0430."] }],
  dehya: [{ name: "\u0414\u044D\u0445\u044C\u044F", rarity: "rare", tags: ["gold", "ash", "vermilion"], lines: ["\u041F\u0435\u0441\u043E\u043A \u043E\u0441\u0442\u044B\u0432\u0430\u0435\u0442 \u043A \u043D\u043E\u0447\u0438, \u043E\u043D\u0430 \u2014 \u043D\u0435\u0442.", "\u041A\u043E\u0441\u0442\u0451\u0440 \u0433\u043E\u0440\u0438\u0442 \u0440\u043E\u0432\u043D\u043E \u0441\u0442\u043E\u043B\u044C\u043A\u043E, \u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0435\u0439 \u043D\u0443\u0436\u043D\u043E."] }],
  furina: [{ name: "\u0424\u0443\u0440\u0438\u043D\u0430", rarity: "legendary", tags: ["tide", "gold", "moon"], lines: ["\u0417\u0430\u043D\u0430\u0432\u0435\u0441 \u043F\u043E\u0434\u043D\u0438\u043C\u0430\u0435\u0442\u0441\u044F, \u0434\u0430\u0436\u0435 \u0435\u0441\u043B\u0438 \u0437\u0430\u043B\u0430 \u043D\u0435\u0442.", "\u041E\u043D\u0430 \u043A\u043B\u0430\u043D\u044F\u0435\u0442\u0441\u044F \u0432\u043E\u0434\u0435 \u0438 \u0436\u0434\u0451\u0442 \u0430\u043F\u043B\u043E\u0434\u0438\u0441\u043C\u0435\u043D\u0442\u043E\u0432."] }],
  ganyu: [{ name: "\u0413\u0430\u043D\u044C \u042E\u0439", rarity: "epic", tags: ["snow", "moon", "mist"], lines: ["\u041E\u043D\u0430 \u0434\u043E\u043F\u0438\u0441\u044B\u0432\u0430\u0435\u0442 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u0441\u0432\u0438\u0442\u043E\u043A \u043F\u0440\u0438 \u043B\u0443\u043D\u0435.", "\u0427\u0435\u0440\u043D\u0438\u043B\u0430 \u0437\u0430\u043C\u0435\u0440\u0437\u0430\u044E\u0442 \u0440\u0430\u043D\u044C\u0448\u0435, \u0447\u0435\u043C \u043A\u043E\u043D\u0447\u0430\u0435\u0442\u0441\u044F \u0441\u0442\u0440\u043E\u043A\u0430."] }],
  mona: [{ name: "\u041C\u043E\u043D\u0430", rarity: "rare", tags: ["ink", "tide", "moon"], lines: ["\u0417\u0432\u0451\u0437\u0434\u044B \u0433\u043E\u0432\u043E\u0440\u044F\u0442 \u043E\u0445\u043E\u0442\u043D\u043E, \u0435\u0441\u043B\u0438 \u0438\u0445 \u043D\u0435 \u0442\u043E\u0440\u043E\u043F\u0438\u0442\u044C.", "\u041E\u043D\u0430 \u0442\u043E\u0440\u043E\u043F\u0438\u0442 \u0438\u0445 \u0432\u0441\u0451 \u0440\u0430\u0432\u043D\u043E."] }],
  skirk: [{ name: "\u0421\u043A\u0438\u0440\u043A", rarity: "mythic", tags: ["tide", "ash", "moon"], lines: ["\u0411\u0435\u0437\u0434\u043D\u0430 \u043D\u0435 \u043E\u0442\u0440\u0430\u0436\u0430\u0435\u0442 \u043B\u0438\u0446\u043E.", "\u0421\u043A\u0438\u0440\u043A \u0441\u043C\u043E\u0442\u0440\u0438\u0442 \u0442\u0443\u0434\u0430, \u0433\u0434\u0435 \u043E\u0442\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u043D\u0435\u0442."] }],
  yae: [{ name: "\u042F\u044D \u041C\u0438\u043A\u043E", rarity: "legendary", tags: ["vermilion", "ink", "moon"], lines: ["\u041E\u043D\u0430 \u0437\u043D\u0430\u0435\u0442 \u043A\u043E\u043D\u0435\u0446 \u0438\u0441\u0442\u043E\u0440\u0438\u0438 \u0440\u0430\u043D\u044C\u0448\u0435 \u0430\u0432\u0442\u043E\u0440\u0430.", "\u0418 \u0432\u0441\u0451 \u0440\u0430\u0432\u043D\u043E \u0434\u0430\u0451\u0442 \u0435\u043C\u0443 \u0434\u043E\u043F\u0438\u0441\u0430\u0442\u044C."] }],
  yelan: [{ name: "\u0415 \u041B\u0430\u043D\u044C", rarity: "epic", tags: ["tide", "ink", "mist"], lines: ["\u041D\u0438\u0442\u044C \u0443\u0445\u043E\u0434\u0438\u0442 \u0432 \u0442\u0435\u043C\u043D\u043E\u0442\u0443 \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u0442\u0441\u044F \u0441 \u043E\u0442\u0432\u0435\u0442\u043E\u043C.", "\u0412\u043E\u043F\u0440\u043E\u0441 \u043E\u043D\u0430 \u0437\u0430\u0434\u0430\u0451\u0442 \u0440\u0435\u0434\u043A\u043E."] }],
  blackswan: [{ name: "\u0427\u0451\u0440\u043D\u044B\u0439 \u041B\u0435\u0431\u0435\u0434\u044C", rarity: "legendary", tags: ["mist", "ink", "moon"], lines: ["\u041F\u0430\u043C\u044F\u0442\u044C \u2014 \u0442\u043A\u0430\u043D\u044C, \u0438 \u043E\u043D\u0430 \u0443\u043C\u0435\u0435\u0442 \u0435\u0451 \u0440\u0430\u0441\u043F\u0443\u0441\u043A\u0430\u0442\u044C.", "\u0427\u0443\u0436\u0438\u0435 \u0441\u043D\u044B \u043E\u043D\u0430 \u0445\u0440\u0430\u043D\u0438\u0442 \u0430\u043A\u043A\u0443\u0440\u0430\u0442\u043D\u0435\u0435 \u0441\u0432\u043E\u0438\u0445."] }],
  feixiao: [{ name: "\u0424\u044D\u0439\u0441\u044F\u043E", rarity: "epic", tags: ["gold", "ash", "vermilion"], lines: ["\u0412\u0435\u0442\u0435\u0440 \u043D\u0430 \u043B\u0443\u043A\u0430\u0445 \u043D\u0435 \u0441\u0442\u0438\u0445\u0430\u0435\u0442.", "\u041E\u043D\u0430 \u0441\u0442\u0440\u0435\u043B\u044F\u0435\u0442 \u0442\u0443\u0434\u0430, \u043A\u0443\u0434\u0430 \u0432\u0435\u0442\u0435\u0440 \u0435\u0449\u0451 \u043D\u0435 \u0434\u043E\u0448\u0451\u043B."] }],
  astra: [{ name: "\u0410\u0441\u0442\u0440\u0430 \u042F\u043E", rarity: "legendary", tags: ["gold", "moon", "mist"], lines: ["\u0413\u043E\u0440\u043E\u0434 \u0441\u043B\u0443\u0448\u0430\u0435\u0442 \u0435\u0451, \u0434\u0430\u0436\u0435 \u043A\u043E\u0433\u0434\u0430 \u0441\u0446\u0435\u043D\u0430 \u043F\u0443\u0441\u0442\u0430.", "\u041D\u043E\u0442\u0430 \u0434\u0435\u0440\u0436\u0438\u0442\u0441\u044F \u0434\u043E\u043B\u044C\u0448\u0435, \u0447\u0435\u043C \u0441\u0432\u0435\u0442."] }],
  caesar: [{ name: "\u0426\u0435\u0437\u0430\u0440\u044C", rarity: "rare", tags: ["gold", "ash", "vermilion"], lines: ["\u041A\u043E\u0440\u043E\u043D\u0430 \u0441\u0438\u0434\u0438\u0442 \u043A\u0440\u0438\u0432\u043E, \u0438 \u044D\u0442\u043E \u0447\u0430\u0441\u0442\u044C \u043A\u043E\u0440\u043E\u043D\u044B.", "\u0414\u043E\u0440\u043E\u0433\u0430 \u043A\u043E\u043D\u0447\u0430\u0435\u0442\u0441\u044F \u0442\u0430\u043C, \u0433\u0434\u0435 \u043E\u043D\u0430 \u043E\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u0435\u0442\u0441\u044F."] }],
  ellen: [{ name: "\u042D\u043B\u043B\u0435\u043D", rarity: "rare", tags: ["tide", "snow", "moon"], lines: ["\u0425\u0432\u043E\u0441\u0442 \u0432\u044B\u0434\u0430\u0451\u0442 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u0438\u0435 \u0440\u0430\u043D\u044C\u0448\u0435 \u043B\u0438\u0446\u0430.", "\u041B\u0438\u0446\u043E \u043E\u043D\u0430 \u0441\u0442\u0430\u0440\u0430\u0435\u0442\u0441\u044F \u043D\u0435 \u0432\u044B\u0434\u0430\u0432\u0430\u0442\u044C \u0432\u043E\u0432\u0441\u0435."] }],
  evelyn: [{ name: "\u042D\u0432\u0435\u043B\u0438\u043D", rarity: "epic", tags: ["vermilion", "gold", "ash"], lines: ["\u041F\u0435\u0440\u0447\u0430\u0442\u043A\u0430 \u0441\u043D\u044F\u0442\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u043D\u0430 \u043E\u0434\u0438\u043D \u0432\u044B\u0441\u0442\u0440\u0435\u043B.", "\u0412\u0442\u043E\u0440\u043E\u0433\u043E \u043E\u0431\u044B\u0447\u043D\u043E \u043D\u0435 \u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F."] }],
  sunbringer: [{ name: "\u0421\u0430\u043D\u0431\u0440\u0438\u043D\u0433\u0435\u0440", rarity: "epic", tags: ["gold", "vermilion", "moon"], lines: ["\u0421\u043E\u043B\u043D\u0446\u0435 \u043E\u043D\u0430 \u043D\u043E\u0441\u0438\u0442 \u0441 \u0441\u043E\u0431\u043E\u0439.", "\u041D\u043E\u0447\u044C \u043E\u0442 \u044D\u0442\u043E\u0433\u043E \u043D\u0435 \u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0441\u044F \u043A\u043E\u0440\u043E\u0447\u0435."] }],
  trigger: [{ name: "\u0422\u0440\u0438\u0433\u0433\u0435\u0440", rarity: "rare", tags: ["ash", "mist", "moon"], lines: ["\u041F\u0440\u0438\u0446\u0435\u043B \u0434\u0435\u0440\u0436\u0438\u0442 \u0446\u0435\u043B\u044C, \u043A\u043E\u0442\u043E\u0440\u043E\u0439 \u0435\u0449\u0451 \u043D\u0435\u0442.", "\u041E\u043D\u0430 \u0436\u0434\u0451\u0442, \u043F\u043E\u043A\u0430 \u0446\u0435\u043B\u044C \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0441\u0430\u043C\u0430."] }],
  zhuyuan: [{ name: "\u0427\u0436\u0443 \u042E\u0430\u043D\u044C", rarity: "rare", tags: ["vermilion", "ink", "gold"], lines: ["\u0420\u0430\u043F\u043E\u0440\u0442 \u043E\u043D\u0430 \u043F\u0438\u0448\u0435\u0442 \u043A\u043E\u0440\u043E\u0442\u043A\u043E.", "\u0414\u043B\u0438\u043D\u043D\u044B\u043C \u0431\u044B\u0432\u0430\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u0430\u0442\u0440\u0443\u043B\u044C."] }],
  asuna: [{ name: "\u0410\u0441\u0443\u043D\u0430", rarity: "common", tags: ["gold", "garden", "moon"], lines: ["\u0421\u0432\u0435\u0442\u043B\u0430\u044F \u0444\u043E\u0440\u043C\u0430 \u043D\u0435 \u043F\u0430\u0447\u043A\u0430\u0435\u0442\u0441\u044F \u0434\u0430\u0436\u0435 \u0432 \u043F\u044B\u043B\u0438.", "\u041E\u043D\u0430 \u0432\u0441\u0451 \u0440\u0430\u0432\u043D\u043E \u043E\u0442\u0440\u044F\u0445\u0438\u0432\u0430\u0435\u0442 \u0435\u0451 \u0434\u0432\u0430\u0436\u0434\u044B."] }],
  echidna: [{ name: "\u042D\u0445\u0438\u0434\u043D\u0430", rarity: "legendary", tags: ["ink", "mist", "ash"], lines: ["\u0416\u0430\u0434\u043D\u043E\u0441\u0442\u044C \u0443 \u043D\u0435\u0451 \u0442\u0438\u0445\u0430\u044F \u0438 \u0432\u0435\u0436\u043B\u0438\u0432\u0430\u044F.", "\u041E\u043D\u0430 \u043F\u0440\u043E\u0441\u0438\u0442 \u0441\u043E\u0432\u0441\u0435\u043C \u043D\u0435\u043C\u043D\u043E\u0433\u043E: \u0432\u0441\u0451."] }],
  emilia: [{ name: "\u042D\u043C\u0438\u043B\u0438\u044F", rarity: "epic", tags: ["snow", "mist", "moon"], lines: ["\u0421\u0435\u0440\u0435\u0431\u0440\u044F\u043D\u044B\u0435 \u0432\u043E\u043B\u043E\u0441\u044B \u0434\u0435\u0440\u0436\u0430\u0442 \u0438\u043D\u0435\u0439 \u0434\u0430\u0436\u0435 \u043B\u0435\u0442\u043E\u043C.", "\u041E\u043D\u0430 \u0443\u043B\u044B\u0431\u0430\u0435\u0442\u0441\u044F \u0442\u0430\u043A, \u0431\u0443\u0434\u0442\u043E \u0437\u0438\u043C\u0430 \u2014 \u044D\u0442\u043E \u0445\u043E\u0440\u043E\u0448\u043E."] }],
  gura: [{ name: "\u0413\u0443\u0440\u0430", rarity: "common", tags: ["tide", "gold", "moon"], lines: ["\u0410\u043A\u0443\u043B\u0430 \u0432 \u043A\u0430\u043F\u044E\u0448\u043E\u043D\u0435 \u043C\u0435\u043D\u044C\u0448\u0435, \u0447\u0435\u043C \u043A\u0430\u0436\u0435\u0442\u0441\u044F.", "\u041C\u043E\u0440\u0435 \u0437\u0430 \u0435\u0451 \u0441\u043F\u0438\u043D\u043E\u0439 \u2014 \u043D\u0435\u0442."] }],
  makima: [{ name: "\u041C\u0430\u043A\u0438\u043C\u0430", rarity: "mythic", tags: ["vermilion", "ink", "ash"], lines: ["\u041E\u043D\u0430 \u0441\u043C\u043E\u0442\u0440\u0438\u0442, \u0438 \u0440\u0430\u0437\u0433\u043E\u0432\u043E\u0440 \u0443\u0436\u0435 \u0437\u0430\u043A\u043E\u043D\u0447\u0435\u043D.", "\u0421\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A \u0443\u0437\u043D\u0430\u0451\u0442 \u043E\u0431 \u044D\u0442\u043E\u043C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u043C."] }],
  marin: [{ name: "\u041C\u0430\u0440\u0438\u043D", rarity: "rare", tags: ["vermilion", "gold", "garden"], lines: ["\u041A\u043E\u0441\u0442\u044E\u043C \u0441\u0438\u0434\u0438\u0442 \u0438\u0434\u0435\u0430\u043B\u044C\u043D\u043E \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0434\u0438\u043D \u0432\u0435\u0447\u0435\u0440.", "\u042D\u0442\u043E\u0433\u043E \u0432\u0435\u0447\u0435\u0440\u0430 \u0435\u0439 \u0432\u0441\u0435\u0433\u0434\u0430 \u0445\u0432\u0430\u0442\u0430\u0435\u0442."] }],
  rem: [{ name: "\u0420\u0435\u043C", rarity: "epic", tags: ["tide", "moon", "mist"], lines: ["\u0420\u043E\u0433 \u0441\u043A\u0440\u044B\u0442, \u043D\u043E \u043E\u043D\u0430 \u043F\u043E\u043C\u043D\u0438\u0442, \u0447\u0435\u0439 \u043E\u043D.", "\u0423\u0442\u0440\u043E \u043E\u043D\u0430 \u0432\u0441\u0442\u0440\u0435\u0447\u0430\u0435\u0442 \u0440\u0430\u043D\u044C\u0448\u0435 \u0432\u0441\u0435\u0445."] }],
  yoruichi: [{ name: "\u0419\u043E\u0440\u0443\u0438\u0442\u0438", rarity: "mythic", tags: ["gold", "ash", "moon"], lines: ["\u0412\u0441\u043F\u044B\u0448\u043A\u0430 \u043A\u043E\u043D\u0447\u0430\u0435\u0442\u0441\u044F \u0440\u0430\u043D\u044C\u0448\u0435, \u0447\u0435\u043C \u0435\u0451 \u0437\u0430\u043C\u0435\u0447\u0430\u044E\u0442.", "\u0421\u043C\u0435\u0451\u0442\u0441\u044F \u043E\u043D\u0430 \u0443\u0436\u0435 \u043D\u0430 \u0434\u0440\u0443\u0433\u043E\u043C \u043A\u043E\u043D\u0446\u0435 \u0443\u043B\u0438\u0446\u044B."] }]
};
var ART_FILE = {
  raiden: "from-PixAI-2084917845742149500",
  yume: "from-PixAI-2084918234189105182",
  fischl: "from-PixAI-2084918490398470455",
  sucrose: "from-PixAI-2084920328516068201",
  arle: "from-PixAI-2084920669723801787",
  iris: "from-PixAI-2084921918439018166",
  clorinde: "clorinda",
  dehya: "dehya",
  furina: "furina",
  ganyu: "ganyu",
  mona: "mona",
  skirk: "skirk",
  yae: "yae_miko",
  yelan: "yelan",
  blackswan: "black_swan",
  feixiao: "feixiao",
  astra: "astra_yao",
  caesar: "caesar_king",
  ellen: "ellen_joe",
  evelyn: "evelyn_chevalier",
  sunbringer: "sunbringer",
  trigger: "trigger",
  zhuyuan: "zhu_yuan",
  asuna: "asuna_ichinose",
  echidna: "echidna",
  emilia: "emilia",
  gura: "gawr_gura",
  makima: "makima",
  marin: "marin_kitagawa",
  rem: "rem",
  yoruichi: "yoruichi_shihoin"
};
var CARDS = (() => {
  const list = [];
  let index = 0;
  for (const heroine of HEROINES) {
    const looks = LOOKS[heroine.id] ?? [];
    looks.forEach((look, i) => {
      index += 1;
      const file = i === 0 ? ART_FILE[heroine.id] : `${ART_FILE[heroine.id]}-${i + 1}`;
      list.push({
        id: `${heroine.id}-${i + 1}`,
        index,
        heroine: heroine.id,
        name: look.name,
        rarity: look.rarity,
        tags: look.tags,
        lines: look.lines,
        art: `/art/${file}.jpg`
      });
    });
  }
  return list;
})();
var WALLPAPERS = [
  { id: "25970-upscaled", title: "\u041D\u043E\u0447\u043D\u0430\u044F \u0443\u043B\u0438\u0446\u0430", art: "/art/wallpapers/25970-upscaled.jpg" }
];
var CARD_BY_ID = new Map(CARDS.map((c) => [c.id, c]));
var HEROINE_BY_ID = new Map(HEROINES.map((h) => [h.id, h]));
var THEMES = [
  { id: "rain-red", title: "\u0414\u043E\u0436\u0434\u044C \u0438 \u043A\u0440\u0430\u0441\u043D\u043E\u0435", tags: ["rain", "vermilion"], line: "\u041A\u0440\u0430\u0441\u043D\u043E\u0435 \u0432 \u0434\u043E\u0436\u0434\u044C \u043D\u0435 \u0431\u044B\u0432\u0430\u0435\u0442 \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u044B\u043C." },
  { id: "moon-mist", title: "\u041B\u0443\u043D\u0430 \u0438 \u0442\u0443\u043C\u0430\u043D", tags: ["moon", "mist"], line: "\u0421\u0432\u0435\u0442 \u0435\u0441\u0442\u044C, \u0430 \u043F\u0440\u0435\u0434\u043C\u0435\u0442\u0430 \u043D\u0435\u0442." },
  { id: "silence", title: "\u0422\u0438\u0448\u0438\u043D\u0430", tags: ["snow", "mist"], line: "\u0421\u0435\u0433\u043E\u0434\u043D\u044F \u043F\u043E\u0431\u0435\u0436\u0434\u0430\u0435\u0442 \u0442\u043E, \u0447\u0442\u043E \u043D\u0435 \u0437\u0432\u0443\u0447\u0438\u0442." },
  { id: "garden-midnight", title: "\u0421\u0430\u0434 \u043F\u043E\u0441\u043B\u0435 \u043F\u043E\u043B\u0443\u043D\u043E\u0447\u0438", tags: ["garden", "moon"], line: "\u0420\u0430\u0441\u0442\u0435\u043D\u0438\u044F \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u044E\u0442 \u0433\u043B\u0430\u0437\u0430 \u0432 \u0442\u0435\u043C\u043D\u043E\u0442\u0435." },
  { id: "ink-gold", title: "\u0427\u0435\u0440\u043D\u0438\u043B\u0430 \u0438 \u0437\u043E\u043B\u043E\u0442\u043E", tags: ["ink", "gold"], line: "\u0421\u0430\u043C\u043E\u0435 \u0434\u043E\u0440\u043E\u0433\u043E\u0435 \u0432\u0441\u0451 \u0435\u0449\u0451 \u043F\u0438\u0448\u0443\u0442 \u043E\u0442 \u0440\u0443\u043A\u0438." },
  { id: "low-tide", title: "\u041E\u0442\u043B\u0438\u0432", tags: ["tide", "rain"], line: "\u041C\u043E\u0440\u0435 \u043E\u0442\u0441\u0442\u0443\u043F\u0438\u043B\u043E \u0438 \u043E\u0441\u0442\u0430\u0432\u0438\u043B\u043E \u0442\u043E, \u0447\u0442\u043E \u043D\u0435 \u0445\u043E\u0442\u0435\u043B\u043E." },
  { id: "red-night", title: "\u041A\u0440\u0430\u0441\u043D\u0430\u044F \u043D\u043E\u0447\u044C", tags: ["vermilion", "ash"], line: "\u0412\u0441\u0451, \u0447\u0442\u043E \u0433\u043E\u0440\u0435\u043B\u043E, \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0441\u0442\u043E\u0438\u0442 \u0434\u043E\u0440\u043E\u0436\u0435." },
  { id: "gold-garden", title: "\u0417\u043E\u043B\u043E\u0442\u043E\u0439 \u0441\u0430\u0434", tags: ["gold", "garden"], line: "\u041C\u0435\u0442\u0430\u043B\u043B \u0432\u044B\u0440\u043E\u0441, \u0437\u043D\u0430\u0447\u0438\u0442, \u0432\u0440\u0435\u043C\u044F \u0448\u043B\u043E." },
  { id: "night-water", title: "\u041D\u043E\u0447\u043D\u0430\u044F \u0432\u043E\u0434\u0430", tags: ["tide", "moon"], line: "\u041B\u0443\u043D\u0443 \u0432\u0438\u0434\u043D\u043E \u0438 \u0432 \u0432\u043E\u0434\u0435. \u041E\u0441\u043E\u0431\u0435\u043D\u043D\u043E \u0432 \u0432\u043E\u0434\u0435." },
  { id: "stained-snow", title: "\u0421\u043D\u0435\u0433 \u043D\u0430 \u0432\u0438\u0442\u0440\u0430\u0436\u0430\u0445", tags: ["snow", "vermilion"], line: "\u0411\u0435\u043B\u043E\u0435 \u0438 \u043A\u0440\u0430\u0441\u043D\u043E\u0435: \u0435\u0434\u0438\u043D\u0441\u0442\u0432\u0435\u043D\u043D\u0430\u044F \u0437\u0438\u043C\u0430, \u043A\u043E\u0442\u043E\u0440\u0443\u044E \u043D\u0435 \u0437\u0430\u0431\u044B\u0432\u0430\u044E\u0442." }
];
var ECONOMY = {
  startSparks: 600,
  chestSpark: 200,
  manifestSparks: 25,
  sealSparks: 40,
  hallSealSparks: 5,
  hallSealLimit: 3,
  nightBase: 30,
  nightPerHit: 8,
  nightCap: 80,
  duplicateLimit: 3,
  pityEpic: 10,
  pityLegendary: 40,
  pityMythic: 120
};
var SHOP = [
  {
    id: "pass",
    title: "\u041B\u0443\u043D\u043D\u044B\u0439 \u043F\u0440\u043E\u043F\u0443\u0441\u043A",
    price: 250,
    note: "28 \u0434\u043D\u0435\u0439. \u0420\u0430\u043C\u043A\u0438, \u043F\u0438\u0433\u043C\u0435\u043D\u0442, \u043C\u0435\u0441\u0442\u043E \u0432 \u0437\u0430\u043B\u0435 \u0438 \u0433\u0435\u0440\u043E\u0438\u043D\u044F \u043B\u0443\u043D\u044B \u0432 \u043A\u043E\u043D\u0446\u0435.",
    kind: "pass"
  },
  {
    id: "portrait-epic",
    title: "\u041F\u043E\u0440\u0442\u0440\u0435\u0442: \u044D\u043F\u0438\u0447\u0435\u0441\u043A\u0430\u044F",
    price: 150,
    note: "\u041A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u0431\u0435\u0437 \u0440\u0443\u043B\u0435\u0442\u043A\u0438.",
    kind: "portrait"
  },
  {
    id: "portrait-legendary",
    title: "\u041F\u043E\u0440\u0442\u0440\u0435\u0442: \u043B\u0435\u0433\u0435\u043D\u0434\u0430\u0440\u043D\u0430\u044F",
    price: 250,
    note: "\u041A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u0431\u0435\u0437 \u0440\u0443\u043B\u0435\u0442\u043A\u0438.",
    kind: "portrait"
  },
  {
    id: "portrait-mythic",
    title: "\u041F\u043E\u0440\u0442\u0440\u0435\u0442: \u043C\u0438\u0444\u0438\u0447\u0435\u0441\u043A\u0430\u044F",
    price: 400,
    note: "\u041E\u0434\u043D\u0430 \u043D\u0430 \u0432\u0441\u044E \u043B\u0443\u043D\u0443. \u041F\u043E\u043A\u0443\u043F\u0430\u0435\u0442\u0441\u044F \u0443\u0432\u0435\u0440\u0435\u043D\u043D\u043E\u0441\u0442\u044C, \u0430 \u043D\u0435 \u0448\u0430\u043D\u0441.",
    kind: "portrait"
  },
  {
    id: "chest-stars",
    title: "\u0428\u043A\u0430\u0442\u0443\u043B\u043A\u0430 \u0437\u0430 Stars",
    price: 75,
    note: "\u0422\u043E\u0442 \u0436\u0435 \u043F\u0443\u043B, \u0432\u044B\u0431\u043E\u0440 \u043E\u0434\u043D\u043E\u0439 \u0438\u0437 \u0442\u0440\u0451\u0445, \u0442\u0430 \u0436\u0435 \u0448\u043A\u0430\u043B\u0430 \u0433\u0430\u0440\u0430\u043D\u0442\u0438\u0439. \u041D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 \u0442\u0440\u0451\u0445 \u0432 \u0441\u0443\u0442\u043A\u0438.",
    kind: "chest"
  },
  {
    id: "hall-light",
    title: "\u0421\u0432\u0435\u0442 \u0437\u0430\u043B\u0430",
    price: 50,
    note: "\u0412\u0438\u0434\u0435\u043D \u043A\u0430\u0436\u0434\u043E\u043C\u0443, \u043A\u0442\u043E \u043E\u0442\u043A\u0440\u043E\u0435\u0442 \u0442\u0432\u043E\u044E \u043D\u043E\u0447\u044C.",
    kind: "cosmetic"
  },
  {
    id: "hall-frame",
    title: "\u0420\u0430\u043C\u043A\u0430 \u043D\u043E\u0447\u0438",
    price: 100,
    note: "\u041E\u0431\u0440\u0430\u043C\u043B\u0435\u043D\u0438\u0435 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043D\u043E\u0433\u043E \u0437\u0430\u043B\u0430 \u0438 \u043F\u0435\u0440\u0435\u0441\u044B\u043B\u0430\u0435\u043C\u043E\u0433\u043E \u043A\u0430\u0434\u0440\u0430.",
    kind: "cosmetic"
  }
];
var HALL_AUTHORS = [
  "\u044E\u043A\u0438.",
  "kuro_shiro",
  "mimi",
  "\u0422\u0430\u0431\u0438",
  "haru_n",
  "\u96EA\u5B50",
  "Rin",
  "\u0433\u043E\u0441\u043F\u043E\u0436\u0430 \u041A.",
  "nagi",
  "Sora",
  "\u043C\u0438\u043A\u043E",
  "aiko_",
  "\u0442\u0438\u0445\u0438\u0439_\u0441\u0430\u0434",
  "Nox"
];
function dayKey(d = new Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function dayNumber(d = new Date) {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
function themeForDay(day) {
  return THEMES[(day % THEMES.length + THEMES.length) % THEMES.length];
}
function featuredHeroine(day) {
  const moon = Math.floor(day / 28);
  return HEROINES[(moon % HEROINES.length + HEROINES.length) % HEROINES.length];
}

// server/game-worker.ts
class ApiError extends Error {
  status;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function toPlayer(row) {
  return {
    id: row.id,
    name: row.name,
    username: row.username ?? null,
    photo: row.photo ?? null,
    sparks: row.sparks,
    pigment: row.pigment,
    createdAt: row.created_at,
    lastSeal: row.last_seal ?? null,
    pityEpic: row.pity_epic,
    pityLegend: row.pity_legend,
    pityMythic: row.pity_mythic,
    chests: row.chests
  };
}
async function getPlayer(store, id) {
  const row = await store.get("SELECT * FROM players WHERE id = ?1", id);
  return row ? toPlayer(row) : null;
}
async function ensurePlayer(store, id, profile = {}) {
  const existing = await getPlayer(store, id);
  if (existing) {
    if (profile.name && profile.name !== existing.name) {
      await store.run("UPDATE players SET name = ?1, username = ?2, photo = ?3 WHERE id = ?4", profile.name, profile.username ?? existing.username, profile.photo ?? existing.photo, id);
      return { ...existing, name: profile.name };
    }
    return existing;
  }
  await store.run(`INSERT INTO players (id, name, username, photo, sparks, pigment, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)`, id, profile.name || "\u0413\u043E\u0441\u0442\u044C", profile.username ?? null, profile.photo ?? null, ECONOMY.startSparks, Date.now());
  await log(store, id, "start", ECONOMY.startSparks, "\u0441\u0442\u0430\u0440\u0442\u043E\u0432\u044B\u0439 \u043A\u0430\u043F\u0438\u0442\u0430\u043B");
  return await getPlayer(store, id);
}
async function addSparks(store, id, delta) {
  await store.run("UPDATE players SET sparks = MAX(0, sparks + ?1) WHERE id = ?2", Math.round(delta), id);
}
async function addPigment(store, id, delta) {
  await store.run("UPDATE players SET pigment = MAX(0, pigment + ?1) WHERE id = ?2", Math.round(delta), id);
}
async function log(store, playerId, kind, amount, meta = "") {
  await store.run("INSERT INTO log (player_id, kind, amount, meta, at) VALUES (?1, ?2, ?3, ?4, ?5)", playerId, kind, amount, meta, Date.now());
}
function cardData(card, reveal = false) {
  return {
    id: card.id,
    index: card.index,
    heroine: card.heroine,
    name: card.name,
    rarity: card.rarity,
    tags: card.tags,
    art: card.art,
    lines: reveal ? card.lines : null
  };
}
function metaView(authMode) {
  return {
    tags: TAGS,
    rarities: RARITIES,
    heroines: HEROINES,
    themes: THEMES,
    series: SERIES,
    wallpapers: WALLPAPERS,
    shop: SHOP,
    economy: ECONOMY,
    authMode
  };
}
async function instancesOf(store, playerId) {
  return store.all("SELECT * FROM instances WHERE player_id = ?1 ORDER BY acquired_at ASC", playerId);
}
async function copiesOf(store, playerId, cardId) {
  const row = await store.get("SELECT COUNT(*) AS n FROM instances WHERE player_id = ?1 AND card_id = ?2", playerId, cardId);
  return row?.n ?? 0;
}
async function ownedAlbumIds(store, playerId) {
  const rows = await store.all("SELECT card_id, first_at FROM album WHERE player_id = ?1", playerId);
  return new Map(rows.map((r) => [r.card_id, r.first_at]));
}
async function albumView(store, playerId) {
  const owned = await ownedAlbumIds(store, playerId);
  const instances = await instancesOf(store, playerId);
  return {
    total: CARDS.length,
    owned: owned.size,
    cards: CARDS.map((card) => {
      const mine = instances.filter((i) => i.card_id === card.id);
      return {
        ...cardData(card, mine.some((i) => i.manifested === 1)),
        owned: owned.has(card.id),
        firstAt: owned.get(card.id) ?? null,
        copies: mine.length,
        instanceIds: mine.map((i) => i.id),
        manifested: mine.some((i) => i.manifested === 1),
        unmanifestedIds: mine.filter((i) => i.manifested === 0).map((i) => i.id)
      };
    })
  };
}
async function nightOfDay(store, playerId, day) {
  return store.get("SELECT * FROM nights WHERE player_id = ?1 AND day = ?2", playerId, day);
}
async function nightView(store, playerId, day) {
  const row = await nightOfDay(store, playerId, day);
  if (!row)
    return null;
  const instanceIds = JSON.parse(row.cards);
  const cards = (await Promise.all(instanceIds.map(async (id) => {
    const inst = await store.get("SELECT * FROM instances WHERE id = ?1", id);
    const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
    return card ? cardData(card, true) : null;
  }))).filter(Boolean);
  const theme = THEMES.find((t) => t.id === row.theme_id) ?? themeForDay(dayNumber());
  return {
    id: row.id,
    day: row.day,
    theme,
    cards,
    hits: row.hits,
    score: row.score,
    best: row.best,
    publishedAt: row.published_at
  };
}
function offerView(row) {
  const ids = JSON.parse(row.cards);
  return {
    id: row.id,
    kind: row.kind,
    cards: ids.map((id) => CARD_BY_ID.get(id)).filter((c) => Boolean(c)).map((c) => cardData(c))
  };
}
async function stateView(store, player, authMode) {
  const day = dayKey();
  const dn = dayNumber();
  const theme = themeForDay(dn);
  const featured = featuredHeroine(dn);
  const offerRow = await store.get("SELECT id, kind, cards, created_at, used FROM offers WHERE player_id = ?1 AND used = 0 ORDER BY created_at DESC LIMIT 1", player.id);
  const albumCount = await store.get("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1", player.id);
  const sealsToday = await store.get("SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day = ?2", player.id, day);
  return {
    day,
    player: {
      id: player.id,
      name: player.name,
      photo: player.photo,
      sparks: player.sparks,
      pigment: player.pigment,
      chests: player.chests,
      createdAt: player.createdAt
    },
    theme,
    featured,
    seal: {
      available: player.lastSeal !== day,
      amount: ECONOMY.sealSparks
    },
    pity: {
      epic: player.pityEpic,
      legend: player.pityLegend,
      mythic: player.pityMythic,
      epicIn: Math.max(1, ECONOMY.pityEpic - player.pityEpic),
      legendIn: Math.max(1, ECONOMY.pityLegendary - player.pityLegend),
      mythIn: Math.max(1, ECONOMY.pityMythic - player.pityMythic)
    },
    night: await nightView(store, player.id, day),
    pendingOffer: offerRow ? offerView(offerRow) : null,
    album: { owned: albumCount?.n ?? 0, total: CARDS.length },
    hallSeals: { used: sealsToday?.n ?? 0, limit: ECONOMY.hallSealLimit },
    constants: ECONOMY,
    authMode
  };
}
function random() {
  return Math.random();
}
function weightedRarity() {
  const roll = random() * 100;
  let acc = 0;
  const order = ["common", "rare", "epic", "legendary", "mythic"];
  for (const r of order) {
    acc += RARITIES[r].chance;
    if (roll < acc)
      return r;
  }
  return "common";
}
function rollRarity(player) {
  const epicStreak = player.pityEpic + 1;
  const legendStreak = player.pityLegend + 1;
  const mythStreak = player.pityMythic + 1;
  if (mythStreak >= ECONOMY.pityMythic)
    return "mythic";
  if (legendStreak >= ECONOMY.pityLegendary) {
    return random() < 0.15 ? "mythic" : "legendary";
  }
  if (epicStreak >= ECONOMY.pityEpic) {
    const r = random() * 100;
    return r < 85 ? "epic" : r < 98.6 ? "legendary" : "mythic";
  }
  return weightedRarity();
}
async function applyPity(store, player, rarity) {
  let pe = player.pityEpic + 1;
  let pl = player.pityLegend + 1;
  let pm = player.pityMythic + 1;
  if (rarity === "mythic") {
    pe = 0;
    pl = 0;
    pm = 0;
  } else if (rarity === "legendary") {
    pe = 0;
    pl = 0;
  } else if (rarity === "epic") {
    pe = 0;
  }
  await store.run("UPDATE players SET pity_epic = ?1, pity_legend = ?2, pity_mythic = ?3 WHERE id = ?4", pe, pl, pm, player.id);
}
function sampleUnique(pool, count, weightOf) {
  const bag = [...pool];
  const out = [];
  while (out.length < count && bag.length > 0) {
    const weights = bag.map(weightOf);
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = random() * total;
    let idx = bag.length - 1;
    for (let i = 0;i < bag.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    out.push(bag.splice(idx, 1)[0]);
  }
  return out;
}
async function openChest(store, player, kind, authMode) {
  if (kind === "stars") {
    throw new ApiError(400, "\u041E\u043F\u043B\u0430\u0442\u0430 Stars \u0435\u0449\u0451 \u043D\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0430 \u043A \u0431\u043E\u0442\u0443");
  }
  const cost = ECONOMY.chestSpark;
  if (player.sparks < cost) {
    throw new ApiError(402, `\u041D\u0435 \u0445\u0432\u0430\u0442\u0430\u0435\u0442 \u0438\u0441\u043A\u0440: \u043D\u0443\u0436\u043D\u043E ${cost}`);
  }
  const rarity = rollRarity(player);
  const pool = CARDS.filter((c) => c.rarity === rarity);
  const featured = featuredHeroine(dayNumber()).id;
  const weight = (c) => kind === "stars" && c.heroine === featured ? 2.5 : 1;
  const candidates = sampleUnique(pool.length ? pool : CARDS, 3, weight);
  const idsJson = JSON.stringify(candidates.map((c) => c.id));
  const id = crypto.randomUUID();
  await store.run("INSERT INTO offers (id, player_id, kind, cards, created_at, used) VALUES (?1, ?2, ?3, ?4, ?5, 0)", id, player.id, kind, idsJson, Date.now());
  await applyPity(store, player, rarity);
  await addSparks(store, player.id, -cost);
  await store.run("UPDATE players SET chests = chests + 1 WHERE id = ?1", player.id);
  await log(store, player.id, "chest", -cost, rarity);
  const fresh = await getPlayer(store, player.id);
  return {
    offer: offerView({ id, kind, cards: idsJson }),
    rarity,
    sparks: fresh.sparks,
    pity: (await stateView(store, fresh, authMode)).pity
  };
}
async function pickFromOffer(store, player, offerId, cardId) {
  const offer = await store.get("SELECT * FROM offers WHERE id = ?1", offerId);
  if (!offer || offer.player_id !== player.id)
    throw new ApiError(404, "\u0428\u043A\u0430\u0442\u0443\u043B\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  if (offer.used)
    throw new ApiError(409, "\u042D\u0442\u0430 \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0430 \u0443\u0436\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u0430");
  if (Date.now() - offer.created_at > 30 * 60 * 1000)
    throw new ApiError(410, "\u0428\u043A\u0430\u0442\u0443\u043B\u043A\u0430 \u043E\u0441\u0442\u044B\u043B\u0430 \u2014 \u043E\u0442\u043A\u0440\u043E\u0439 \u043D\u043E\u0432\u0443\u044E");
  const ids = JSON.parse(offer.cards);
  if (!ids.includes(cardId))
    throw new ApiError(400, "\u0422\u0430\u043A\u043E\u0439 \u043A\u0430\u0440\u0442\u044B \u0432 \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0435 \u043D\u0435\u0442");
  const card = CARD_BY_ID.get(cardId);
  const copies = await copiesOf(store, player.id, cardId);
  const albumRow = await store.get("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1 AND card_id = ?2", player.id, cardId);
  const isNew = !albumRow?.n;
  await store.run("UPDATE offers SET used = 1 WHERE id = ?1", offerId);
  let converted = false;
  let pigment = 0;
  let instanceId = null;
  if (copies >= ECONOMY.duplicateLimit) {
    converted = true;
    pigment = RARITIES[card.rarity].pigment;
    await addPigment(store, player.id, pigment);
    await log(store, player.id, "pigment", pigment, `${card.id} (\u043B\u0438\u043C\u0438\u0442 \u043A\u043E\u043F\u0438\u0439)`);
  } else {
    instanceId = crypto.randomUUID();
    await store.run("INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, 'chest')", instanceId, player.id, cardId, Date.now());
    await store.run("INSERT OR IGNORE INTO album (player_id, card_id, first_at) VALUES (?1, ?2, ?3)", player.id, cardId, Date.now());
    await log(store, player.id, "card", 0, cardId);
  }
  const fresh = await getPlayer(store, player.id);
  return {
    card: cardData(card, false),
    instanceId,
    isNew,
    converted,
    pigment,
    sparks: fresh.sparks,
    pigmentTotal: fresh.pigment,
    copies: converted ? copies : copies + 1
  };
}
async function manifestCard(store, player, instanceId) {
  const inst = await store.get("SELECT * FROM instances WHERE id = ?1", instanceId);
  if (!inst || inst.player_id !== player.id)
    throw new ApiError(404, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  const card = CARD_BY_ID.get(inst.card_id);
  if (inst.manifested) {
    return { already: true, card: cardData(card, true), sparks: player.sparks, gained: 0 };
  }
  await store.run("UPDATE instances SET manifested = 1 WHERE id = ?1", instanceId);
  await addSparks(store, player.id, ECONOMY.manifestSparks);
  await log(store, player.id, "manifest", ECONOMY.manifestSparks, card.id);
  const fresh = await getPlayer(store, player.id);
  return {
    already: false,
    card: cardData(card, true),
    gained: ECONOMY.manifestSparks,
    sparks: fresh.sparks
  };
}
function scoreHits(cards, theme) {
  let hits = 0;
  for (const card of cards) {
    for (const tag of theme.tags) {
      if (card.tags.includes(tag))
        hits += 1;
    }
  }
  return hits;
}
function nightSparks(hits) {
  if (hits >= 6)
    return ECONOMY.nightCap;
  return Math.min(ECONOMY.nightCap, ECONOMY.nightBase + hits * ECONOMY.nightPerHit);
}
async function publishNight(store, player, instanceIds) {
  if (!Array.isArray(instanceIds) || instanceIds.length !== 3) {
    throw new ApiError(400, "\u0412 \u0437\u0430\u043B\u0435 \u0440\u043E\u0432\u043D\u043E \u0442\u0440\u0438 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438");
  }
  if (new Set(instanceIds).size !== 3)
    throw new ApiError(400, "\u041D\u0443\u0436\u043D\u044B \u0442\u0440\u0438 \u0440\u0430\u0437\u043D\u044B\u0435 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438");
  const day = dayKey();
  const theme = themeForDay(dayNumber());
  const cards = [];
  for (const id of instanceIds) {
    const inst = await store.get("SELECT * FROM instances WHERE id = ?1", id);
    if (!inst || inst.player_id !== player.id)
      throw new ApiError(404, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
    if (!inst.manifested)
      throw new ApiError(400, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043F\u0440\u043E\u044F\u0432\u0438 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443");
    const card = CARD_BY_ID.get(inst.card_id);
    if (!card)
      throw new ApiError(404, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
    cards.push(card);
  }
  const hits = scoreHits(cards, theme);
  const score = nightSparks(hits);
  const existing = await nightOfDay(store, player.id, day);
  const best = Math.max(existing?.best ?? 0, score);
  const gained = Math.max(0, score - (existing?.best ?? 0));
  if (existing) {
    await store.run("UPDATE nights SET cards = ?1, theme_id = ?2, hits = ?3, score = ?4, best = ?5, published_at = ?6 WHERE id = ?7", JSON.stringify(instanceIds), theme.id, hits, score, best, Date.now(), existing.id);
  } else {
    await store.run("INSERT INTO nights (id, player_id, day, theme_id, cards, hits, score, best, published_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)", crypto.randomUUID(), player.id, day, theme.id, JSON.stringify(instanceIds), hits, score, best, Date.now());
  }
  if (gained > 0) {
    await addSparks(store, player.id, gained);
    await log(store, player.id, "night", gained, `${theme.id} ${hits}/6`);
  }
  const fresh = await getPlayer(store, player.id);
  return {
    night: await nightView(store, player.id, day),
    hits,
    score,
    gained,
    sparks: fresh.sparks
  };
}
async function nightById(store, id) {
  const row = await store.get("SELECT * FROM nights WHERE id = ?1", id);
  if (!row)
    return null;
  const player = await getPlayer(store, row.player_id);
  const cards = (await Promise.all(JSON.parse(row.cards).map(async (instanceId) => {
    const inst = await store.get("SELECT * FROM instances WHERE id = ?1", instanceId);
    const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
    return card ? cardData(card, true) : null;
  }))).filter(Boolean);
  return {
    id: row.id,
    day: row.day,
    theme: THEMES.find((t) => t.id === row.theme_id) ?? THEMES[0],
    cards,
    hits: row.hits,
    score: row.score,
    author: player?.name ?? "\u0413\u043E\u0441\u0442\u044C"
  };
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function pickHallCards(theme, rng) {
  const chosen = [];
  const hasThemeTag = (c) => c.tags.some((t) => theme.tags.includes(t));
  for (let slot = 0;slot < 3; slot++) {
    const wantMatch = rng() < 0.66;
    const pool = CARDS.filter((c) => !chosen.includes(c) && (!wantMatch || hasThemeTag(c)));
    const fallback = CARDS.filter((c) => !chosen.includes(c));
    const bag = pool.length ? pool : fallback;
    chosen.push(bag[Math.floor(rng() * bag.length)]);
  }
  return chosen;
}
async function hallsView(store, playerId, day) {
  const dn = dayNumber(new Date(`${day}T12:00:00`));
  const theme = themeForDay(dn);
  const rng = mulberry32(dn * 7919 + 13);
  const authors = [...HALL_AUTHORS].map((a, i) => ({ a, k: rng() + i * 0.0001 })).sort((x, y) => x.k - y.k).slice(0, 4).map((x) => x.a);
  const sealedRows = await store.all("SELECT hall_id FROM hall_seals WHERE player_id = ?1 AND day = ?2", playerId, day);
  const sealed = new Set(sealedRows.map((r) => r.hall_id));
  const halls = authors.map((author, i) => {
    const cards = pickHallCards(theme, rng);
    const hits = scoreHits(cards, theme);
    return {
      id: `h-${day}-${i}`,
      author,
      cards: cards.map((c) => cardData(c)),
      hits,
      score: nightSparks(hits),
      sealed: sealed.has(`h-${day}-${i}`)
    };
  });
  return { day, theme, halls };
}
async function sealHall(store, player, hallId, day) {
  const usedRow = await store.get("SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day = ?2", player.id, day);
  const used = usedRow?.n ?? 0;
  if (used >= ECONOMY.hallSealLimit)
    throw new ApiError(429, "\u041D\u0430 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u043F\u0435\u0447\u0430\u0442\u0438 \u043A\u043E\u043D\u0447\u0438\u043B\u0438\u0441\u044C");
  const alreadyRow = await store.get("SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND hall_id = ?2 AND day = ?3", player.id, hallId, day);
  if (alreadyRow?.n)
    throw new ApiError(409, "\u0422\u044B \u0443\u0436\u0435 \u043E\u0441\u0442\u0430\u0432\u0438\u043B \u043F\u0435\u0447\u0430\u0442\u044C \u0432 \u044D\u0442\u043E\u043C \u0437\u0430\u043B\u0435");
  await store.run("INSERT INTO hall_seals (player_id, hall_id, day, at) VALUES (?1, ?2, ?3, ?4)", player.id, hallId, day, Date.now());
  await addSparks(store, player.id, ECONOMY.hallSealSparks);
  await log(store, player.id, "hall_seal", ECONOMY.hallSealSparks, hallId);
  const fresh = await getPlayer(store, player.id);
  return {
    gained: ECONOMY.hallSealSparks,
    sparks: fresh.sparks,
    used: used + 1,
    limit: ECONOMY.hallSealLimit
  };
}
async function dailySeal(store, player) {
  const day = dayKey();
  if (player.lastSeal === day)
    throw new ApiError(409, "\u041F\u0435\u0447\u0430\u0442\u044C \u0437\u0430 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0443\u0436\u0435 \u0441\u0442\u043E\u0438\u0442");
  await store.run("UPDATE players SET last_seal = ?1 WHERE id = ?2", day, player.id);
  await addSparks(store, player.id, ECONOMY.sealSparks);
  await log(store, player.id, "seal", ECONOMY.sealSparks, day);
  const fresh = await getPlayer(store, player.id);
  return { gained: ECONOMY.sealSparks, sparks: fresh.sparks };
}
async function dismantle(store, player, instanceId) {
  const inst = await store.get("SELECT * FROM instances WHERE id = ?1", instanceId);
  if (!inst || inst.player_id !== player.id)
    throw new ApiError(404, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  const card = CARD_BY_ID.get(inst.card_id);
  const copies = await copiesOf(store, player.id, inst.card_id);
  if (copies <= 1)
    throw new ApiError(400, "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u043A\u043E\u043F\u0438\u044E \u043D\u0435 \u0440\u0430\u0437\u0431\u0438\u0440\u0430\u0435\u043C \u2014 \u043E\u043D\u0430 \u0434\u0435\u0440\u0436\u0438\u0442 \u0430\u043B\u044C\u0431\u043E\u043C");
  if (card.rarity === "mythic")
    throw new ApiError(400, "\u041C\u0438\u0444\u0438\u0447\u0435\u0441\u043A\u0438\u0435 \u0432 \u043F\u0438\u0433\u043C\u0435\u043D\u0442 \u043D\u0435 \u0440\u0430\u0437\u0431\u0438\u0440\u0430\u044E\u0442\u0441\u044F");
  const todayNight = await nightOfDay(store, player.id, dayKey());
  if (todayNight && JSON.parse(todayNight.cards).includes(instanceId)) {
    throw new ApiError(400, "\u042D\u0442\u0430 \u043A\u043E\u043F\u0438\u044F \u0441\u0442\u043E\u0438\u0442 \u0432 \u0441\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u0435\u0439 \u043D\u043E\u0447\u0438");
  }
  const pigment = RARITIES[card.rarity].pigment;
  await store.run("DELETE FROM instances WHERE id = ?1", instanceId);
  await addPigment(store, player.id, pigment);
  await log(store, player.id, "pigment", pigment, `\u0440\u0430\u0437\u0431\u043E\u0440 ${card.id}`);
  const fresh = await getPlayer(store, player.id);
  return { pigment, pigmentTotal: fresh.pigment };
}

// server/d1-store.ts
var STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '\u0413\u043E\u0441\u0442\u044C', username TEXT, photo TEXT, sparks INTEGER NOT NULL DEFAULT 0, pigment INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_seal TEXT, pity_epic INTEGER NOT NULL DEFAULT 0, pity_legend INTEGER NOT NULL DEFAULT 0, pity_mythic INTEGER NOT NULL DEFAULT 0, chests INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS instances (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, card_id TEXT NOT NULL, manifested INTEGER NOT NULL DEFAULT 0, acquired_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'chest')`,
  `CREATE INDEX IF NOT EXISTS idx_inst_player ON instances(player_id)`,
  `CREATE TABLE IF NOT EXISTS album (player_id TEXT NOT NULL, card_id TEXT NOT NULL, first_at INTEGER NOT NULL, PRIMARY KEY (player_id, card_id))`,
  `CREATE TABLE IF NOT EXISTS offers (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, kind TEXT NOT NULL, cards TEXT NOT NULL, created_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_offers_player ON offers(player_id, used)`,
  `CREATE TABLE IF NOT EXISTS nights (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, day TEXT NOT NULL, theme_id TEXT NOT NULL, cards TEXT NOT NULL, hits INTEGER NOT NULL, score INTEGER NOT NULL, best INTEGER NOT NULL DEFAULT 0, published_at INTEGER NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_nights_day ON nights(player_id, day)`,
  `CREATE TABLE IF NOT EXISTS hall_seals (player_id TEXT NOT NULL, hall_id TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, hall_id, day))`,
  `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, meta TEXT, at INTEGER NOT NULL)`
];

class D1Store {
  d1;
  ready = null;
  constructor(d1) {
    this.d1 = d1;
  }
  ensure() {
    if (!this.ready) {
      this.ready = this.d1.batch(STATEMENTS.map((sql) => this.d1.prepare(sql))).then(() => {
        return;
      });
    }
    return this.ready;
  }
  all(sql, ...params) {
    return this.ensure().then(() => this.d1.prepare(sql).bind(...params).all().then((r) => r.results ?? []));
  }
  get(sql, ...params) {
    return this.ensure().then(() => this.d1.prepare(sql).bind(...params).first());
  }
  run(sql, ...params) {
    return this.ensure().then(() => this.d1.prepare(sql).bind(...params).run().then(() => {
      return;
    }));
  }
}

// server/telegram-worker.ts
import { createHmac as createHmac2, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
function safeEqual2(a, b) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length)
    return false;
  return timingSafeEqual2(ba, bb);
}
function webhookSecret(botToken) {
  return createHmac2("sha256", botToken).update("noyume-webhook").digest("hex").slice(0, 32);
}
async function callApi(botToken, method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({ ok: false, description: "bad json" }));
  return data;
}
function startPayload(chatId) {
  return {
    chat_id: chatId,
    text: `\uD83C\uDF19 <b>\u041D\u043E\u0447\u043D\u043E\u0439 \u0430\u043B\u044C\u0431\u043E\u043C</b>

` + `\u041A\u0430\u0436\u0434\u0443\u044E \u043D\u043E\u0447\u044C \u0432 \u0433\u043E\u0440\u043E\u0434\u0435 \u043F\u0440\u043E\u044F\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u043D\u043E\u0432\u0430\u044F \u0442\u0435\u043C\u0430 \u2014 \u0441\u043E\u0431\u0438\u0440\u0430\u0439 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438, \u0432\u044B\u0441\u0442\u0430\u0432\u043B\u044F\u0439 \u0441\u0432\u043E\u0439 \u0437\u0430\u043B \u0438 \u043E\u0441\u0442\u0430\u0432\u043B\u044F\u0439 \u043F\u0435\u0447\u0430\u0442\u0438 \u0432 \u0447\u0443\u0436\u0438\u0445.

` + "\u0422\u0432\u043E\u0439 \u0441\u0442\u0430\u0440\u0442\u043E\u0432\u044B\u0439 \u0437\u0430\u043F\u0430\u0441: 600 \u0438\u0441\u043A\u0440 \u0438 \u0441\u0443\u043D\u0434\u0443\u043A. \u0416\u043C\u0438 \u043A\u043D\u043E\u043F\u043A\u0443 \u043D\u0438\u0436\u0435 \u2014 \u0438 \u0434\u043E\u0431\u0440\u043E\u0439 \u043D\u043E\u0447\u0438.",
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [[{ text: "\uD83C\uDFA8 \u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0438\u0433\u0440\u0443", web_app: { url: WEB_APP_URL ?? "" } }]]
    }
  };
}
var WEB_APP_URL = null;
async function handleUpdate(botToken, update, webAppUrl) {
  WEB_APP_URL = webAppUrl;
  const from = update.message?.from ?? update.callback_query?.from;
  const chatId = update.message?.chat.id;
  const text = (update.message?.text ?? "").trim();
  if (chatId && (text.startsWith("/start") || text.startsWith("/game") || text === "/")) {
    await callApi(botToken, "sendMessage", startPayload(chatId));
    return;
  }
  if (chatId && from && text) {
    await callApi(botToken, "sendMessage", {
      chat_id: chatId,
      text: "\u0418\u0433\u0440\u0430 \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u0432 \u043C\u0435\u043D\u044E \u0438\u043B\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u043E\u0439 /start \uD83C\uDF19"
    });
  }
}
function checkWebhookSecret(req, botToken) {
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  const want = webhookSecret(botToken);
  if (!got || got.length !== want.length)
    return false;
  return safeEqual2(got, want);
}
async function setupBot(botToken, webAppUrl, webhookUrl) {
  const out = {};
  const setCommands = await callApi(botToken, "setMyCommands", {
    commands: [
      { command: "start", description: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u041D\u043E\u0447\u043D\u043E\u0439 \u0430\u043B\u044C\u0431\u043E\u043C" },
      { command: "game", description: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0438\u0433\u0440\u0443" }
    ]
  });
  out.setCommands = setCommands.ok ? "ok" : setCommands.description;
  const menu = await callApi(botToken, "setChatMenuButton", {
    menu_button: { type: "web_app", text: "\u041D\u043E\u0447\u043D\u043E\u0439 \u0430\u043B\u044C\u0431\u043E\u043C", web_app: { url: webAppUrl } }
  });
  out.menuButton = menu.ok ? "ok" : menu.description;
  const hook = await callApi(botToken, "setWebhook", {
    url: webhookUrl,
    secret_token: webhookSecret(botToken),
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true
  });
  out.webhook = hook.ok ? { url: webhookUrl } : hook.description;
  const info = await callApi(botToken, "getWebhookInfo", {});
  out.info = info.result ?? info.description;
  const me = await callApi(botToken, "getMe", {});
  out.me = me.result ?? me.description;
  return out;
}

// server/worker.ts
var json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});
async function readJson(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
var worker_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method.toUpperCase();
    const store = new D1Store(env.DB);
    const botToken = env.BOT_TOKEN ?? env.BOT_TOKEN_TELEGRAM ?? env.TELEGRAM_BOT_TOKEN ?? "";
    const authMode = botToken ? "telegram" : "dev";
    if (method === "GET" || method === "HEAD") {
      const asset = await env.ASSETS.fetch(req);
      if (asset.status !== 404)
        return asset;
    }
    try {
      if (path === "/api/health") {
        return json({ ok: true, auth: authMode, time: Date.now() });
      }
      if (path === "/api/bot/setup" && method === "GET" && botToken) {
        if (url.searchParams.get("confirm") !== "noyume-setup") {
          return json({ error: "\u041D\u0443\u0436\u0435\u043D ?confirm=noyume-setup" }, 403);
        }
        const base = new URL(req.url).origin;
        const result = await setupBot(botToken, base, `${base}/api/bot/hook/${webhookSecret(botToken)}`);
        return json(result);
      }
      if (path.startsWith("/api/bot/hook/") && method === "POST" && botToken) {
        if (!checkWebhookSecret(req, botToken))
          return json({ error: "\u041F\u043B\u043E\u0445\u043E\u0439 \u0441\u0435\u043A\u0440\u0435\u0442 webhook" }, 401);
        const update = await readJson(req);
        await handleUpdate(botToken, update, new URL(req.url).origin);
        return json({ ok: true });
      }
      if (path === "/api/meta" && method === "GET") {
        return json(metaView(authMode));
      }
      if (path.startsWith("/api/night/") && method === "GET") {
        const night = await nightById(store, path.slice("/api/night/".length));
        if (!night)
          return json({ error: "\u041D\u043E\u0447\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430" }, 404);
        return json(night);
      }
      const user = identify(req, botToken);
      const player = await ensurePlayer(store, user.id, {
        name: user.name,
        username: user.username,
        photo: user.photo
      });
      if (path === "/api/state" && method === "GET")
        return json(await stateView(store, player, authMode));
      if (path === "/api/album" && method === "GET")
        return json(await albumView(store, player.id));
      if (path === "/api/halls" && method === "GET")
        return json(await hallsView(store, player.id, dayKey()));
      if (path === "/api/seal" && method === "POST")
        return json(await dailySeal(store, player));
      if (path === "/api/chest/open" && method === "POST") {
        const body = await readJson(req);
        const kind = body.kind === "stars" ? "stars" : "spark";
        return json(await openChest(store, player, kind, authMode));
      }
      if (path === "/api/chest/pick" && method === "POST") {
        const body = await readJson(req);
        if (!body.offerId || !body.cardId)
          return json({ error: "\u041D\u0443\u0436\u043D\u044B offerId \u0438 cardId" }, 400);
        return json(await pickFromOffer(store, player, body.offerId, body.cardId));
      }
      if (path === "/api/manifest" && method === "POST") {
        const body = await readJson(req);
        if (!body.instanceId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D instanceId" }, 400);
        return json(await manifestCard(store, player, body.instanceId));
      }
      if (path === "/api/night" && method === "POST") {
        const body = await readJson(req);
        return json(await publishNight(store, player, body.instanceIds ?? []));
      }
      if (path === "/api/hall/seal" && method === "POST") {
        const body = await readJson(req);
        if (!body.hallId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D hallId" }, 400);
        return json(await sealHall(store, player, body.hallId, dayKey()));
      }
      if (path === "/api/dismantle" && method === "POST") {
        const body = await readJson(req);
        if (!body.instanceId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D instanceId" }, 400);
        return json(await dismantle(store, player, body.instanceId));
      }
      if (path === "/api/dev/reset" && method === "POST") {
        if (authMode === "telegram")
          return json({ error: "\u0422\u043E\u043B\u044C\u043A\u043E \u0432 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u043E\u043C \u0440\u0435\u0436\u0438\u043C\u0435" }, 403);
        return json({ error: "\u041D\u0430 \u043E\u0431\u043B\u0430\u043A\u0435 \u0441\u0431\u0440\u043E\u0441 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D" }, 403);
      }
      if (path.startsWith("/api/"))
        return json({ error: "\u041D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E" }, 404);
      return new Response("\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430", { status: 404 });
    } catch (err) {
      if (err instanceof Response)
        return err;
      if (err instanceof ApiError)
        return json({ error: err.message }, err.status);
      console.error("[api]", method, path, err);
      return json({ error: "\u0412\u043D\u0443\u0442\u0440\u0435\u043D\u043D\u044F\u044F \u043E\u0448\u0438\u0431\u043A\u0430" }, 500);
    }
  }
};
export {
  worker_default as default
};
