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
  duplicateLimit: 5,
  pityEpic: 10,
  pityLegendary: 40,
  pityMythic: 120
};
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

// content/balance.ts
var MAX_LEVEL = 10;
var MAX_RANK = 5;
var LEVEL_STAT_STEP = 0.06;
var RANK_STAT_STEP = 0.08;
function levelStatMul(level) {
  return 1 + LEVEL_STAT_STEP * (Math.min(Math.max(level, 1), MAX_LEVEL) - 1);
}
function rankStatMul(rank) {
  return 1 + RANK_STAT_STEP * (Math.min(Math.max(rank, 1), MAX_RANK) - 1);
}
function xpForLevel(level) {
  return 20 * Math.min(Math.max(level, 1), MAX_LEVEL - 1);
}
function xpPerWin(chapter) {
  return 12 + 3 * Math.max(1, chapter);
}
var COPIES_FOR_RANK = { 2: 2, 3: 4, 4: 8, 5: 16 };
var CHAPTER_REWARDS = {
  1: [50, 60, 70, 80, 90, 150],
  2: [70, 80, 90, 100, 110, 200],
  3: [90, 100, 110, 120, 130, 250],
  4: [110, 120, 130, 140, 150, 300]
};
var DIFFICULTIES = [
  { id: "normal", title: "\u041E\u0431\u044B\u0447\u043D\u044B\u0439", order: 1, enemyMul: 1, rewardMul: 1 },
  { id: "hard", title: "\u0421\u043B\u043E\u0436\u043D\u044B\u0439", order: 2, enemyMul: 1.35, rewardMul: 1.3 },
  { id: "expert", title: "\u042D\u043A\u0441\u043F\u0435\u0440\u0442", order: 3, enemyMul: 1.75, rewardMul: 1.7 },
  { id: "master", title: "\u041C\u0430\u0441\u0442\u0435\u0440", order: 4, enemyMul: 2.25, rewardMul: 2.2 }
];
function difficultyDef(id) {
  return DIFFICULTIES.find((d) => d.id === id);
}
var DAILY_FARM_LIMIT = 5;
var REPEAT_REWARD_MUL = 0.3;
var REPEAT_REWARD_MIN = 10;
var TOWER_FLOORS = 50;
var TOWER_CHECKPOINT_EVERY = 10;
var TOWER_STAT_STEP = 0.05;
function towerStatMul(floor) {
  return 1 + TOWER_STAT_STEP * (Math.max(1, Math.min(floor, TOWER_FLOORS)) - 1);
}
function towerFloorReward(floor) {
  return 20 + 2 * floor;
}
function towerCheckpointBonus(floor) {
  return floor > 0 && floor % TOWER_CHECKPOINT_EVERY === 0 ? 100 * (floor / TOWER_CHECKPOINT_EVERY) : 0;
}
var DAILY_QUESTS = [
  { id: "chest", title: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0443", goal: 1, sparks: 30, xp: 20 },
  { id: "battle", title: "\u041F\u0440\u043E\u0432\u0435\u0441\u0442\u0438 \u0431\u043E\u0439", goal: 1, sparks: 30, xp: 20 },
  { id: "win", title: "\u041F\u043E\u0431\u0435\u0434\u0438\u0442\u044C \u0432 \u0431\u043E\u044E", goal: 1, sparks: 50, xp: 40 },
  { id: "manifest", title: "\u041F\u0440\u043E\u044F\u0432\u0438\u0442\u044C \u0442\u0443\u043C\u0430\u043D", goal: 1, sparks: 30, xp: 20 },
  { id: "dismantle", title: "\u0420\u0430\u0437\u043E\u0431\u0440\u0430\u0442\u044C \u043A\u043E\u043F\u0438\u044E \u043D\u0430 \u043F\u0438\u0433\u043C\u0435\u043D\u0442", goal: 1, sparks: 20, xp: 10 }
];
function accountXpForLevel(level) {
  return Math.round(50 * Math.pow(Math.max(1, level), 1.4));
}
var ACHIEVEMENTS = [
  { id: "first-win", title: "\u041F\u0435\u0440\u0432\u0430\u044F \u043F\u043E\u0431\u0435\u0434\u0430", metric: "wins", goal: 1, sparks: 50 },
  { id: "wins-10", title: "10 \u043F\u043E\u0431\u0435\u0434", metric: "wins", goal: 10, sparks: 100 },
  { id: "wins-50", title: "50 \u043F\u043E\u0431\u0435\u0434", metric: "wins", goal: 50, sparks: 300 },
  { id: "merge-10", title: "10 \u0441\u043B\u0438\u044F\u043D\u0438\u0439", metric: "merges", goal: 10, sparks: 100 },
  { id: "rank-3", title: "\u041F\u0435\u0440\u0432\u0430\u044F \u26053", metric: "maxRank", goal: 3, sparks: 150 },
  { id: "rank-5", title: "\u041F\u044F\u0442\u044C \u0437\u0432\u0451\u0437\u0434", metric: "maxRank", goal: 5, sparks: 400 },
  { id: "level-10", title: "5 \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A 10 \u0443\u0440\u043E\u0432\u043D\u044F", metric: "maxLevel", goal: 5, sparks: 200 },
  { id: "stages-6", title: "\u0413\u043B\u0430\u0432\u0430 1 \u043F\u0440\u043E\u0439\u0434\u0435\u043D\u0430", metric: "stagesDone", goal: 6, sparks: 300 },
  { id: "series-2", title: "2 \u0441\u0435\u0440\u0438\u0438 \u0432 \u0430\u043B\u044C\u0431\u043E\u043C\u0435", metric: "seriesOwned", goal: 2, sparks: 150 },
  { id: "series-4", title: "\u0412\u0441\u0435 \u0441\u0435\u0440\u0438\u0438 \u0432 \u0430\u043B\u044C\u0431\u043E\u043C\u0435", metric: "seriesOwned", goal: 4, sparks: 500 }
];
var SHOP_CARD_PRICES = {
  common: 180,
  rare: 450,
  epic: 900,
  legendary: 1800
};
var SHOP_DAILY_CARDS = 3;
var SHOP_DAILY_LIMIT = 1;
var BUNDLE_DISCOUNT = 0.85;
var ECHO_PER_SEAL = 1;
var ARCHIVE_CARD_PRICE = 5;
var PASS_DURATION_DAYS = 28;
var PASS_DAILY_SPARKS = 40;
var PASS_DAILY_ECHO = 1;
var STREAK_BONUS = { 3: 20, 7: 50, 14: 100, 28: 200 };
var STREAK_GRACE_DAYS = 7;
var STREAK_BEST_REWARD = 200;
var BIRTHDAY_SPARKS = 50;
var STARS_PRICES = {
  pass: 79,
  "portrait-epic": 29,
  "portrait-legendary": 49,
  "portrait-mythic": 79,
  "hall-light": 15,
  "hall-frame": 25
};
var STARS_CARD_PRICES = {
  rare: 15,
  epic: 25,
  legendary: 40,
  mythic: 60
};
var DAILY_STARS_DISCOUNT = 0.4;
function statsWithProgress(stats, level, rank) {
  const m = levelStatMul(level) * rankStatMul(rank);
  return {
    hp: Math.round(stats.hp * m),
    atk: Math.round(stats.atk * m),
    def: Math.round(stats.def * m),
    spd: stats.spd,
    crit: stats.crit,
    res: stats.res
  };
}

// server/economy.ts
var LEDGER_SOURCE_TITLES = {
  start: "\u0441\u0442\u0430\u0440\u0442\u043E\u0432\u044B\u0439 \u043A\u0430\u043F\u0438\u0442\u0430\u043B",
  chest: "\u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0430",
  manifest: "\u043F\u0440\u043E\u044F\u0432\u043A\u0430 \u0442\u0443\u043C\u0430\u043D\u0430",
  night: "\u043D\u043E\u0447\u043D\u043E\u0439 \u0437\u0430\u043B",
  hall_seal: "\u043F\u0435\u0447\u0430\u0442\u044C \u0432 \u0447\u0443\u0436\u043E\u043C \u0437\u0430\u043B\u0435",
  seal: "\u0434\u043D\u0435\u0432\u043D\u0430\u044F \u043F\u0435\u0447\u0430\u0442\u044C",
  stage: "\u043F\u0435\u0440\u0432\u043E\u0435 \u043F\u0440\u043E\u0445\u043E\u0436\u0434\u0435\u043D\u0438\u0435 \u044D\u0442\u0430\u043F\u0430",
  farm: "\u043F\u043E\u0432\u0442\u043E\u0440 \u044D\u0442\u0430\u043F\u0430",
  tower: "\u0431\u0430\u0448\u043D\u044F",
  trial: "\u0438\u0441\u043F\u044B\u0442\u0430\u043D\u0438\u0435 \u0433\u0435\u0440\u043E\u0438\u043D\u0438",
  quest: "\u0434\u043D\u0435\u0432\u043D\u043E\u0435 \u0437\u0430\u0434\u0430\u043D\u0438\u0435",
  achievement: "\u0434\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u0435",
  memory: "\u043F\u0430\u043C\u044F\u0442\u044C \u043D\u043E\u0447\u0438",
  shop: "\u043C\u0430\u0433\u0430\u0437\u0438\u043D",
  pass: "\u043B\u0443\u043D\u043D\u044B\u0439 \u043F\u0440\u043E\u043F\u0443\u0441\u043A",
  stars: "\u043F\u043E\u043A\u0443\u043F\u043A\u0430 \u0437\u0430 Stars",
  refund: "\u0432\u043E\u0437\u0432\u0440\u0430\u0442",
  streak: "\u0441\u0435\u0440\u0438\u044F \u043F\u0435\u0447\u0430\u0442\u0435\u0439",
  birthday: "\u0434\u0435\u043D\u044C \u0440\u043E\u0436\u0434\u0435\u043D\u0438\u044F \u0433\u0435\u0440\u043E\u0438\u043D\u0438",
  bond: "\u0431\u043E\u043D\u0434-\u0447\u0430\u0442 \u0433\u0435\u0440\u043E\u0438\u043D\u0438",
  event: "\u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u043D\u0435\u0434\u0435\u043B\u0438",
  other: "\u043E\u043F\u0435\u0440\u0430\u0446\u0438\u044F"
};
async function creditSparks(store, playerId, delta, source, ref = "") {
  const d = Math.round(delta);
  await store.run("UPDATE players SET sparks = MAX(0, sparks + ?1) WHERE id = ?2", d, playerId);
  const row = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  const balance = row?.sparks ?? 0;
  await store.run("INSERT INTO spark_ledger (player_id, delta, source, ref, balance_after, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)", playerId, d, source, ref, balance, Date.now());
  return balance;
}
async function ledgerView(store, playerId, limit = 50) {
  const capped = Math.max(1, Math.min(200, Math.round(limit)));
  const rows = await store.all("SELECT id, delta, source, ref, balance_after, at FROM spark_ledger WHERE player_id = ?1 ORDER BY id DESC LIMIT ?2", playerId, capped);
  return {
    entries: rows.map((r) => ({
      id: r.id,
      delta: r.delta,
      source: r.source,
      sourceTitle: LEDGER_SOURCE_TITLES[r.source] ?? r.source,
      ref: r.ref ?? "",
      balanceAfter: r.balance_after,
      at: r.at
    }))
  };
}
async function getEcho(store, playerId) {
  const row = await store.get("SELECT echo FROM player_echo WHERE player_id = ?1", playerId);
  return row?.echo ?? 0;
}
async function addEcho(store, playerId, delta) {
  const d = Math.round(delta);
  await store.run(`INSERT INTO player_echo (player_id, echo) VALUES (?1, MAX(0, ?2))
     ON CONFLICT(player_id) DO UPDATE SET echo = MAX(0, echo + ?2)`, playerId, d);
  return getEcho(store, playerId);
}

// server/quests.ts
async function ensureAccountXp(store, playerId) {
  const row = await store.get("SELECT level, xp FROM account_xp WHERE player_id = ?1", playerId);
  if (row)
    return row;
  await store.run("INSERT OR IGNORE INTO account_xp (player_id, level, xp) VALUES (?1, 1, 0)", playerId);
  return { level: 1, xp: 0 };
}
async function addAccountXp(store, playerId, gain) {
  const cur = await ensureAccountXp(store, playerId);
  let level = cur.level;
  let xp = cur.xp + gain;
  while (xp >= accountXpForLevel(level)) {
    xp -= accountXpForLevel(level);
    level += 1;
  }
  await store.run("UPDATE account_xp SET level = ?1, xp = ?2 WHERE player_id = ?3", level, xp, playerId);
}
async function questEvent(store, playerId, kind, count = 1) {
  if (!DAILY_QUESTS.some((q) => q.id === kind))
    return;
  const day = dayKey();
  const row = await store.get("SELECT progress FROM quest_days WHERE player_id = ?1 AND day = ?2", playerId, day);
  const progress = row ? JSON.parse(row.progress) : {};
  progress[kind] = (progress[kind] ?? 0) + count;
  const json = JSON.stringify(progress);
  if (row) {
    await store.run("UPDATE quest_days SET progress = ?1 WHERE player_id = ?2 AND day = ?3", json, playerId, day);
  } else {
    await store.run("INSERT INTO quest_days (player_id, day, progress) VALUES (?1, ?2, ?3)", playerId, day, json);
  }
}
async function questsView(store, playerId) {
  const day = dayKey();
  const row = await store.get("SELECT progress FROM quest_days WHERE player_id = ?1 AND day = ?2", playerId, day);
  const progress = row ? JSON.parse(row.progress) : {};
  const claims = await store.all("SELECT quest_id FROM quest_claims WHERE player_id = ?1 AND day = ?2", playerId, day);
  const claimed = new Set(claims.map((c) => c.quest_id));
  const account = await ensureAccountXp(store, playerId);
  return {
    day,
    quests: DAILY_QUESTS.map((q) => ({
      id: q.id,
      title: q.title,
      goal: q.goal,
      progress: Math.min(progress[q.id] ?? 0, q.goal),
      claimed: claimed.has(q.id),
      sparks: q.sparks,
      xp: q.xp
    })),
    account: { level: account.level, xp: account.xp, xpNext: accountXpForLevel(account.level) }
  };
}
async function claimQuest(store, playerId, questId) {
  const def = DAILY_QUESTS.find((q) => q.id === questId);
  if (!def)
    throw new ApiError(404, "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  const day = dayKey();
  const view = await questsView(store, playerId);
  const state = view.quests.find((q) => q.id === questId);
  if (state.progress < def.goal)
    throw new ApiError(400, "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u0435\u0449\u0451 \u043D\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u043E");
  if (state.claimed)
    throw new ApiError(409, "\u041D\u0430\u0433\u0440\u0430\u0434\u0430 \u0443\u0436\u0435 \u0437\u0430\u0431\u0440\u0430\u043D\u0430");
  const changed = await store.runChanges("INSERT OR IGNORE INTO quest_claims (player_id, day, quest_id) VALUES (?1, ?2, ?3)", playerId, day, questId);
  if (!changed)
    throw new ApiError(409, "\u041D\u0430\u0433\u0440\u0430\u0434\u0430 \u0443\u0436\u0435 \u0437\u0430\u0431\u0440\u0430\u043D\u0430");
  await creditSparks(store, playerId, def.sparks, "quest", questId);
  await addAccountXp(store, playerId, def.xp);
  const fresh = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  return {
    questId,
    sparks: def.sparks,
    xp: def.xp,
    totalSparks: fresh?.sparks ?? 0,
    account: (await questsView(store, playerId)).account
  };
}

// content/shop.ts
function dayRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
var ROTATION_RARITIES = ["rare", "epic", "legendary"];
function dailyShopCards(dayNum) {
  const pool = CARDS.filter((c) => ROTATION_RARITIES.includes(c.rarity));
  const rng = dayRng(dayNum * 7919 + 101);
  const bag = [...pool];
  const out = [];
  while (out.length < SHOP_DAILY_CARDS && bag.length > 0) {
    const idx = Math.floor(rng() * bag.length);
    const card = bag.splice(idx, 1)[0];
    out.push({ cardId: card.id, price: SHOP_CARD_PRICES[card.rarity] ?? 0 });
  }
  return out;
}
function makeBundle(id, title, subtitle, line, cards) {
  const sumPrice = cards.reduce((s, cid) => s + (SHOP_CARD_PRICES[CARD_BY_ID.get(cid)?.rarity ?? "rare"] ?? 450), 0);
  const price = Math.round(sumPrice * BUNDLE_DISCOUNT / 10) * 10;
  return { id, title, subtitle, line, cards, price, sumPrice };
}
var BUNDLES = [
  makeBundle("bundle-storm", "\u041D\u0430\u0431\u043E\u0440 \xAB\u0413\u0440\u043E\u0437\u0430 \u0438 \u043B\u0443\u043D\u0430\xBB", "\u0418\u043D\u0430\u0434\u0437\u0443\u043C\u0430", "\u0422\u0440\u0438 \u0432\u0437\u0433\u043B\u044F\u0434\u0430 \u043E\u0434\u043D\u043E\u0439 \u043D\u043E\u0447\u0438: \u0433\u0440\u043E\u0437\u0430, \u043B\u0438\u0441\u0430 \u0438 \u0441\u043D\u0435\u0433.", ["raiden-1", "yae-1", "ganyu-1"]),
  makeBundle("bundle-wastes", "\u041D\u0430\u0431\u043E\u0440 \xAB\u041F\u0443\u0441\u0442\u043E\u0448\u0438 \u0417\u0435\u0442\xBB", "\u041F\u0443\u0441\u0442\u043E\u0448\u0438", "\u041F\u044B\u043B\u044C, \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u044C \u0438 \u0430\u043A\u0443\u043B\u0430 \u043D\u0430 \u043F\u043E\u043B\u043D\u043E\u0439 \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u0438.", ["dehya-1", "caesar-1", "ellen-1"]),
  makeBundle("bundle-moonlight", "\u041D\u0430\u0431\u043E\u0440 \xAB\u041B\u0443\u043D\u043D\u044B\u0439 \u0441\u0432\u0435\u0442\xBB", "\u041B\u0443\u043D\u0430", "\u0421\u0432\u0435\u0442, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0432\u0438\u0434\u043D\u043E \u0434\u0430\u0436\u0435 \u0432 \u0432\u043E\u0434\u0435.", ["furina-1", "iris-1", "mona-1"])
];
var ARCHIVE_ITEMS = [
  { id: "archive-skirk", cardId: "skirk-1", price: ARCHIVE_CARD_PRICE, line: "\u0411\u0435\u0437\u0434\u043D\u0430 \u043D\u0435 \u043E\u0442\u0440\u0430\u0436\u0430\u0435\u0442 \u043B\u0438\u0446\u043E. \u0421\u043A\u0438\u0440\u043A \u0441\u043C\u043E\u0442\u0440\u0438\u0442 \u0442\u0443\u0434\u0430, \u0433\u0434\u0435 \u043E\u0442\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u043D\u0435\u0442." },
  { id: "archive-yoruichi", cardId: "yoruichi-1", price: ARCHIVE_CARD_PRICE, line: "\u0412\u0441\u043F\u044B\u0448\u043A\u0430 \u043A\u043E\u043D\u0447\u0430\u0435\u0442\u0441\u044F \u0440\u0430\u043D\u044C\u0448\u0435, \u0447\u0435\u043C \u0435\u0451 \u0437\u0430\u043C\u0435\u0447\u0430\u044E\u0442." },
  { id: "archive-makima", cardId: "makima-1", price: ARCHIVE_CARD_PRICE, line: "\u041E\u043D\u0430 \u0441\u043C\u043E\u0442\u0440\u0438\u0442, \u0438 \u0440\u0430\u0437\u0433\u043E\u0432\u043E\u0440 \u0443\u0436\u0435 \u0437\u0430\u043A\u043E\u043D\u0447\u0435\u043D." }
];
var STARS_PRODUCTS = [
  {
    id: "pass",
    title: "\u041B\u0443\u043D\u043D\u044B\u0439 \u043F\u0440\u043E\u043F\u0443\u0441\u043A",
    description: "28 \u0434\u043D\u0435\u0439: \u0435\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u043E +40 \u0438\u0441\u043A\u0440 \u0438 +1 \u044D\u0445\u043E \u0437\u0430 \u0437\u0430\u0445\u043E\u0434 \u0432 \u0438\u0433\u0440\u0443.",
    price: STARS_PRICES.pass,
    kind: "pass",
    note: "28 \u0434\u043D\u0435\u0439 \xB7 \u043A\u0430\u0436\u0434\u044B\u0439 \u0434\u0435\u043D\u044C +40 \u0438\u0441\u043A\u0440 \u0438 +1 \u044D\u0445\u043E"
  },
  {
    id: "portrait-epic",
    title: "\u041F\u043E\u0440\u0442\u0440\u0435\u0442: \u044D\u043F\u0438\u0447\u0435\u0441\u043A\u0430\u044F",
    description: "\u041A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u0430\u044F \u044D\u043F\u0438\u0447\u0435\u0441\u043A\u0430\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0430 \u0432\u044B\u0431\u043E\u0440. \u0411\u0435\u0437 \u0440\u0443\u043B\u0435\u0442\u043A\u0438.",
    price: STARS_PRICES["portrait-epic"],
    kind: "portrait",
    rarity: "epic",
    note: "\u041A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u0431\u0435\u0437 \u0440\u0443\u043B\u0435\u0442\u043A\u0438"
  },
  {
    id: "portrait-legendary",
    title: "\u041F\u043E\u0440\u0442\u0440\u0435\u0442: \u043B\u0435\u0433\u0435\u043D\u0434\u0430\u0440\u043D\u0430\u044F",
    description: "\u041A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u0430\u044F \u043B\u0435\u0433\u0435\u043D\u0434\u0430\u0440\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0430 \u0432\u044B\u0431\u043E\u0440. \u0411\u0435\u0437 \u0440\u0443\u043B\u0435\u0442\u043A\u0438.",
    price: STARS_PRICES["portrait-legendary"],
    kind: "portrait",
    rarity: "legendary",
    note: "\u041A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u0431\u0435\u0437 \u0440\u0443\u043B\u0435\u0442\u043A\u0438"
  },
  {
    id: "portrait-mythic",
    title: "\u041F\u043E\u0440\u0442\u0440\u0435\u0442: \u043C\u0438\u0444\u0438\u0447\u0435\u0441\u043A\u0430\u044F",
    description: "\u041A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u0430\u044F \u043C\u0438\u0444\u0438\u0447\u0435\u0441\u043A\u0430\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0430 \u0432\u044B\u0431\u043E\u0440. \u041E\u0434\u043D\u0430 \u043D\u0430 \u0432\u0441\u044E \u043B\u0443\u043D\u0443.",
    price: STARS_PRICES["portrait-mythic"],
    kind: "portrait",
    rarity: "mythic",
    note: "\u041E\u0434\u043D\u0430 \u043D\u0430 \u0432\u0441\u044E \u043B\u0443\u043D\u0443 \xB7 \u043F\u043E\u043A\u0443\u043F\u0430\u0435\u0442\u0441\u044F \u0443\u0432\u0435\u0440\u0435\u043D\u043D\u043E\u0441\u0442\u044C, \u0430 \u043D\u0435 \u0448\u0430\u043D\u0441"
  },
  {
    id: "hall-light",
    title: "\u0421\u0432\u0435\u0442 \u0437\u0430\u043B\u0430",
    description: "\u0422\u0451\u043F\u043B\u044B\u0439 \u0441\u0432\u0435\u0442 \u0432 \u0442\u0432\u043E\u0451\u043C \u043D\u043E\u0447\u043D\u043E\u043C \u0437\u0430\u043B\u0435. \u0412\u0438\u0434\u0435\u043D \u043A\u0430\u0436\u0434\u043E\u043C\u0443, \u043A\u0442\u043E \u043E\u0442\u043A\u0440\u043E\u0435\u0442 \u043D\u043E\u0447\u044C.",
    price: STARS_PRICES["hall-light"],
    kind: "cosmetic",
    note: "\u0412\u0438\u0434\u0435\u043D \u043A\u0430\u0436\u0434\u043E\u043C\u0443, \u043A\u0442\u043E \u043E\u0442\u043A\u0440\u043E\u0435\u0442 \u0442\u0432\u043E\u044E \u043D\u043E\u0447\u044C"
  },
  {
    id: "hall-frame",
    title: "\u0420\u0430\u043C\u043A\u0430 \u043D\u043E\u0447\u0438",
    description: "\u041E\u0431\u0440\u0430\u043C\u043B\u0435\u043D\u0438\u0435 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043D\u043E\u0433\u043E \u0437\u0430\u043B\u0430 \u0438 \u043F\u0435\u0440\u0435\u0441\u044B\u043B\u0430\u0435\u043C\u043E\u0433\u043E \u043A\u0430\u0434\u0440\u0430. \u041D\u0430\u0432\u0441\u0435\u0433\u0434\u0430.",
    price: STARS_PRICES["hall-frame"],
    kind: "cosmetic",
    note: "\u041E\u0431\u0440\u0430\u043C\u043B\u0435\u043D\u0438\u0435 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043D\u043E\u0433\u043E \u0437\u0430\u043B\u0430 \u0438 \u043A\u0430\u0434\u0440\u0430"
  }
];
function getStarsProduct(id) {
  return STARS_PRODUCTS.find((p) => p.id === id);
}
function starsTitleFor(product, card) {
  if (product.kind === "portrait" && card)
    return `\u041F\u043E\u0440\u0442\u0440\u0435\u0442: ${card.name}`;
  return product.title;
}
function starsDescriptionFor(product, card) {
  if (product.kind === "portrait" && card) {
    const rarity = RARITIES[card.rarity]?.title ?? card.rarity;
    return `\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \xAB${card.name}\xBB (${rarity}). \u0413\u0430\u0440\u0430\u043D\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u043E, \u0431\u0435\u0437 \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u043E\u0441\u0442\u0438.`;
  }
  return product.description;
}
function starsComparePrice(cards) {
  return cards.reduce((sum, cid) => sum + (STARS_CARD_PRICES[CARD_BY_ID.get(cid)?.rarity ?? "rare"] ?? 90), 0);
}
function makeStarsPack(id, title, subtitle, line, cards, price) {
  const comparePrice = starsComparePrice(cards);
  const off = Math.max(1, Math.round((1 - price / comparePrice) * 100));
  return { id, title, subtitle, line, badge: `\u2212${off}%`, price, comparePrice, cards };
}
var STARTER_PACK = makeStarsPack("offer:starter", "\u0421\u0442\u0430\u0440\u0442\u043E\u0432\u044B\u0439 \u043D\u0430\u0431\u043E\u0440", "\u041E\u0434\u0438\u043D \u0440\u0430\u0437 \u043D\u0430 \u0430\u043A\u043A\u0430\u0443\u043D\u0442", "\u0422\u0440\u0438 \u044D\u043F\u0438\u0447\u0435\u0441\u043A\u0438\u0435 \u0433\u0435\u0440\u043E\u0438\u043D\u0438 \u0441\u0440\u0430\u0437\u0443: \u0420\u0430\u0439\u0434\u044D\u043D, \u0413\u0430\u043D\u044C \u042E\u0439 \u0438 \u041A\u043B\u043E\u0440\u0438\u043D\u0434\u0430. \u0412\u044B\u0433\u043E\u0434\u0430 \u0431\u043E\u043B\u044C\u0448\u0435 \u043F\u043E\u043B\u043E\u0432\u0438\u043D\u044B.", ["raiden-1", "ganyu-1", "clorinde-1"], 29);
var STARS_PACK_OFFERS = [
  makeStarsPack("offer:storm", "\u041D\u0430\u0431\u043E\u0440 \xAB\u0413\u0440\u043E\u0437\u0430 \u0438 \u043B\u0443\u043D\u0430\xBB", "\u0418\u043D\u0430\u0434\u0437\u0443\u043C\u0430", "\u0422\u0440\u0438 \u0432\u0437\u0433\u043B\u044F\u0434\u0430 \u043E\u0434\u043D\u043E\u0439 \u043D\u043E\u0447\u0438: \u0433\u0440\u043E\u0437\u0430, \u043B\u0438\u0441\u0430 \u0438 \u0441\u043D\u0435\u0433.", ["raiden-1", "yae-1", "ganyu-1"], 39),
  makeStarsPack("offer:wastes", "\u041D\u0430\u0431\u043E\u0440 \xAB\u041F\u0443\u0441\u0442\u043E\u0448\u0438 \u0417\u0435\u0442\xBB", "\u041F\u0443\u0441\u0442\u043E\u0448\u0438", "\u041F\u044B\u043B\u044C, \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u044C \u0438 \u0430\u043A\u0443\u043B\u0430 \u043D\u0430 \u043F\u043E\u043B\u043D\u043E\u0439 \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u0438.", ["dehya-1", "caesar-1", "ellen-1"], 19),
  makeStarsPack("offer:moonlight", "\u041D\u0430\u0431\u043E\u0440 \xAB\u041B\u0443\u043D\u043D\u044B\u0439 \u0441\u0432\u0435\u0442\xBB", "\u041B\u0443\u043D\u0430", "\u0421\u0432\u0435\u0442, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0432\u0438\u0434\u043D\u043E \u0434\u0430\u0436\u0435 \u0432 \u0432\u043E\u0434\u0435.", ["furina-1", "iris-1", "mona-1"], 29)
];
function findStarsPack(id) {
  if (STARTER_PACK.id === id)
    return STARTER_PACK;
  return STARS_PACK_OFFERS.find((p) => p.id === id);
}
function dailyStarsOffer(dayNum) {
  const pool = CARDS.filter((c) => c.rarity !== "common" && STARS_CARD_PRICES[c.rarity] != null);
  const rng = dayRng(dayNum * 6091 + 733);
  const card = pool[Math.floor(rng() * pool.length)];
  const base = STARS_CARD_PRICES[card.rarity] ?? 90;
  const price = Math.max(5, Math.round(base * (1 - DAILY_STARS_DISCOUNT) / 5) * 5);
  return {
    dayNum,
    cardId: card.id,
    basePrice: base,
    price,
    discount: Math.max(1, Math.round((1 - price / base) * 100))
  };
}

// server/streak.ts
function dayNum(day) {
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000);
}
async function rowOf(store, playerId) {
  return store.get("SELECT * FROM player_streaks WHERE player_id = ?1", playerId);
}
function graceAvailable(lastDay, graceAt, today) {
  if (!lastDay)
    return true;
  const todayN = dayNum(today);
  if (todayN - dayNum(lastDay) <= 1)
    return true;
  return todayN - graceAt > STREAK_GRACE_DAYS;
}
function graceDaysLeft(lastDay, graceAt, today) {
  if (!lastDay)
    return 0;
  const todayN = dayNum(today);
  if (todayN - dayNum(lastDay) <= 1)
    return 0;
  return Math.max(0, STREAK_GRACE_DAYS + 1 - (todayN - graceAt));
}
function milestoneBonus(current) {
  if (current <= 0)
    return 0;
  if (STREAK_BONUS[current])
    return STREAK_BONUS[current];
  if (current > 28 && current % 28 === 0)
    return STREAK_BEST_REWARD;
  return 0;
}
async function streakView(store, playerId, today = dayKey()) {
  const row = await rowOf(store, playerId);
  const current = row?.current ?? 0;
  const lastDay = row?.last_day ?? null;
  const graceAt = row?.grace_at ?? 0;
  const gap = lastDay ? dayNum(today) - dayNum(lastDay) : 0;
  const alive = current > 0 && gap <= 1 ? true : current > 0 && gap === 2 && graceAvailable(lastDay, graceAt, today);
  return {
    current: alive ? current : 0,
    best: row?.best ?? 0,
    lastDay,
    graceAvailable: graceAvailable(lastDay, graceAt, today),
    graceDaysLeft: graceDaysLeft(lastDay, graceAt, today),
    broken: current > 0 && !alive
  };
}
async function touchStreak(store, playerId, today = dayKey()) {
  const row = await rowOf(store, playerId);
  const todayN = dayNum(today);
  let current = 1;
  let graceAt = row?.grace_at ?? 0;
  let graceUsed = false;
  const lastDay = row?.last_day ?? null;
  if (row && lastDay && lastDay !== today) {
    const diff = todayN - dayNum(lastDay);
    if (diff === 1) {
      current = row.current + 1;
    } else if (diff === 2 && todayN - graceAt > STREAK_GRACE_DAYS) {
      current = row.current + 1;
      graceAt = todayN;
      graceUsed = true;
    }
  } else if (row && lastDay === today) {
    return { current: row.current, best: row.best, bonus: 0, graceUsed: false, milestone: 0 };
  }
  const best = Math.max(row?.best ?? 0, current);
  await store.run(`INSERT INTO player_streaks (player_id, current, best, last_day, grace_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(player_id) DO UPDATE SET current = ?2, best = ?3, last_day = ?4, grace_at = ?5`, playerId, current, best, today, graceAt);
  const bonus = milestoneBonus(current);
  if (bonus > 0)
    await creditSparks(store, playerId, bonus, "streak", `${current} \u0434\u043D\u0435\u0439`);
  const milestone = STREAK_BONUS[current] ? current : current > 28 && current % 28 === 0 ? current : 0;
  return { current, best, bonus, graceUsed, milestone };
}

// content/voices.ts
var HEROINE_VOICES = {
  raiden: {
    birthday: "06-26",
    win: "\u0413\u0440\u043E\u0437\u0430 \u0441\u0442\u0438\u0445\u043B\u0430. \u041F\u043E\u043A\u0430 \u2014 \u0441\u0442\u0438\u0445\u043B\u0430.",
    lose: "\u042F \u0437\u0430\u043F\u043E\u043C\u043D\u044E \u044D\u0442\u043E\u0442 \u0443\u0434\u0430\u0440. \u0418 \u0432\u0435\u0440\u043D\u0443 \u0435\u0433\u043E \u0441 \u043F\u0440\u043E\u0446\u0435\u043D\u0442\u0430\u043C\u0438.",
    gift: "\u0422\u044B \u043F\u0440\u0438\u0448\u0451\u043B \u0432 \u0431\u0443\u0440\u044E. \u0421\u0430\u0434\u0438\u0441\u044C, \u0447\u0430\u0439 \u0435\u0449\u0451 \u0433\u043E\u0440\u044F\u0447\u0438\u0439.",
    night: "\u0421\u0447\u0438\u0442\u0430\u0439 \u0432\u0441\u043F\u044B\u0448\u043A\u0438. \u041D\u0430 \u0447\u0435\u0442\u0432\u0451\u0440\u0442\u043E\u0439 \u0437\u0430\u0433\u0430\u0434\u044B\u0432\u0430\u0439."
  },
  yume: {
    birthday: "07-07",
    win: "\u0422\u0435\u043D\u044C \u0441\u043D\u043E\u0432\u0430 \u043B\u0435\u0433\u043B\u0430 \u043D\u0430 \u043B\u043E\u043F\u0430\u0442\u043A\u0438.",
    lose: "\u041D\u0438\u0447\u0435\u0433\u043E. \u0417\u0430\u0432\u0442\u0440\u0430 \u0442\u0435\u043D\u044C \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u0441\u0432\u043E\u0451.",
    gift: "\u041F\u0435\u0440\u0447\u0430\u0442\u043A\u0430 \u043D\u043E\u0432\u0430\u044F, \u0430 \u0440\u0443\u043A\u0430 \u0432\u0441\u0451 \u0442\u0430 \u0436\u0435. \u0421\u043F\u0430\u0441\u0438\u0431\u043E.",
    night: "\u041D\u0435 \u0431\u0443\u0434\u0438 \u043C\u0435\u043D\u044F \u0434\u043E \u0442\u0440\u0435\u0442\u044C\u0435\u0433\u043E \u0433\u043E\u043D\u0433\u0430."
  },
  fischl: {
    birthday: "05-27",
    win: "\u0422\u0430\u043A \u043F\u0430\u0434\u0430\u0435\u0442 \u0432\u0441\u044F\u043A\u0438\u0439, \u043A\u0442\u043E \u043D\u0435 \u0432\u0435\u0440\u0438\u043B \u0432 \u043F\u0440\u0438\u043D\u0446\u0435\u0441\u0441\u0443!",
    lose: "\u042D\u0442\u043E \u043B\u0438\u0448\u044C \u0442\u0451\u043C\u043D\u0430\u044F \u0433\u043B\u0430\u0432\u0430. \u0412\u043E\u0440\u043E\u043D \u0443\u0436\u0435 \u043F\u0438\u0448\u0435\u0442 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0443\u044E.",
    gift: "\u041F\u0440\u0438\u043C\u0438 \u0437\u043D\u0430\u043A \u0431\u043B\u0430\u0433\u043E\u0441\u043A\u043B\u043E\u043D\u043D\u043E\u0441\u0442\u0438 \u0435\u0451 \u0432\u044B\u0441\u043E\u0447\u0435\u0441\u0442\u0432\u0430!",
    night: "\u0421\u0432\u0435\u0447\u0430 \u0434\u043E\u0433\u043E\u0440\u0438\u0442 \u2014 \u0438 \u043D\u0430\u0447\u043D\u0451\u0442\u0441\u044F \u043D\u0430\u0441\u0442\u043E\u044F\u0449\u0430\u044F \u0441\u043A\u0430\u0437\u043A\u0430."
  },
  sucrose: {
    birthday: "11-26",
    win: "\u041E\u0439! \u0420\u0430\u0441\u0447\u0451\u0442 \u043E\u043A\u0430\u0437\u0430\u043B\u0441\u044F \u0432\u0435\u0440\u043D\u044B\u043C. \u042F... \u044F \u0440\u0430\u0434\u0430.",
    lose: "\u041F\u043E\u0433\u0440\u0435\u0448\u043D\u043E\u0441\u0442\u044C \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0432\u0435\u043B\u0438\u043A\u0430. \u041D\u0430\u0434\u043E \u0437\u0430\u043F\u0438\u0441\u0430\u0442\u044C.",
    gift: "\u0421\u043F\u0430\u0441\u0438\u0431\u043E. \u042F \u0441\u043E\u0445\u0440\u0430\u043D\u044E \u044D\u0442\u043E \u0432 \u0433\u0435\u0440\u0431\u0430\u0440\u0438\u0438, \u043C\u0435\u0436\u0434\u0443 \u043B\u0438\u0441\u0442\u0430\u043C\u0438.",
    night: "\u0422\u0438\u0448\u0435. \u0420\u0430\u0441\u0442\u0435\u043D\u0438\u044F \u043B\u044E\u0431\u044F\u0442, \u043A\u043E\u0433\u0434\u0430 \u0437\u0430\u0441\u044B\u043F\u0430\u044E\u0442 \u043F\u0440\u0438 \u043D\u0438\u0445."
  },
  arle: {
    birthday: "08-17",
    win: "\u0421\u043A\u0443\u0447\u043D\u043E. \u041A\u0442\u043E \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439?",
    lose: "\u0425\u043E\u0440\u043E\u0448\u043E. \u0411\u043E\u043B\u044C \u2014 \u0442\u043E\u0436\u0435 \u0440\u0430\u0437\u0433\u043E\u0432\u043E\u0440.",
    gift: "\u0422\u044B \u0437\u043D\u0430\u0435\u0448\u044C, \u0447\u0442\u043E \u0434\u0430\u0440\u0438\u0442\u044C \u0421\u043B\u0443\u0433\u0435. \u0417\u0430\u043F\u043E\u043C\u043D\u044E.",
    night: "\u0421\u0430\u0434\u0438\u0441\u044C \u0440\u044F\u0434\u043E\u043C. \u0416\u0434\u0430\u0442\u044C \u0432\u0434\u0432\u043E\u0451\u043C \u0432\u0435\u0441\u0435\u043B\u0435\u0435."
  },
  iris: {
    birthday: "12-21",
    win: "\u041C\u0435\u0441\u0441\u0430 \u043E\u043A\u043E\u043D\u0447\u0435\u043D\u0430. \u0412\u0441\u0435 \u0436\u0438\u0432\u044B \u2014 \u0443\u0436\u0435 \u0447\u0443\u0434\u043E.",
    lose: "\u041F\u0440\u043E\u0441\u0442\u0438, \u0447\u0442\u043E \u043D\u0435 \u0434\u043E\u043D\u0435\u0441\u043B\u0430 \u0441\u0432\u0435\u0442 \u0434\u043E \u043A\u043E\u043D\u0446\u0430.",
    gift: "\u0421\u043D\u0435\u0433 \u0438\u0434\u0451\u0442 \u0438 \u0432\u043D\u0443\u0442\u0440\u0438 \u0441\u043E\u0431\u043E\u0440\u0430. \u0417\u043D\u0430\u0447\u0438\u0442, \u0442\u044B \u0434\u043E\u043C\u0430.",
    night: "\u041F\u043E\u0441\u0438\u0434\u0438 \u0441\u043E \u043C\u043D\u043E\u0439 \u0434\u043E \u0443\u0442\u0440\u0430. \u042F \u043D\u0435 \u043B\u044E\u0431\u043B\u044E \u043F\u0443\u0441\u0442\u044B\u0435 \u0441\u043A\u0430\u043C\u044C\u0438."
  },
  clorinde: {
    birthday: "09-23",
    win: "\u0412\u044B\u043F\u0430\u0434 \u0431\u044B\u043B \u043F\u0440\u0435\u0434\u0441\u043A\u0430\u0437\u0443\u0435\u043C. \u0418 \u0432\u0441\u0451 \u0436\u0435 \u0431\u044B\u0441\u0442\u0440.",
    lose: "\u0428\u043F\u0430\u0433\u0430 \u0446\u0435\u043B\u0430. \u0417\u043D\u0430\u0447\u0438\u0442, \u0431\u0443\u0434\u0435\u0442 \u0438 \u0432\u0442\u043E\u0440\u0430\u044F \u043F\u043E\u043F\u044B\u0442\u043A\u0430.",
    gift: "\u0414\u0435\u0440\u0436\u0438. \u042D\u0442\u043E \u043D\u0435 \u043F\u043E\u0434\u0430\u0440\u043E\u043A, \u0430... \u043F\u043E\u0432\u043E\u0434 \u0432\u0441\u0442\u0440\u0435\u0442\u0438\u0442\u044C\u0441\u044F.",
    night: "\u041D\u043E\u0447\u044C \u2014 \u043B\u0443\u0447\u0448\u0435\u0435 \u0432\u0440\u0435\u043C\u044F \u0434\u043B\u044F \u0447\u0435\u0441\u0442\u043D\u043E\u0433\u043E \u043F\u043E\u0435\u0434\u0438\u043D\u043A\u0430."
  },
  dehya: {
    birthday: "01-12",
    win: "\u0425\u0430! \u041A\u043E\u0441\u0442\u0451\u0440 \u0435\u0449\u0451 \u043D\u0435 \u043F\u043E\u0433\u0430\u0441, \u0430 \u043E\u043D\u0438 \u0443\u0436\u0435 \u043D\u0435\u0442.",
    lose: "\u041D\u0435 \u0431\u0435\u0434\u0430. \u0423\u0442\u0440\u043E \u0432\u0441\u0451 \u0440\u0430\u0432\u043D\u043E \u0431\u0443\u0434\u0435\u0442.",
    gift: "\u041E\u0433\u043E! \u042D\u0442\u043E \u044F \u0432\u043E\u0437\u044C\u043C\u0443. \u0418 \u0442\u0435\u0431\u044F \u0441 \u0441\u043E\u0431\u043E\u0439.",
    night: "\u0418\u0434\u0438 \u043A \u043E\u0433\u043D\u044E, \u0442\u0430\u043C \u0442\u0435\u043F\u043B\u0435\u0435."
  },
  furina: {
    birthday: "10-13",
    win: "\u0411\u0440\u0430\u0432\u043E! \u0410\u043F\u043B\u043E\u0434\u0438\u0441\u043C\u0435\u043D\u0442\u044B \u0437\u0430\u043B\u0430 \u2014 \u043C\u043D\u0435! \u041D\u0443 \u0438 \u0442\u0435\u0431\u0435 \u043D\u0435\u043C\u043D\u043E\u0433\u043E.",
    lose: "\u0417\u0430\u043D\u0430\u0432\u0435\u0441... \u0417\u0430\u043D\u0430\u0432\u0435\u0441! \u0414\u0430\u0439\u0442\u0435 \u0430\u043A\u0442\u0451\u0440\u0443 \u043F\u0430\u0443\u0437\u0443.",
    gift: "\u0414\u043B\u044F \u043C\u0435\u043D\u044F? \u0414\u043B\u044F \u043C\u0435\u043D\u044F! \u0422\u044B \u0437\u043D\u0430\u0435\u0448\u044C \u0442\u043E\u043B\u043A \u0432 \u0441\u0446\u0435\u043D\u0435.",
    night: "\u0412\u043E\u0434\u0430 \u0432 \u043A\u0443\u043B\u0438\u0441\u0430\u0445 \u0448\u0443\u043C\u0438\u0442. \u0417\u043D\u0430\u0447\u0438\u0442, \u0437\u0430\u0432\u0442\u0440\u0430 \u043E\u043F\u044F\u0442\u044C \u043F\u0440\u0435\u043C\u044C\u0435\u0440\u0430."
  },
  ganyu: {
    birthday: "12-02",
    win: "\u0421\u0432\u0438\u0442\u043E\u043A \u0434\u043E\u043F\u0438\u0441\u0430\u043D. \u041F\u0435\u0447\u0430\u0442\u044C \u043F\u043E\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u0430.",
    lose: "\u041E\u0448\u0438\u0431\u043A\u0430 \u0432 \u0440\u0430\u0441\u0447\u0451\u0442\u0430\u0445. \u042F \u0438\u0441\u043F\u0440\u0430\u0432\u043B\u044E \u0435\u0451 \u0434\u043E \u0440\u0430\u0441\u0441\u0432\u0435\u0442\u0430.",
    gift: "\u0421\u043F\u0430\u0441\u0438\u0431\u043E... \u041C\u043E\u0436\u043D\u043E \u044F \u0441\u044A\u0435\u043C \u044D\u0442\u043E \u043F\u0440\u044F\u043C\u043E \u0441\u0435\u0439\u0447\u0430\u0441?",
    night: "\u0427\u0435\u0440\u043D\u0438\u043B\u0430 \u0437\u0430\u043C\u0451\u0440\u0437\u043B\u0438. \u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u043C \u043F\u0440\u0438 \u043B\u0443\u043D\u0435."
  },
  mona: {
    birthday: "08-31",
    win: "\u0417\u0432\u0451\u0437\u0434\u044B \u043D\u0435 \u0441\u043E\u0432\u0440\u0430\u043B\u0438. \u042F \u0442\u043E\u0436\u0435, \u043A\u043E\u043D\u0435\u0447\u043D\u043E.",
    lose: "\u0417\u0432\u0451\u0437\u0434\u044B \u043C\u043E\u043B\u0447\u0430\u0442. \u042D\u0442\u043E... \u043D\u0435 \u043F\u0440\u043E \u043C\u0435\u043D\u044F.",
    gift: "\u041E! \u0422\u044B \u0443\u0433\u0430\u0434\u0430\u043B. \u042F \u043A\u0430\u043A \u0440\u0430\u0437... \u0432 \u043E\u0431\u0449\u0435\u043C, \u0441\u043F\u0430\u0441\u0438\u0431\u043E.",
    night: "\u041D\u0435 \u043C\u0435\u0448\u0430\u0439. \u041F\u043E\u0445\u043E\u0436\u0435, \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0445\u043E\u0440\u043E\u0448\u0438\u0439 \u0433\u043E\u0440\u043E\u0441\u043A\u043E\u043F."
  },
  skirk: {
    birthday: "02-28",
    win: "\u0411\u0435\u0437\u0434\u043D\u0430 \u043F\u0440\u0438\u043D\u044F\u043B\u0430 \u0438\u0445 \u043E\u0431\u0440\u0430\u0442\u043D\u043E.",
    lose: "\u0414\u0430\u0436\u0435 \u0442\u0435\u043D\u0438 \u043D\u0435 \u0432\u0441\u0451 \u043F\u043E \u0441\u0438\u043B\u0430\u043C.",
    gift: "\u0422\u0435\u043F\u043B\u043E? \u042F \u043D\u0435 \u0437\u043D\u0430\u043B\u0430, \u0447\u0442\u043E \u044D\u0442\u043E \u0442\u0430\u043A... \u0443\u043C\u0435\u0441\u0442\u043D\u043E.",
    night: "\u0421\u043C\u043E\u0442\u0440\u0438 \u0432 \u0432\u043E\u0434\u0443. \u041E\u043D\u0430 \u043F\u043E\u043C\u043D\u0438\u0442 \u0431\u043E\u043B\u044C\u0448\u0435, \u0447\u0435\u043C \u043B\u044E\u0434\u0438."
  },
  yae: {
    birthday: "06-27",
    win: "\u041C\u0438\u043B\u044B\u0439 \u043A\u043E\u043D\u0435\u0446. \u042F \u0431\u044B \u0434\u0430\u0436\u0435 \u043F\u0435\u0440\u0435\u0447\u0438\u0442\u0430\u043B\u0430.",
    lose: "\u041E, \u044D\u0442\u043E \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043D\u043E. \u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0439, \u044F \u0441\u043B\u0443\u0448\u0430\u044E.",
    gift: "\u0410\u0445, \u0442\u044B \u043F\u043E\u043C\u043D\u0438\u0448\u044C. \u0425\u043E\u0440\u043E\u0448\u0438\u0439 \u043C\u0430\u043B\u044C\u0447\u0438\u043A... \u0442\u043E \u0435\u0441\u0442\u044C, \u0441\u043F\u0430\u0441\u0438\u0431\u043E.",
    night: "\u041B\u0438\u0441\u044C\u0438 \u043E\u0433\u043D\u0438 \u0443\u0436\u0435 \u0437\u0430\u0436\u0433\u043B\u0438\u0441\u044C. \u041F\u043E\u0439\u0434\u0451\u043C \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0438\u043C?"
  },
  yelan: {
    birthday: "04-20",
    win: "\u041D\u0438\u0442\u044C \u043D\u0430\u0442\u044F\u043D\u0443\u043B\u0430\u0441\u044C \u2014 \u0438 \u043F\u0440\u0438\u0432\u0435\u043B\u0430 \u043A\u0443\u0434\u0430 \u043D\u0430\u0434\u043E.",
    lose: "\u0423\u0437\u0435\u043B. \u0411\u044B\u0432\u0430\u0435\u0442. \u042F \u0440\u0430\u0441\u043F\u0443\u0442\u0430\u044E.",
    gift: "\u0425\u043C. \u0422\u044B \u043F\u043E\u043F\u0430\u043B \u0432 \u0442\u043E\u0447\u043A\u0443. \u042D\u0442\u043E \u0431\u044B\u0432\u0430\u0435\u0442 \u043D\u0435\u0447\u0430\u0441\u0442\u043E.",
    night: "\u0412 \u0442\u0435\u043C\u043D\u043E\u0442\u0435 \u0432\u0441\u0435 \u0448\u0432\u044B \u0432\u0438\u0434\u043D\u044B. \u041C\u043D\u0435 \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F."
  },
  blackswan: {
    birthday: "03-14",
    win: "\u0418\u0445 \u0432\u043E\u0441\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u044F \u0441\u043E\u0445\u0440\u0430\u043D\u044E. \u041D\u0435\u043D\u0430\u0434\u043E\u043B\u0433\u043E.",
    lose: "\u042D\u0442\u043E\u0442 \u0441\u043E\u043D \u043C\u043D\u0435 \u043D\u0435 \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F. \u041F\u0440\u043E\u0441\u043D\u0438\u0441\u044C.",
    gift: "\u0422\u044B \u043F\u043E\u0434\u0430\u0440\u0438\u043B \u043C\u043D\u0435 \u043F\u0430\u043C\u044F\u0442\u044C. \u042F \u0443\u043C\u0435\u044E \u0441 \u043D\u0438\u043C\u0438 \u043E\u0431\u0440\u0430\u0449\u0430\u0442\u044C\u0441\u044F.",
    night: "\u0422\u0438\u0448\u0435. \u042F \u0440\u0430\u0441\u043F\u043B\u0435\u0442\u0430\u044E \u0447\u044C\u044E-\u0442\u043E \u0438\u0441\u0442\u043E\u0440\u0438\u044E."
  },
  feixiao: {
    birthday: "01-28",
    win: "\u0412\u0435\u0442\u0435\u0440 \u0433\u043E\u043D\u0438\u0442 \u0441\u0442\u0440\u0435\u043B\u0443 \u0442\u043E\u0447\u043D\u043E \u0432 \u0446\u0435\u043B\u044C.",
    lose: "\u0412\u0435\u0442\u0435\u0440 \u0441\u043C\u0435\u043D\u0438\u043B\u0441\u044F. \u041F\u043E\u0441\u0447\u0438\u0442\u0430\u0435\u043C \u0437\u0430\u043D\u043E\u0432\u043E.",
    gift: "\u041E, \u044D\u0442\u043E \u043F\u043E \u043C\u043D\u0435. \u041F\u043E\u0439\u0434\u0451\u043C, \u043E\u0442\u043F\u0440\u0430\u0437\u0434\u043D\u0443\u0435\u043C \u043D\u0430 \u0441\u043A\u043E\u0440\u043E\u0441\u0442\u0438.",
    night: "\u0412\u0435\u0442\u0435\u0440 \u0441\u0432\u0435\u0436\u0438\u0439. \u0421\u0430\u043C\u043E\u0435 \u0432\u0440\u0435\u043C\u044F \u0434\u043B\u044F \u043F\u0440\u043E\u0433\u0443\u043B\u043A\u0438 \u043F\u043E \u043A\u0440\u044B\u0448\u0430\u043C."
  },
  astra: {
    birthday: "12-31",
    win: "\u041D\u043E\u0442\u0430 \u0432\u0437\u044F\u0442\u0430. \u0417\u0430\u043B \u0432 \u043D\u0430\u0448\u0435\u043C \u043A\u0430\u0440\u043C\u0430\u043D\u0435.",
    lose: "\u0411\u044B\u0432\u0430\u0435\u0442. \u041F\u0435\u0440\u0435\u0440\u044B\u0432 \u2014 \u0438 \u0441\u043D\u043E\u0432\u0430 \u043D\u0430 \u0441\u0446\u0435\u043D\u0443.",
    gift: "\u041A\u0430\u043A \u043A\u0440\u0430\u0441\u0438\u0432\u043E \u0437\u0432\u0443\u0447\u0438\u0442. \u0421\u043F\u0430\u0441\u0438\u0431\u043E, \u044F \u0441\u043F\u043E\u044E \u044D\u0442\u043E \u043F\u0440\u043E \u0442\u0435\u0431\u044F.",
    night: "\u0413\u043E\u0440\u043E\u0434 \u0437\u0430\u0441\u044B\u043F\u0430\u0435\u0442 \u043F\u043E\u0434 \u043C\u043E\u0439 \u0433\u043E\u043B\u043E\u0441. \u0421\u043B\u044B\u0448\u0438\u0448\u044C?"
  },
  caesar: {
    birthday: "05-01",
    win: "\u041A\u043E\u0440\u043E\u043D\u0430 \u043D\u0430 \u043C\u0435\u0441\u0442\u0435. \u0414\u043E\u0440\u043E\u0433\u0430 \u0441\u0432\u043E\u0431\u043E\u0434\u043D\u0430.",
    lose: "\u0423\u043F\u0430\u043B\u0438 \u2014 \u0432\u0441\u0442\u0430\u043B\u0438. \u0411\u0430\u0439\u043A\u0435\u0440\u044B \u043F\u043E-\u0434\u0440\u0443\u0433\u043E\u043C\u0443 \u043D\u0435 \u0443\u043C\u0435\u044E\u0442.",
    gift: "\u041F\u043E\u0434\u0430\u0440\u043E\u043A \u0434\u043B\u044F \u041A\u043E\u0440\u043E\u043B\u044F? \u0422\u044B \u0442\u043E\u0447\u043D\u043E \u043C\u043E\u0439 \u0447\u0435\u043B\u043E\u0432\u0435\u043A.",
    night: "\u041F\u0430\u0445\u043D\u0435\u0442 \u0431\u0435\u043D\u0437\u0438\u043D\u043E\u043C \u0438 \u0434\u043E\u0436\u0434\u0451\u043C. \u041D\u043E\u0447\u044C \u043D\u0430\u0448\u0430."
  },
  ellen: {
    birthday: "03-03",
    win: "\u0412\u043E\u0442 \u0438 \u0432\u0441\u0451. \u042F \u043F\u043E\u0439\u0434\u0443 \u0441\u043F\u0430\u0442\u044C.",
    lose: "\u0425\u0432\u043E\u0441\u0442 \u0431\u043E\u043B\u0438\u0442. \u0418 \u0433\u043E\u0440\u0434\u043E\u0441\u0442\u044C. \u041D\u0435\u043C\u043D\u043E\u0433\u043E.",
    gift: "\u0421\u043F\u0430\u0441\u0438\u0431\u043E. \u042F... \u043D\u0435 \u043F\u0440\u043E\u0442\u0438\u0432 \u0442\u0430\u043A\u0438\u0445 \u0441\u044E\u0440\u043F\u0440\u0438\u0437\u043E\u0432.",
    night: "\u041D\u043E\u0447\u044C \u2014 \u043C\u043E\u0439 \u0447\u0430\u0441. \u041D\u0435 \u043C\u0435\u0448\u0430\u0439 \u0430\u043A\u0443\u043B\u0435 \u043F\u043B\u0430\u0432\u0430\u0442\u044C."
  },
  evelyn: {
    birthday: "11-11",
    win: "\u041E\u0434\u0438\u043D \u0432\u044B\u0441\u0442\u0440\u0435\u043B. \u0412\u0442\u043E\u0440\u043E\u0439 \u043D\u0435 \u043F\u043E\u043D\u0430\u0434\u043E\u0431\u0438\u043B\u0441\u044F.",
    lose: "\u041F\u0435\u0440\u0447\u0430\u0442\u043A\u0430 \u0431\u044B\u043B\u0430 \u043D\u0435 \u043F\u043E \u0440\u0443\u043A\u0435. \u0412 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0440\u0430\u0437 \u2014 \u043F\u043E \u0440\u0443\u043A\u0435.",
    gift: "\u0422\u044B \u0437\u043D\u0430\u0435\u0448\u044C, \u0447\u0442\u043E \u044D\u0442\u043E \u0437\u043D\u0430\u0447\u0438\u0442. \u042F \u043D\u0435 \u0437\u0430\u0431\u0443\u0434\u0443.",
    night: "\u0412 \u043F\u043E\u043B\u043D\u043E\u0447\u044C \u0432\u0441\u0435 \u043C\u0430\u0441\u043A\u0438 \u0441\u043D\u0438\u043C\u0430\u044E\u0442. \u0414\u0430\u0436\u0435 \u043C\u043E\u044E."
  },
  sunbringer: {
    birthday: "06-21",
    win: "\u0421\u043E\u043B\u043D\u0446\u0435 \u043D\u0435 \u0433\u0430\u0441\u043D\u0435\u0442 \u2014 \u0434\u0430\u0436\u0435 \u043D\u043E\u0447\u044C\u044E.",
    lose: "\u0422\u0435\u043D\u044C \u043B\u0435\u0433\u043B\u0430 \u043D\u0430 \u0449\u0438\u0442. \u041E\u043D\u0430 \u0443\u0439\u0434\u0451\u0442.",
    gift: "\u0421\u0432\u0435\u0442 \u2014 \u044D\u0442\u043E \u0442\u043E, \u0447\u0442\u043E \u0434\u0430\u0440\u044F\u0442. \u0421\u043F\u0430\u0441\u0438\u0431\u043E.",
    night: "\u042F \u0431\u0443\u0434\u0443 \u0441\u0432\u0435\u0442\u0438\u0442\u044C \u0432 \u0442\u0435\u043C\u043D\u043E\u0442\u0435. \u0414\u0435\u0440\u0436\u0438\u0441\u044C \u0440\u044F\u0434\u043E\u043C."
  },
  trigger: {
    birthday: "10-04",
    win: "\u0426\u0435\u043B\u044C \u043F\u043E\u0440\u0430\u0436\u0435\u043D\u0430. \u0420\u0430\u0431\u043E\u0442\u0430 \u0437\u0430\u043A\u0440\u044B\u0442\u0430.",
    lose: "\u041F\u0440\u043E\u043C\u0430\u0445. \u0411\u0435\u0440\u0443 \u043F\u043E\u043F\u0440\u0430\u0432\u043A\u0443 \u043D\u0430 \u0431\u0443\u0434\u0443\u0449\u0435\u0435.",
    gift: "\u041F\u0440\u0438\u043D\u044F\u0442\u043E. \u0417\u0430\u043F\u0438\u0441\u0430\u043D\u043E. \u0421\u043F\u0430\u0441\u0438\u0431\u043E.",
    night: "\u041D\u0430 \u043A\u0440\u044B\u0448\u0435 \u043B\u0443\u0447\u0448\u0438\u0439 \u043E\u0431\u0437\u043E\u0440. \u0418 \u043B\u0443\u0447\u0448\u0438\u0439 \u0437\u0430\u043A\u0430\u0442."
  },
  zhuyuan: {
    birthday: "04-09",
    win: "\u041F\u0430\u0442\u0440\u0443\u043B\u044C \u0441\u043F\u0440\u0430\u0432\u0438\u043B\u0441\u044F. \u041D\u0438\u043A\u0442\u043E \u043D\u0435 \u043F\u043E\u0441\u0442\u0440\u0430\u0434\u0430\u043B? \u041E\u0442\u043B\u0438\u0447\u043D\u043E.",
    lose: "\u041D\u0430\u0440\u0443\u0448\u0438\u0442\u0435\u043B\u0438 \u043E\u043A\u0430\u0437\u0430\u043B\u0438\u0441\u044C \u0448\u0443\u0441\u0442\u0440\u0435\u0435. \u0412 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0440\u0430\u0437 \u2014 \u043D\u0435\u0442.",
    gift: "\u0421\u043F\u0430\u0441\u0438\u0431\u043E. \u041F\u043E\u0441\u043B\u0435 \u0441\u043C\u0435\u043D\u044B \u0437\u0430\u0439\u0434\u0443 \u0437\u0430 \u0442\u043E\u0431\u043E\u0439.",
    night: "\u0413\u043E\u0440\u043E\u0434 \u0441\u043F\u0438\u0442. \u0417\u043D\u0430\u0447\u0438\u0442, \u044F \u043D\u0430 \u043F\u043E\u0441\u0442\u0443."
  },
  asuna: {
    birthday: "09-30",
    win: "\u0412\u043E\u0442 \u0438 \u0432\u0441\u0451! \u0410 \u0442\u0435\u043F\u0435\u0440\u044C \u2014 \u043F\u0435\u0440\u0435\u043A\u0443\u0441\u0438\u043C?",
    lose: "\u041D\u0438\u0447\u0435\u0433\u043E, \u044F \u0431\u044B\u0441\u0442\u0440\u043E \u0443\u0447\u0443\u0441\u044C.",
    gift: "\u0421\u043F\u0430\u0441\u0438\u0431\u043E! \u042F \u0438\u0441\u043F\u0435\u043A\u0443 \u0447\u0442\u043E-\u043D\u0438\u0431\u0443\u0434\u044C \u0432\u043A\u0443\u0441\u043D\u043E\u0435 \u0432 \u043E\u0442\u0432\u0435\u0442.",
    night: "\u041D\u043E\u0447\u044C \u0442\u0438\u0445\u0430\u044F. \u041C\u043E\u0436\u043D\u043E \u043F\u0440\u043E\u0441\u0442\u043E \u043F\u043E\u0441\u0438\u0434\u0435\u0442\u044C \u0440\u044F\u0434\u043E\u043C."
  },
  echidna: {
    birthday: "02-14",
    win: "\u0425\u043E\u0440\u043E\u0448\u043E. \u042D\u0442\u0430 \u043F\u043E\u0431\u0435\u0434\u0430 \u0431\u0443\u0434\u0435\u0442 \u043C\u043E\u0435\u0439 \u043B\u044E\u0431\u0438\u043C\u043E\u0439.",
    lose: "\u041F\u043E\u0440\u0430\u0436\u0435\u043D\u0438\u0435? \u041A\u0430\u043A\u043E\u0439 \u0440\u0435\u0434\u043A\u0438\u0439 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440. \u0418\u0437\u0443\u0447\u0443.",
    gift: "\u0414\u043B\u044F \u043C\u0435\u043D\u044F? \u042F \u0438 \u043D\u0435 \u0437\u043D\u0430\u043B\u0430, \u0447\u0442\u043E \u044D\u0442\u043E \u0442\u0430\u043A \u043F\u0440\u0438\u044F\u0442\u043D\u043E.",
    night: "\u0422\u0438\u0448\u0438\u043D\u0430 \u2014 \u0440\u0435\u0434\u043A\u0438\u0439 \u0432\u0438\u0434. \u0414\u0430\u0432\u0430\u0439 \u043F\u043E\u0441\u0438\u0434\u0438\u043C \u0432 \u043D\u0435\u0439."
  },
  emilia: {
    birthday: "09-22",
    win: "\u041F\u043E\u043B\u0443\u0447\u0438\u043B\u043E\u0441\u044C! \u042F \u0440\u0430\u0434\u0430, \u0447\u0442\u043E \u043C\u044B \u0441\u043F\u0440\u0430\u0432\u0438\u043B\u0438\u0441\u044C.",
    lose: "\u041D\u0438\u0447\u0435\u0433\u043E \u0441\u0442\u0440\u0430\u0448\u043D\u043E\u0433\u043E. \u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u2014 \u0432\u0441\u0435 \u0436\u0438\u0432\u044B.",
    gift: "\u0421\u043F\u0430\u0441\u0438\u0431\u043E. \u042D\u0442\u043E \u043E\u0447\u0435\u043D\u044C \u0442\u0451\u043F\u043B\u044B\u0439 \u043F\u043E\u0434\u0430\u0440\u043E\u043A.",
    night: "\u041B\u0443\u043D\u0430 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0442\u0430\u043A\u0430\u044F \u044F\u0441\u043D\u0430\u044F. \u041F\u043E\u0439\u0434\u0451\u043C \u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C?"
  },
  gura: {
    birthday: "06-20",
    win: "\u0410\u0445\u0430-\u0430-\u0445\u0430! \u0410\u043A\u0443\u043B\u0430 \u043A\u0443\u0441\u0430\u0435\u0442 \u0431\u043E\u043B\u044C\u043D\u043E!",
    lose: "\u0410\u0439! \u041D\u0443 \u043B\u0430\u0434\u043D\u043E. \u0410\u043A\u0443\u043B\u044B \u0443\u043C\u0435\u044E\u0442 \u043F\u043B\u0430\u0432\u0430\u0442\u044C \u0434\u0430\u043B\u044C\u0448\u0435.",
    gift: "\u041E\u0439-\u043E\u0439! \u0421\u043F\u0430\u0441\u0438\u0431\u043E-\u0441\u043F\u0430\u0441\u0438\u0431\u043E! \u0422\u044B \u043B\u0443\u0447\u0448\u0438\u0439!",
    night: "\u041D\u043E\u0447\u044C \u2014 \u0432\u0440\u0435\u043C\u044F \u043F\u0440\u0438\u043B\u0438\u0432\u043E\u0432. \u041F\u043E\u0439\u0434\u0451\u043C \u0448\u0443\u043C\u0435\u0442\u044C!"
  },
  makima: {
    birthday: "03-07",
    win: "\u0412\u0441\u0451 \u0448\u043B\u043E \u043F\u043E \u043F\u043B\u0430\u043D\u0443. \u0422\u0432\u043E\u0435\u043C\u0443 \u0438\u043B\u0438 \u043C\u043E\u0435\u043C\u0443 \u2014 \u043D\u0435\u0432\u0430\u0436\u043D\u043E.",
    lose: "\u041D\u0435\u043E\u0436\u0438\u0434\u0430\u043D\u043D\u043E. \u041B\u044E\u0431\u043B\u044E \u043D\u0435\u043E\u0436\u0438\u0434\u0430\u043D\u043D\u043E\u0435.",
    gift: "\u0422\u044B \u0434\u0430\u0440\u0438\u0448\u044C \u043C\u043D\u0435 \u0432\u0435\u0449\u0438. \u041A\u0430\u043A \u043C\u0438\u043B\u043E.",
    night: "\u0421\u044F\u0434\u044C. \u042F \u0445\u043E\u0447\u0443 \u043F\u043E\u0441\u043B\u0443\u0448\u0430\u0442\u044C, \u043E \u0447\u0451\u043C \u0442\u044B \u043C\u043E\u043B\u0447\u0438\u0448\u044C."
  },
  marin: {
    birthday: "05-05",
    win: "\u041A\u044C\u044E! \u041C\u044B \u044D\u0442\u043E \u0441\u0434\u0435\u043B\u0430\u043B\u0438!",
    lose: "\u0423-\u0443-\u0443... \u041D\u043E \u044F \u043D\u0435 \u0441\u0434\u0430\u043C\u0441\u044F, \u0432\u043E\u0442 \u0443\u0432\u0438\u0434\u0438\u0448\u044C!",
    gift: "\u0414\u043B\u044F \u043C\u0435\u043D\u044F? \u041A\u044C\u044E-\u0443! \u0422\u044B \u043F\u0440\u043E\u0441\u0442\u043E \u0434\u0443\u0448\u043A\u0430.",
    night: "\u041D\u043E\u0447\u044C, \u043A\u043E\u0441\u043F\u043B\u0435\u0439, \u043B\u0443\u043D\u0430... \u0418\u0434\u0435\u0430\u043B\u044C\u043D\u043E!"
  },
  rem: {
    birthday: "02-02",
    win: "\u0420\u0435\u043C \u0441\u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0441\u044C. \u041F\u043E\u0436\u0430\u043B\u0443\u0439\u0441\u0442\u0430, \u043D\u0435 \u0445\u0432\u0430\u043B\u0438\u0442\u0435 \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0441\u0438\u043B\u044C\u043D\u043E.",
    lose: "\u041F\u0440\u043E\u0441\u0442\u0438\u0442\u0435. \u0420\u0435\u043C \u0438\u0441\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F.",
    gift: "\u0414\u043B\u044F \u0420\u0435\u043C? \u042F... \u044F \u043E\u0447\u0435\u043D\u044C \u0442\u0440\u043E\u043D\u0443\u0442\u0430. \u0421\u043F\u0430\u0441\u0438\u0431\u043E.",
    night: "\u0420\u0435\u043C \u043F\u043E\u0441\u043B\u0435\u0434\u0438\u0442, \u0447\u0442\u043E\u0431\u044B \u0442\u044B \u0445\u043E\u0440\u043E\u0448\u043E \u0441\u043F\u0430\u043B."
  },
  yoruichi: {
    birthday: "01-01",
    win: "\u0411\u044B\u0441\u0442\u0440\u043E? \u042D\u0442\u043E \u043C\u0435\u0434\u043B\u0435\u043D\u043D\u043E. \u041D\u043E \u0441\u043E\u0439\u0434\u0451\u0442.",
    lose: "\u0425\u043E\u0440\u043E\u0448\u0438\u0439 \u0445\u043E\u0434. \u0414\u0430\u0436\u0435 \u044F \u043D\u0435 \u043E\u0436\u0438\u0434\u0430\u043B\u0430.",
    gift: "\u0425\u043C, \u043D\u0435\u043F\u043B\u043E\u0445\u043E. \u0418\u0437 \u0442\u0435\u0431\u044F \u0432\u044B\u0439\u0434\u0435\u0442 \u0442\u043E\u043B\u043A.",
    night: "\u0412\u0441\u043F\u044B\u0448\u043A\u0430 \u0432\u0438\u0434\u043D\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u0442\u0435\u043C\u043D\u043E\u0442\u0435. \u041F\u043E\u0431\u0435\u0436\u0430\u043B\u0438?"
  }
};
function voiceOf(heroineId) {
  return HEROINE_VOICES[heroineId];
}
function birthdaysOn(monthDay) {
  return Object.entries(HEROINE_VOICES).filter(([, v]) => v.birthday === monthDay).map(([id]) => id);
}

// server/voices.ts
function lineFor(heroineId, kind) {
  const v = voiceOf(heroineId);
  const h = HEROINE_BY_ID.get(heroineId);
  if (!v || !h)
    return null;
  return { heroineId, name: h.name, line: v[kind] };
}
function battleVoiceLine(heroineId, win) {
  if (!heroineId)
    return null;
  return lineFor(heroineId, win ? "win" : "lose");
}
function giftVoiceLine(heroineId) {
  return lineFor(heroineId, "gift");
}
function lineOfNight(day = dayNumber()) {
  const h = HEROINES[(day % HEROINES.length + HEROINES.length) % HEROINES.length];
  return lineFor(h.id, "night");
}
async function birthdayView(store, playerId, today = dayKey()) {
  const year = Number(today.slice(0, 4));
  const ids = birthdaysOn(today.slice(5));
  const out = [];
  for (const id of ids) {
    const h = HEROINE_BY_ID.get(id);
    if (!h)
      continue;
    const row = await store.get("SELECT 1 AS x FROM birthday_gifts WHERE player_id = ?1 AND heroine_id = ?2 AND year = ?3", playerId, id, year);
    out.push({
      heroineId: id,
      name: h.name,
      title: h.title,
      kanji: h.kanji,
      claimed: !!row,
      sparks: BIRTHDAY_SPARKS
    });
  }
  return out;
}
async function claimBirthday(store, playerId, heroineId, today = dayKey()) {
  if (!birthdaysOn(today.slice(5)).includes(heroineId)) {
    const err = new Error("\u0421\u0435\u0433\u043E\u0434\u043D\u044F \u043D\u0435 \u0435\u0451 \u0434\u0435\u043D\u044C \u0440\u043E\u0436\u0434\u0435\u043D\u0438\u044F");
    err.status = 400;
    throw err;
  }
  const year = Number(today.slice(0, 4));
  const changed = await store.runChanges("INSERT OR IGNORE INTO birthday_gifts (player_id, heroine_id, year, at) VALUES (?1, ?2, ?3, ?4)", playerId, heroineId, year, Date.now());
  if (!changed) {
    const err = new Error("\u041F\u043E\u0434\u0430\u0440\u043E\u043A \u0437\u0430 \u044D\u0442\u043E\u0442 \u0434\u0435\u043D\u044C \u0440\u043E\u0436\u0434\u0435\u043D\u0438\u044F \u0443\u0436\u0435 \u043F\u043E\u043B\u0443\u0447\u0435\u043D");
    err.status = 409;
    throw err;
  }
  const sparks = await creditSparks(store, playerId, BIRTHDAY_SPARKS, "birthday", heroineId);
  return { gained: BIRTHDAY_SPARKS, sparks, echoLine: giftVoiceLine(heroineId) };
}

// server/notify.ts
var DAY_MS = 86400000;
async function setNotify(store, playerId, enabled) {
  await store.run(`INSERT INTO player_notify (player_id, enabled, at) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id) DO UPDATE SET enabled = ?2, at = ?3`, playerId, enabled ? 1 : 0, Date.now());
  return { enabled };
}
async function notifyEnabled(store, playerId) {
  const row = await store.get("SELECT enabled FROM player_notify WHERE player_id = ?1", playerId);
  return !!row?.enabled;
}
async function sendMessage(botToken, payload) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({ ok: false }));
    return !!data.ok;
  } catch {
    return false;
  }
}
async function runEveningNotify(store, botToken, webAppUrl, day = dayKey(), limit = 100) {
  const pageSize = Math.max(1, Math.min(500, limit));
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let cursor = "";
  for (;; ) {
    const rows = await store.all(`SELECT p.id, p.name, p.last_seal, p.created_at, s.current
       FROM player_notify n
       JOIN players p ON p.id = n.player_id
       LEFT JOIN player_streaks s ON s.player_id = p.id
       WHERE n.enabled = 1 AND p.id > ?1
       ORDER BY p.id LIMIT ?2`, cursor, pageSize);
    if (rows.length === 0)
      break;
    cursor = rows[rows.length - 1].id;
    for (const p of rows) {
      if (p.last_seal === day) {
        skipped++;
        continue;
      }
      if (p.created_at && Date.now() - p.created_at < DAY_MS && p.last_seal === null) {
        skipped++;
        continue;
      }
      const claimed = await store.runChanges("INSERT OR IGNORE INTO notify_log (player_id, day, kind, at) VALUES (?1, ?2, 'evening', ?3)", p.id, day, Date.now());
      if (!claimed) {
        skipped++;
        continue;
      }
      const streak = p.current && p.current > 0 ? `\u0421\u0435\u0440\u0438\u044F \u2014 ${p.current} ${pluralDays(p.current)}. ` : "";
      const chatId = p.id.startsWith("tg:") ? Number(p.id.slice(3)) : p.id;
      const ok = await sendMessage(botToken, {
        chat_id: chatId,
        text: `\uD83C\uDF19 <b>\u041F\u0435\u0447\u0430\u0442\u044C \u0435\u0449\u0451 \u043D\u0435 \u0441\u0442\u043E\u0438\u0442</b>

` + `${streak}\u0417\u0430\u0433\u043B\u044F\u043D\u0438 \u0432 \xAB\u041D\u043E\u0447\u043D\u043E\u0439 \u0430\u043B\u044C\u0431\u043E\u043C\xBB \u2014 \u0434\u043D\u0435\u0432\u043D\u0430\u044F \u043F\u0435\u0447\u0430\u0442\u044C \u0434\u0430\u0441\u0442 +40 \u0438\u0441\u043A\u0440 \u0438 +1 \u044D\u0445\u043E.`,
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: [[{ text: "\uD83C\uDF19 \u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0438\u0433\u0440\u0443", web_app: { url: webAppUrl } }]] }
      });
      if (ok)
        sent++;
      else {
        failed++;
        await store.run("DELETE FROM notify_log WHERE player_id = ?1 AND day = ?2 AND kind = 'evening'", p.id, day);
      }
    }
    if (rows.length < pageSize)
      break;
  }
  return { sent, skipped, failed };
}
function pluralDays(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11)
    return "\u0434\u0435\u043D\u044C";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14))
    return "\u0434\u043D\u044F";
  return "\u0434\u043D\u0435\u0439";
}

// content/cards.ts
var RARITY_BASE = {
  common: { hp: 900, atk: 90 },
  rare: { hp: 1000, atk: 100 },
  epic: { hp: 1150, atk: 115 },
  legendary: { hp: 1300, atk: 130 },
  mythic: { hp: 1500, atk: 150 }
};
var ROLE_MULT = {
  guard: { hp: 1.4, atk: 0.7, def: 1.5, spd: 0.95, crit: 1, res: 1 },
  striker: { hp: 0.9, atk: 1.25, def: 1, spd: 1, crit: 1, res: 1 },
  support: { hp: 1.05, atk: 0.75, def: 1, spd: 1, crit: 1, res: 1 },
  controller: { hp: 1, atk: 0.85, def: 1, spd: 1.15, crit: 1, res: 1 },
  sniper: { hp: 0.95, atk: 1.1, def: 1, spd: 1, crit: 2, res: 1 },
  summoner: { hp: 1.1, atk: 0.9, def: 1, spd: 1, crit: 1, res: 1 }
};
var DEF = 50;
var SPD = 100;
var CRIT = 10;
var RES = 10;
function statsFor(rarity, role) {
  const base = RARITY_BASE[rarity];
  const m = ROLE_MULT[role];
  return {
    hp: Math.round(base.hp * m.hp),
    atk: Math.round(base.atk * m.atk),
    def: Math.round(DEF * m.def),
    spd: Math.round(SPD * m.spd),
    crit: Math.round(CRIT * m.crit),
    res: Math.round(RES * m.res)
  };
}
var ROLE_OF = {
  raiden: "striker",
  yume: "striker",
  fischl: "summoner",
  sucrose: "support",
  arle: "controller",
  iris: "support",
  clorinde: "striker",
  dehya: "guard",
  furina: "summoner",
  ganyu: "sniper",
  mona: "controller",
  skirk: "striker",
  yae: "summoner",
  yelan: "controller",
  blackswan: "controller",
  feixiao: "striker",
  astra: "support",
  caesar: "guard",
  ellen: "striker",
  evelyn: "sniper",
  sunbringer: "guard",
  trigger: "sniper",
  zhuyuan: "sniper",
  asuna: "striker",
  echidna: "controller",
  emilia: "support",
  gura: "striker",
  makima: "controller",
  marin: "support",
  rem: "striker",
  yoruichi: "sniper"
};
function skillFor(role) {
  switch (role) {
    case "guard":
      return { name: "\u0421\u0442\u0435\u043D\u0430 \u043D\u043E\u0447\u0438", kind: "shield", power: 1.2, cost: 50 };
    case "striker":
      return { name: "\u0413\u0440\u043E\u0437\u043E\u0432\u043E\u0439 \u0443\u0434\u0430\u0440", kind: "damage", power: 1.8, cost: 50 };
    case "support":
      return { name: "\u041B\u0443\u043D\u043D\u044B\u0439 \u0441\u0432\u0435\u0442", kind: "heal", power: 1.3, cost: 50 };
    case "controller":
      return { name: "\u041E\u043A\u043E\u0432\u044B \u0442\u044C\u043C\u044B", kind: "stun", power: 0, cost: 50 };
    case "sniper":
      return { name: "\u0422\u043E\u0447\u043D\u044B\u0439 \u0432\u044B\u0441\u0442\u0440\u0435\u043B", kind: "damage", power: 2.2, cost: 50 };
    case "summoner":
      return { name: "\u0417\u043E\u0432 \u043D\u043E\u0447\u0438", kind: "buff", power: 0.25, cost: 50 };
  }
}
var CARD_DEFS = CARDS.map((card) => {
  const role = ROLE_OF[card.heroine] ?? "striker";
  return {
    id: card.id,
    cardId: card.id,
    role,
    stats: statsFor(card.rarity, role),
    active: { id: `${card.id}-active`, ...skillFor(role) }
  };
});
function getCardDef(cardId) {
  return CARD_DEFS.find((d) => d.cardId === cardId);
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
     VALUES (?1, ?2, ?3, ?4, 0, 0, ?5)`, id, profile.name || "\u0413\u043E\u0441\u0442\u044C", profile.username ?? null, profile.photo ?? null, Date.now());
  await creditSparks(store, id, ECONOMY.startSparks, "start", "\u0441\u0442\u0430\u0440\u0442\u043E\u0432\u044B\u0439 \u043A\u0430\u043F\u0438\u0442\u0430\u043B");
  await log(store, id, "start", ECONOMY.startSparks, "\u0441\u0442\u0430\u0440\u0442\u043E\u0432\u044B\u0439 \u043A\u0430\u043F\u0438\u0442\u0430\u043B");
  return await getPlayer(store, id);
}
async function addSparks(store, id, delta, source = "other", ref = "") {
  await creditSparks(store, id, delta, source, ref);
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
    shop: STARS_PRODUCTS,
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
var SOURCE_TITLES = {
  chest: "\u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0430",
  night: "\u043D\u043E\u0447\u044C",
  manifest: "\u043F\u0440\u043E\u044F\u0432\u043A\u0430",
  test: "\u0442\u0435\u0441\u0442",
  shop: "\u043C\u0430\u0433\u0430\u0437\u0438\u043D",
  reward: "\u043D\u0430\u0433\u0440\u0430\u0434\u0430"
};
async function albumView(store, playerId) {
  const owned = await ownedAlbumIds(store, playerId);
  const instances = await instancesOf(store, playerId);
  const albumRows = await store.all("SELECT card_id, source FROM album WHERE player_id = ?1", playerId);
  const albumSource = new Map(albumRows.map((r) => [r.card_id, r.source]));
  const progRows = await store.all("SELECT instance_id, level FROM card_progress WHERE player_id = ?1", playerId);
  const levelOf = new Map(progRows.map((r) => [r.instance_id, r.level]));
  const rankRows = await store.all("SELECT card_id, rank FROM card_ranks WHERE player_id = ?1", playerId);
  const rankOfCard = new Map(rankRows.map((r) => [r.card_id, r.rank]));
  return {
    total: CARDS.length,
    owned: owned.size,
    series: SERIES.map((s) => ({ id: s.id, title: s.title, accent: s.accent })),
    cards: CARDS.map((card) => {
      const mine = instances.filter((i) => i.card_id === card.id);
      const sources = [...new Set(mine.map((i) => i.source))];
      if (sources.length === 0) {
        const s = albumSource.get(card.id);
        if (s)
          sources.push(s);
      }
      const firstAt = owned.get(card.id) ?? null;
      const manifested = mine.some((i) => i.manifested === 1);
      let status;
      if (mine.length > 0)
        status = manifested ? "registered" : "owned";
      else if (firstAt !== null)
        status = "known";
      else
        status = "unknown";
      const series = HEROINE_BY_ID.get(card.heroine)?.series ?? null;
      const base = cardData(card, status === "registered" || status === "owned" && manifested);
      const visible = status !== "unknown";
      return {
        ...base,
        name: visible ? base.name : "???",
        status,
        sources: sources.map((s) => SOURCE_TITLES[s] ?? s),
        firstAt,
        copies: mine.length,
        instanceIds: mine.map((i) => i.id),
        manifested,
        unmanifestedIds: mine.filter((i) => i.manifested === 0).map((i) => i.id),
        role: ROLE_OF[card.heroine] ?? "striker",
        series: visible ? series : null,
        rank: rankOfCard.get(card.id) ?? 1,
        level: mine.length > 0 ? Math.max(...mine.map((i) => levelOf.get(i.id) ?? 1)) : null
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
      echo: await getEcho(store, player.id),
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
    streak: await streakView(store, player.id, day),
    birthdays: await birthdayView(store, player.id, day),
    lineOfNight: lineOfNight(dn),
    notify: await notifyEnabled(store, player.id),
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
  await addSparks(store, player.id, -cost, "chest", rarity);
  await store.run("UPDATE players SET chests = chests + 1 WHERE id = ?1", player.id);
  await log(store, player.id, "chest", -cost, rarity);
  await questEvent(store, player.id, "chest");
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
  const claimed = await store.runChanges("UPDATE offers SET used = 1 WHERE id = ?1 AND used = 0", offerId);
  if (!claimed)
    throw new ApiError(409, "\u042D\u0442\u0430 \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0430 \u0443\u0436\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u0430");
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
    await store.run("INSERT OR IGNORE INTO album (player_id, card_id, first_at, source) VALUES (?1, ?2, ?3, ?4)", player.id, cardId, Date.now(), "chest");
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
    return {
      already: true,
      card: cardData(card, true),
      sparks: player.sparks,
      gained: 0,
      gift: giftVoiceLine(card.heroine)
    };
  }
  await store.run("UPDATE instances SET manifested = 1 WHERE id = ?1", instanceId);
  await addSparks(store, player.id, ECONOMY.manifestSparks, "manifest", card.id);
  await log(store, player.id, "manifest", ECONOMY.manifestSparks, card.id);
  await questEvent(store, player.id, "manifest");
  const fresh = await getPlayer(store, player.id);
  return {
    already: false,
    card: cardData(card, true),
    gained: ECONOMY.manifestSparks,
    sparks: fresh.sparks,
    gift: giftVoiceLine(card.heroine)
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
    await addSparks(store, player.id, gained, "night", theme.id);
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
  await addSparks(store, player.id, ECONOMY.hallSealSparks, "hall_seal", hallId);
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
  await addSparks(store, player.id, ECONOMY.sealSparks, "seal", day);
  await log(store, player.id, "seal", ECONOMY.sealSparks, day);
  const echo = await addEcho(store, player.id, ECHO_PER_SEAL);
  const streak = await touchStreak(store, player.id, day);
  const fresh = await getPlayer(store, player.id);
  return { gained: ECONOMY.sealSparks, sparks: fresh.sparks, echo, streak };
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
  await questEvent(store, player.id, "dismantle");
  const fresh = await getPlayer(store, player.id);
  return { pigment, pigmentTotal: fresh.pigment };
}

// content/enemies.ts
function skill(id, name, kind, power, cost) {
  return { id, name, kind, power, cost };
}
var NORMAL = { hp: 700, atk: 85, def: 50, spd: 100, crit: 5, res: 10 };
var NORMAL_STRONG = { hp: 850, atk: 90, def: 55, spd: 100, crit: 5, res: 10 };
var NORMAL_TOUGH = { hp: 950, atk: 95, def: 55, spd: 100, crit: 5, res: 10 };
function normal(id, name, stats) {
  return {
    id,
    name,
    kind: "normal",
    stats,
    basic: skill(`${id}-basic`, "\u0423\u0434\u0430\u0440 \u0442\u044C\u043C\u044B", "damage", 1, 0),
    active: skill(`${id}-active`, "\u0420\u044B\u0432\u043E\u043A", "damage", 1.5, 50)
  };
}
var ENEMY_DEFS = {
  "e-shadow": normal("e-shadow", "\u0422\u0435\u043D\u044C \u043F\u0435\u0440\u0435\u0443\u043B\u043A\u0430", NORMAL),
  "e-whisper": normal("e-whisper", "\u0428\u0451\u043F\u043E\u0442", NORMAL),
  "e-echo": normal("e-echo", "\u042D\u0445\u043E", NORMAL_STRONG),
  "e-moth": normal("e-moth", "\u041C\u043E\u0442\u044B\u043B\u0451\u043A", NORMAL_STRONG),
  "e-lantern": normal("e-lantern", "\u0424\u043E\u043D\u0430\u0440\u0449\u0438\u043A", NORMAL_TOUGH),
  "e-ash": normal("e-ash", "\u041F\u0435\u043F\u0435\u043B", NORMAL_TOUGH),
  "e-bulwark": {
    id: "e-bulwark",
    name: "\u0421\u0442\u0440\u0430\u0436 \u0432\u0438\u0442\u0440\u0430\u0436\u0430",
    kind: "guard",
    stats: { hp: 1400, atk: 70, def: 90, spd: 90, crit: 0, res: 25 },
    basic: skill("e-bulwark-basic", "\u0429\u0438\u0442-\u0432\u044B\u043F\u0430\u0434", "damage", 0.8, 0),
    active: skill("e-bulwark-active", "\u0421\u0442\u0435\u043D\u0430", "shield", 1.2, 50)
  },
  "e-choir": {
    id: "e-choir",
    name: "\u0425\u043E\u0440 \u0431\u0435\u0437 \u0433\u043E\u043B\u043E\u0441\u0430",
    kind: "support",
    stats: { hp: 900, atk: 60, def: 50, spd: 105, crit: 0, res: 20 },
    basic: skill("e-choir-basic", "\u0414\u0438\u0441\u0433\u0430\u0440\u043C\u043E\u043D\u0438\u044F", "damage", 0.8, 0),
    active: skill("e-choir-active", "\u0413\u0438\u043C\u043D \u0442\u044C\u043C\u044B", "heal", 1.2, 50)
  },
  "e-faceless": {
    id: "e-faceless",
    name: "\u042D\u043B\u0438\u0442\u043D\u044B\u0439 \u0441\u0438\u043B\u0443\u044D\u0442",
    kind: "elite",
    stats: { hp: 2200, atk: 130, def: 70, spd: 110, crit: 15, res: 15 },
    basic: skill("e-faceless-basic", "\u041A\u043B\u0438\u043D\u043E\u043A \u0431\u0435\u0437 \u043B\u0438\u0446\u0430", "damage", 1, 0),
    active: skill("e-faceless-active", "\u041E\u0442\u0441\u0435\u0447\u0435\u043D\u0438\u0435", "damage", 1.8, 50)
  },
  "e-guest": {
    id: "e-guest",
    name: "\u0413\u043E\u0441\u0442\u044C \u0431\u0435\u0437 \u043B\u0438\u0446\u0430",
    kind: "boss",
    stats: { hp: 3200, atk: 135, def: 75, spd: 108, crit: 10, res: 20 },
    basic: skill("e-guest-basic", "\u041F\u0440\u0438\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u0435", "damage", 1, 0),
    active: skill("e-guest-active", "\u0422\u0430\u043D\u0435\u0446 \u043C\u0430\u0441\u043E\u043A", "damage", 1.6, 50),
    active2: skill("e-guest-active2", "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043A\u0430\u0434\u0440", "damage", 2.4, 50)
  },
  "e-shinobi": {
    id: "e-shinobi",
    name: "\u041D\u043E\u0447\u043D\u043E\u0439 \u0441\u0438\u043D\u043E\u0431\u0438",
    kind: "normal",
    stats: { hp: 1100, atk: 105, def: 55, spd: 106, crit: 6, res: 10 },
    basic: skill("e-shinobi-basic", "\u0421\u043A\u0440\u044B\u0442\u044B\u0439 \u043A\u043B\u0438\u043D\u043E\u043A", "damage", 1, 0),
    active: skill("e-shinobi-active", "\u0422\u0435\u043D\u044C \u0437\u0430 \u0441\u043F\u0438\u043D\u043E\u0439", "damage", 1.6, 50)
  },
  "e-oni": {
    id: "e-oni",
    name: "\u041E\u043D\u0438 \u0443 \u0432\u043E\u0440\u043E\u0442",
    kind: "guard",
    stats: { hp: 1900, atk: 96, def: 95, spd: 90, crit: 0, res: 20 },
    basic: skill("e-oni-basic", "\u0423\u0434\u0430\u0440 \u0434\u0443\u0431\u0438\u043D\u043E\u0439", "damage", 0.9, 0),
    active: skill("e-oni-active", "\u0421\u043E\u043A\u0440\u0443\u0448\u0435\u043D\u0438\u0435", "damage", 1.5, 50)
  },
  "e-kitsune": {
    id: "e-kitsune",
    name: "\u041B\u0438\u0441\u044C\u044F \u0436\u0440\u0438\u0446\u0430",
    kind: "support",
    stats: { hp: 1250, atk: 86, def: 50, spd: 110, crit: 0, res: 25 },
    basic: skill("e-kitsune-basic", "\u041B\u0438\u0441\u044C\u0438 \u043E\u0433\u043D\u0438", "damage", 0.85, 0),
    active: skill("e-kitsune-active", "\u041C\u043E\u0440\u043E\u043A", "heal", 1.2, 50)
  },
  "e-miko": {
    id: "e-miko",
    name: "\u0425\u043E\u0440 \u0444\u043E\u043D\u0430\u0440\u0435\u0439",
    kind: "support",
    stats: { hp: 1500, atk: 92, def: 60, spd: 105, crit: 0, res: 20 },
    basic: skill("e-miko-basic", "\u041F\u0435\u0441\u043D\u044F-\u0443\u043A\u043E\u043B", "damage", 0.8, 0),
    active: skill("e-miko-active", "\u041C\u043E\u043B\u0438\u0442\u0432\u0430 \u0444\u043E\u043D\u0430\u0440\u0435\u0439", "healAll", 1, 50)
  },
  "e-kage": {
    id: "e-kage",
    name: "\u041A\u0443\u043A\u043E\u043B\u044C\u043D\u044B\u0439 \u043C\u0435\u0447\u043D\u0438\u043A",
    kind: "elite",
    stats: { hp: 3000, atk: 150, def: 75, spd: 112, crit: 15, res: 15 },
    basic: skill("e-kage-basic", "\u0412\u0437\u043C\u0430\u0445 \u043D\u0438\u0442\u0438", "damage", 1, 0),
    active: skill("e-kage-active", "\u0420\u0430\u0441\u0441\u0435\u0447\u0435\u043D\u0438\u0435 \u0442\u0435\u043D\u0438", "damage", 1.8, 50),
    active2: skill("e-kage-active2", "\u0422\u0430\u043D\u0435\u0446 \u043A\u043B\u0438\u043D\u043A\u043E\u0432", "damage", 2.2, 75)
  },
  "e-priestess": {
    id: "e-priestess",
    name: "\u041A\u0443\u043A\u043E\u043B\u044C\u043D\u0430\u044F \u0436\u0440\u0438\u0446\u0430",
    kind: "boss",
    stats: { hp: 4800, atk: 150, def: 80, spd: 108, crit: 10, res: 20 },
    basic: skill("e-priestess-basic", "\u041D\u0438\u0442\u044C \u043C\u0430\u0440\u0438\u043E\u043D\u0435\u0442\u043A\u0438", "damage", 1, 0),
    active: skill("e-priestess-active", "\u041A\u0443\u043A\u043E\u043B\u044C\u043D\u044B\u0439 \u043A\u043E\u043D\u0442\u0440\u043E\u043B\u044C", "charm", 0, 75),
    active2: skill("e-priestess-active2", "\u041F\u043B\u0430\u043C\u044F \u0444\u043E\u043D\u0430\u0440\u0435\u0439", "damage", 2.4, 50)
  },
  "e-runner": {
    id: "e-runner",
    name: "\u0423\u043B\u0438\u0447\u043D\u044B\u0439 \u0431\u0435\u0433\u0443\u043D",
    kind: "normal",
    stats: { hp: 1600, atk: 125, def: 60, spd: 115, crit: 10, res: 10 },
    basic: skill("e-runner-basic", "\u0420\u0435\u0437\u043A\u0438\u0439 \u0432\u044B\u043F\u0430\u0434", "damage", 1, 0),
    active: skill("e-runner-active", "\u0420\u044B\u0432\u043E\u043A", "damage", 1.6, 50)
  },
  "e-brute": {
    id: "e-brute",
    name: "\u0413\u0440\u043E\u043C\u0438\u043B\u0430 \u043F\u0443\u0441\u0442\u043E\u0448\u0435\u0439",
    kind: "guard",
    stats: { hp: 2600, atk: 115, def: 100, spd: 88, crit: 0, res: 20 },
    basic: skill("e-brute-basic", "\u0422\u044F\u0436\u0451\u043B\u044B\u0439 \u0443\u0434\u0430\u0440", "damage", 0.9, 0),
    active: skill("e-brute-active", "\u0422\u0430\u0440\u0430\u043D", "damage", 1.5, 50)
  },
  "e-hound": {
    id: "e-hound",
    name: "\u0413\u043E\u043D\u0447\u0430\u044F \u043F\u0443\u0441\u0442\u043E\u0448\u0435\u0439",
    kind: "normal",
    stats: { hp: 1500, atk: 130, def: 55, spd: 118, crit: 12, res: 10 },
    basic: skill("e-hound-basic", "\u0423\u043A\u0443\u0441", "damage", 1, 0),
    active: skill("e-hound-active", "\u041F\u0440\u044B\u0436\u043E\u043A", "damage", 1.5, 50),
    active2: skill("e-hound-active2", "\u0422\u0440\u043E\u0439\u043D\u043E\u0439 \u0443\u043A\u0443\u0441", "damage", 2, 75)
  },
  "e-doll": {
    id: "e-doll",
    name: "\u041A\u0443\u043A\u043B\u0430-\u043C\u0435\u0445\u0430\u043D\u0438\u043A",
    kind: "support",
    stats: { hp: 1700, atk: 105, def: 60, spd: 104, crit: 0, res: 20 },
    basic: skill("e-doll-basic", "\u0423\u043A\u043E\u043B \u0438\u0433\u043B\u043E\u0439", "damage", 0.8, 0),
    active: skill("e-doll-active", "\u0420\u0435\u043C\u043E\u043D\u0442", "heal", 1.3, 50)
  },
  "e-returner": {
    id: "e-returner",
    name: "\u0412\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u0435\u0446",
    kind: "elite",
    stats: { hp: 4200, atk: 175, def: 85, spd: 112, crit: 15, res: 15 },
    basic: skill("e-returner-basic", "\u0412\u043E\u0437\u0432\u0440\u0430\u0442", "damage", 1, 0),
    active: skill("e-returner-active", "\u0412\u0441\u043F\u043B\u0435\u0441\u043A", "damageAll", 0.9, 50),
    active2: skill("e-returner-active2", "\u0414\u0432\u043E\u0439\u043D\u043E\u0439 \u0443\u0434\u0430\u0440", "damage", 2, 75)
  },
  "e-caesar": {
    id: "e-caesar",
    name: "\u0426\u0435\u0437\u0430\u0440\u044C \u043F\u0443\u0441\u0442\u043E\u0448\u0435\u0439",
    kind: "boss",
    stats: { hp: 6200, atk: 165, def: 100, spd: 105, crit: 10, res: 25 },
    basic: skill("e-caesar-basic", "\u0423\u0434\u0430\u0440 \u0449\u0438\u0442\u043E\u043C", "damage", 1, 0),
    active: skill("e-caesar-active", "\u0429\u0438\u0442\u043E\u0432\u043E\u0439 \u043D\u0430\u0442\u0438\u0441\u043A", "damageAll", 0.9, 75),
    active2: skill("e-caesar-active2", "\u041A\u043E\u0440\u043E\u043B\u0435\u0432\u0441\u043A\u0438\u0439 \u0443\u0434\u0430\u0440", "damage", 2.5, 50)
  },
  "e-shade": {
    id: "e-shade",
    name: "\u0422\u0435\u043D\u044C \u0431\u0435\u0437 \u0438\u043C\u0435\u043D\u0438",
    kind: "normal",
    stats: { hp: 2200, atk: 145, def: 65, spd: 112, crit: 10, res: 15 },
    basic: skill("e-shade-basic", "\u0422\u0435\u043D\u044C", "damage", 1, 0),
    active: skill("e-shade-active", "\u041F\u043E\u0440\u0435\u0437", "damage", 1.6, 50)
  },
  "e-chain": {
    id: "e-chain",
    name: "\u0421\u0442\u0440\u0430\u0436 \u0446\u0435\u043F\u0435\u0439",
    kind: "guard",
    stats: { hp: 3200, atk: 135, def: 105, spd: 92, crit: 0, res: 20 },
    basic: skill("e-chain-basic", "\u0426\u0435\u043F\u044C", "damage", 0.9, 0),
    active: skill("e-chain-active", "\u0423\u0434\u0443\u0448\u0435\u043D\u0438\u0435", "stun", 0, 50)
  },
  "e-vessel": {
    id: "e-vessel",
    name: "\u0421\u043E\u0441\u0443\u0434 \u043F\u0430\u043C\u044F\u0442\u0438",
    kind: "support",
    stats: { hp: 2400, atk: 120, def: 60, spd: 104, crit: 0, res: 20 },
    basic: skill("e-vessel-basic", "\u041E\u0441\u043A\u043E\u043B\u043E\u043A", "damage", 0.8, 0),
    active: skill("e-vessel-active", "\u0412\u043E\u043B\u043D\u0430 \u043F\u0430\u043C\u044F\u0442\u0438", "healAll", 1.1, 50)
  },
  "e-ghost": {
    id: "e-ghost",
    name: "\u0412\u043E\u043F\u043B\u044C \u0431\u0435\u0437\u0434\u043D\u044B",
    kind: "normal",
    stats: { hp: 2300, atk: 150, def: 60, spd: 120, crit: 12, res: 15 },
    basic: skill("e-ghost-basic", "\u0412\u043E\u043F\u043B\u044C", "damage", 1, 0),
    active: skill("e-ghost-active", "\u0423\u0434\u0430\u0440", "damage", 1.5, 50),
    active2: skill("e-ghost-active2", "\u0416\u0430\u0442\u0432\u0430 \u0434\u0443\u0448", "damageAll", 0.9, 75)
  },
  "e-arbiter": {
    id: "e-arbiter",
    name: "\u0410\u0440\u0431\u0438\u0442\u0440 \u0431\u0435\u0437\u0434\u043D\u044B",
    kind: "elite",
    stats: { hp: 5200, atk: 200, def: 90, spd: 115, crit: 15, res: 20 },
    basic: skill("e-arbiter-basic", "\u041F\u0440\u0438\u0433\u043E\u0432\u043E\u0440", "damage", 1, 0),
    active: skill("e-arbiter-active", "\u041A\u0430\u0440\u0430", "damage", 1.8, 50),
    active2: skill("e-arbiter-active2", "\u0427\u0438\u0441\u0442\u043A\u0430", "damageAll", 1, 75)
  },
  "e-makima": {
    id: "e-makima",
    name: "\u041C\u0430\u043A\u0438\u043C\u0430, \u0445\u043E\u0437\u044F\u0439\u043A\u0430 \u0446\u0435\u043F\u0435\u0439",
    kind: "boss",
    stats: { hp: 9000, atk: 185, def: 95, spd: 110, crit: 10, res: 25 },
    basic: skill("e-makima-basic", "\u041F\u0440\u0438\u043A\u0430\u0437", "damage", 1, 0),
    active: skill("e-makima-active", "\u0426\u0435\u043F\u0438 \u043A\u043E\u043D\u0442\u0440\u043E\u043B\u044F", "charm", 0, 75),
    active2: skill("e-makima-active2", "\u0412\u043E\u043B\u044F \u0445\u043E\u0437\u044F\u0439\u043A\u0438", "damage", 2.6, 50),
    active3: skill("e-makima-active3", "\u041A\u043E\u043D\u0435\u0446 \u0438\u0433\u0440\u044B", "damageAll", 1.4, 50),
    phase3At: 0.25
  }
};
function enemySpecsFromIds(ids, statMul = 1) {
  const specs = [];
  for (const id of ids) {
    const def = ENEMY_DEFS[id];
    if (!def)
      throw new Error(`\u0412\u0440\u0430\u0433 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D: ${id}`);
    const stats = statMul === 1 ? def.stats : {
      ...def.stats,
      hp: Math.round(def.stats.hp * statMul),
      atk: Math.round(def.stats.atk * statMul),
      def: Math.round(def.stats.def * statMul)
    };
    specs.push({
      uid: id,
      name: def.name,
      side: "enemy",
      kind: def.kind,
      stats,
      basic: def.basic,
      active: def.active,
      active2: def.active2,
      active3: def.active3,
      phase3At: def.phase3At
    });
  }
  return specs;
}

// content/tower.ts
var TOWER_PREFIX = "tower-";
var POOLS = [
  ["e-shadow", "e-whisper", "e-echo", "e-moth", "e-lantern"],
  ["e-shinobi", "e-kitsune", "e-oni", "e-miko"],
  ["e-runner", "e-hound", "e-brute", "e-doll"],
  ["e-shade", "e-chain", "e-vessel", "e-ghost"],
  ["e-shade", "e-ghost", "e-brute", "e-vessel", "e-chain"]
];
var ELITES = {
  5: ["e-kage", "e-shinobi"],
  15: ["e-returner", "e-brute"],
  25: ["e-arbiter", "e-shade"],
  35: ["e-arbiter", "e-ghost"],
  45: ["e-arbiter", "e-vessel"]
};
var BOSSES = {
  10: "e-priestess",
  20: "e-caesar",
  30: "e-priestess",
  40: "e-caesar",
  50: "e-makima"
};
function towerFloor(floor) {
  if (!Number.isInteger(floor) || floor < 1 || floor > TOWER_FLOORS)
    return;
  let enemyIds;
  let title;
  if (BOSSES[floor]) {
    enemyIds = [BOSSES[floor]];
    title = `\u0411\u043E\u0441\u0441 \u0431\u0430\u0448\u043D\u0438: \u044D\u0442\u0430\u0436 ${floor}`;
  } else if (ELITES[floor]) {
    enemyIds = ELITES[floor];
    title = `\u042D\u043B\u0438\u0442\u0430 \u0431\u0430\u0448\u043D\u0438: \u044D\u0442\u0430\u0436 ${floor}`;
  } else {
    const tier = Math.min(POOLS.length - 1, Math.floor((floor - 1) / 9));
    const pool = POOLS[tier];
    const count = floor % 3 === 0 ? 3 : 2;
    enemyIds = Array.from({ length: count }, (_, i) => pool[(floor + i) % pool.length]);
    title = `\u042D\u0442\u0430\u0436 ${floor}`;
  }
  return {
    id: `${TOWER_PREFIX}${floor}`,
    floor,
    title,
    enemyIds,
    statMul: towerStatMul(floor),
    reward: towerFloorReward(floor),
    checkpointBonus: towerCheckpointBonus(floor)
  };
}
function getTowerStage(stageId) {
  if (!stageId.startsWith(TOWER_PREFIX))
    return;
  const n = Number(stageId.slice(TOWER_PREFIX.length));
  return towerFloor(n);
}
function towerFloors() {
  const list = [];
  for (let f = 1;f <= TOWER_FLOORS; f++)
    list.push(towerFloor(f));
  return list;
}
function towerEnemySpecs(def) {
  return enemySpecsFromIds(def.enemyIds, def.statMul);
}

// content/chapters.ts
function stage(chapter, index, title, enemyIds) {
  return {
    id: `ch${chapter}-${index}`,
    chapter,
    index,
    title,
    enemyIds,
    reward: CHAPTER_REWARDS[chapter][index - 1]
  };
}
var CHAPTERS = [
  {
    id: "ch1",
    title: "\u0413\u043B\u0430\u0432\u0430 1. \u041D\u043E\u0447\u044C, \u043A\u043E\u0442\u043E\u0440\u0430\u044F \u0441\u043C\u043E\u0442\u0440\u0438\u0442",
    stages: [
      { id: "ch1-1", chapter: 1, index: 1, title: "\u041F\u0435\u0440\u0432\u044B\u0435 \u0442\u0435\u043D\u0438", enemyIds: ["e-shadow", "e-whisper"], reward: 50 },
      { id: "ch1-2", chapter: 1, index: 2, title: "\u0428\u0451\u043F\u043E\u0442\u044B \u0432 \u043F\u043E\u0434\u0432\u043E\u0440\u043E\u0442\u043D\u044F\u0445", enemyIds: ["e-echo", "e-moth", "e-whisper"], reward: 60 },
      { id: "ch1-3", chapter: 1, index: 3, title: "\u0421\u0442\u0440\u0430\u0436 \u0432\u0438\u0442\u0440\u0430\u0436\u0430", enemyIds: ["e-bulwark", "e-shadow", "e-echo"], reward: 70 },
      { id: "ch1-4", chapter: 1, index: 4, title: "\u0425\u043E\u0440 \u0431\u0435\u0437 \u0433\u043E\u043B\u043E\u0441\u0430", enemyIds: ["e-choir", "e-moth", "e-lantern"], reward: 80 },
      { id: "ch1-5", chapter: 1, index: 5, title: "\u042D\u043B\u0438\u0442\u043D\u044B\u0439 \u0441\u0438\u043B\u0443\u044D\u0442", enemyIds: ["e-faceless", "e-ash", "e-lantern"], reward: 90 },
      { id: "ch1-6", chapter: 1, index: 6, title: "\u0413\u043E\u0441\u0442\u044C \u0431\u0435\u0437 \u043B\u0438\u0446\u0430", enemyIds: ["e-guest"], reward: 150 }
    ]
  },
  {
    id: "ch2",
    title: "\u0413\u043B\u0430\u0432\u0430 2. \u0413\u043E\u0440\u043E\u0434 \u0444\u043E\u043D\u0430\u0440\u0435\u0439",
    stages: [
      stage(2, 1, "\u041E\u0433\u043D\u0438 \u043D\u0430 \u0432\u043E\u0434\u0435", ["e-shinobi", "e-kitsune"]),
      stage(2, 2, "\u041D\u043E\u0447\u043D\u043E\u0439 \u0440\u044B\u043D\u043E\u043A", ["e-shinobi", "e-oni", "e-kitsune"]),
      stage(2, 3, "\u041C\u043E\u043B\u0438\u0442\u0432\u0430 \u0432 \u0445\u0440\u0430\u043C\u0435", ["e-miko", "e-shinobi", "e-kitsune"]),
      stage(2, 4, "\u041E\u043D\u0438 \u0443 \u0432\u043E\u0440\u043E\u0442", ["e-oni", "e-kitsune", "e-miko"]),
      stage(2, 5, "\u041A\u0443\u043A\u043E\u043B\u044C\u043D\u044B\u0439 \u043C\u0435\u0447\u043D\u0438\u043A", ["e-kage", "e-shinobi", "e-miko"]),
      stage(2, 6, "\u041A\u0443\u043A\u043E\u043B\u044C\u043D\u0430\u044F \u0436\u0440\u0438\u0446\u0430", ["e-priestess"])
    ]
  },
  {
    id: "ch3",
    title: "\u0413\u043B\u0430\u0432\u0430 3. \u041F\u0443\u0441\u0442\u043E\u0448\u0438 \u0417\u0435\u0442",
    stages: [
      stage(3, 1, "\u041F\u044B\u043B\u044C\u043D\u044B\u0439 \u0442\u0440\u0430\u043A\u0442", ["e-runner", "e-hound"]),
      stage(3, 2, "\u0417\u0430\u0441\u0430\u0434\u0430 \u0443 \u043C\u043E\u0441\u0442\u0430", ["e-hound", "e-brute", "e-runner"]),
      stage(3, 3, "\u041C\u0430\u0441\u0442\u0435\u0440\u0441\u043A\u0430\u044F \u043A\u0443\u043A\u043E\u043B", ["e-doll", "e-runner", "e-brute"]),
      stage(3, 4, "\u041F\u0435\u0440\u0435\u043A\u0440\u0451\u0441\u0442\u043E\u043A", ["e-runner", "e-hound", "e-doll"]),
      stage(3, 5, "\u0412\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u0435\u0446", ["e-returner", "e-brute", "e-doll"]),
      stage(3, 6, "\u0426\u0435\u0437\u0430\u0440\u044C \u043F\u0443\u0441\u0442\u043E\u0448\u0435\u0439", ["e-caesar"])
    ]
  },
  {
    id: "ch4",
    title: "\u0413\u043B\u0430\u0432\u0430 4. \u0411\u0435\u0437\u0434\u043D\u0430 \u043F\u0430\u043C\u044F\u0442\u0438",
    stages: [
      stage(4, 1, "\u041A\u0440\u0430\u0439 \u043F\u0430\u043C\u044F\u0442\u0438", ["e-shade", "e-chain"]),
      stage(4, 2, "\u0426\u0435\u043F\u0438 \u043D\u0430 \u0434\u043D\u0435", ["e-chain", "e-ghost", "e-shade"]),
      stage(4, 3, "\u0421\u043E\u0441\u0443\u0434\u044B", ["e-vessel", "e-shade", "e-ghost"]),
      stage(4, 4, "\u0425\u043E\u0440 \u0431\u0435\u0437\u0434\u043D\u044B", ["e-ghost", "e-chain", "e-vessel"]),
      stage(4, 5, "\u0410\u0440\u0431\u0438\u0442\u0440 \u0431\u0435\u0437\u0434\u043D\u044B", ["e-arbiter", "e-shade", "e-vessel"]),
      stage(4, 6, "\u041C\u0430\u043A\u0438\u043C\u0430, \u0445\u043E\u0437\u044F\u0439\u043A\u0430 \u0446\u0435\u043F\u0435\u0439", ["e-makima"])
    ]
  }
];
function getStage(stageId) {
  for (const ch of CHAPTERS) {
    const stage = ch.stages.find((s) => s.id === stageId);
    if (stage)
      return stage;
  }
  const t = getTowerStage(stageId);
  if (t) {
    return { id: t.id, chapter: 4, index: t.floor, title: t.title, enemyIds: t.enemyIds, reward: t.reward };
  }
  return;
}
function enemySpecsFor(stage, statMul = 1) {
  return enemySpecsFromIds(stage.enemyIds, statMul);
}

// server/battle-engine.ts
class BattleRuleError extends Error {
}
var START_ENERGY = 50;
var ENERGY_PER_TURN = 25;
var MAX_ENERGY = 100;
var CRIT_MULT = 1.75;
var BUFF_MULT = 1.25;
var RES_DIVISOR = 200;
function rngNext(state) {
  let a = state.rngState + 1831565813 >>> 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  state.rngState = t >>> 0;
  return state.rngState / 4294967296;
}
var SYN_ROLE2_ATK = 0.08;
var SYN_ROLE3_ATK = 0.15;
var SYN_ROLE3_HP = 0.05;
var SYN_SERIES3_ATK = 0.1;
var SYN_TAGS2_HP = 0.05;
function synergyStatsMul(members) {
  let atk = 1;
  let hp = 1;
  const byRole = new Map;
  for (const m of members)
    byRole.set(m.role, (byRole.get(m.role) ?? 0) + 1);
  for (const n of byRole.values()) {
    if (n >= 3) {
      atk += SYN_ROLE3_ATK;
      hp += SYN_ROLE3_HP;
    } else if (n === 2) {
      atk += SYN_ROLE2_ATK;
    }
  }
  const bySeries = new Map;
  for (const m of members)
    bySeries.set(m.series, (bySeries.get(m.series) ?? 0) + 1);
  for (const n of bySeries.values()) {
    if (n >= 3)
      atk += SYN_SERIES3_ATK;
  }
  for (let i = 0;i < members.length; i++) {
    for (let j = i + 1;j < members.length; j++) {
      const shared = members[i].tags.filter((t) => members[j].tags.includes(t)).length;
      if (shared >= 2)
        hp += SYN_TAGS2_HP;
    }
  }
  return { atk, hp };
}
function startBattle(cfg) {
  const syn = cfg.synergy ?? { atk: 1, hp: 1 };
  const scaled = (stats, side) => {
    if (side !== "team")
      return stats;
    return {
      ...stats,
      hp: Math.round(stats.hp * syn.hp),
      atk: Math.round(stats.atk * syn.atk)
    };
  };
  const all = [...cfg.team, ...cfg.enemies].map((u) => u.side === "team" ? { ...u, stats: scaled(u.stats, "team") } : u);
  const specs = {};
  for (const spec of all)
    specs[spec.uid] = spec;
  const units = all.map((u) => ({
    uid: u.uid,
    side: u.side,
    kind: u.kind,
    name: u.name,
    maxHp: u.stats.hp,
    hp: u.stats.hp,
    energy: START_ENERGY,
    shield: 0,
    tauntTurns: 0,
    atkBuffTurns: 0,
    alive: true,
    phase: 1,
    stunTurns: 0,
    charmTurns: 0
  }));
  const order = [...all].sort((a, b) => b.stats.spd - a.stats.spd || (a.side === "team" ? -1 : 1) - (b.side === "team" ? -1 : 1) || (a.uid < b.uid ? -1 : 1)).map((u) => u.uid);
  return {
    seed: cfg.seed,
    rngState: cfg.seed >>> 0,
    turn: 0,
    units,
    specs,
    order,
    cursor: 0,
    status: "active"
  };
}
function unitOf(state, uid) {
  const u = state.units.find((x) => x.uid === uid);
  if (!u)
    throw new BattleRuleError("\u042E\u043D\u0438\u0442 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  return u;
}
function effectiveAtk(actor, spec) {
  return Math.round(spec.stats.atk * (actor.atkBuffTurns > 0 ? BUFF_MULT : 1));
}
function pickFoeTarget(state, actor) {
  const foes = state.units.filter((u) => u.side !== actor.side && u.alive);
  if (foes.length === 0)
    throw new BattleRuleError("\u041D\u0435\u0442 \u0436\u0438\u0432\u044B\u0445 \u0446\u0435\u043B\u0435\u0439");
  const taunter = foes.find((u) => u.tauntTurns > 0);
  if (taunter)
    return taunter;
  return [...foes].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
}
function resolveSkill(state, actor, spec, skill, target, events, isAbility) {
  const needEnemy = skill.kind === "damage" || skill.kind === "taunt" || skill.kind === "stun" || skill.kind === "charm";
  if (needEnemy && target.side === actor.side)
    throw new BattleRuleError("\u042D\u0442\u0430 \u0441\u043F\u043E\u0441\u043E\u0431\u043D\u043E\u0441\u0442\u044C \u0431\u044C\u0451\u0442 \u043F\u043E \u0432\u0440\u0430\u0433\u0443");
  if (!needEnemy && target.side !== actor.side)
    throw new BattleRuleError("\u042D\u0442\u0430 \u0441\u043F\u043E\u0441\u043E\u0431\u043D\u043E\u0441\u0442\u044C \u2014 \u0434\u043B\u044F \u0441\u043E\u044E\u0437\u043D\u0438\u043A\u0430");
  switch (skill.kind) {
    case "damage": {
      const { amount, crit } = calcDamage(state, effectiveAtk(actor, spec), spec.stats.crit, target, skill.power, isAbility);
      applyDamage(state, target, amount, crit, events);
      break;
    }
    case "heal": {
      const amount = Math.round(effectiveAtk(actor, spec) * skill.power);
      const healed = Math.min(amount, target.maxHp - target.hp);
      target.hp += healed;
      events.push({ t: "heal", uid: actor.uid, target: target.uid, amount: healed, text: `${actor.name} \u043B\u0435\u0447\u0438\u0442 ${target.name} \u043D\u0430 ${healed}` });
      break;
    }
    case "shield": {
      const amount = Math.round(effectiveAtk(actor, spec) * skill.power * 1.2);
      target.shield += amount;
      events.push({ t: "shield", uid: actor.uid, target: target.uid, amount, text: `${actor.name} \u0441\u0442\u0430\u0432\u0438\u0442 \u0449\u0438\u0442 ${amount} \u043D\u0430 ${target.name}` });
      break;
    }
    case "taunt": {
      target.tauntTurns = 2;
      events.push({ t: "taunt", uid: actor.uid, target: target.uid, text: `${actor.name} \u043F\u0440\u043E\u0432\u043E\u0446\u0438\u0440\u0443\u0435\u0442 ${target.name}` });
      break;
    }
    case "buff": {
      target.atkBuffTurns = 2;
      events.push({ t: "buff", uid: actor.uid, target: target.uid, amount: 25, text: `${actor.name} \u0443\u0441\u0438\u043B\u0438\u0432\u0430\u0435\u0442 ${target.name} (+25% \u0430\u0442\u0430\u043A\u0438)` });
      break;
    }
    case "stun": {
      target.stunTurns = 1;
      events.push({ t: "stun", uid: actor.uid, target: target.uid, text: `${actor.name} \u043E\u0433\u043B\u0443\u0448\u0430\u0435\u0442 ${target.name}` });
      break;
    }
    case "charm": {
      target.charmTurns = 1;
      events.push({ t: "charm", uid: actor.uid, target: target.uid, text: `${actor.name} \u0431\u0435\u0440\u0451\u0442 \u043F\u043E\u0434 \u043A\u043E\u043D\u0442\u0440\u043E\u043B\u044C ${target.name}` });
      break;
    }
    case "damageAll": {
      const foes = state.units.filter((u) => u.side !== actor.side && u.alive);
      for (const foe of foes) {
        const { amount, crit } = calcDamage(state, effectiveAtk(actor, spec), spec.stats.crit, foe, skill.power, isAbility);
        applyDamage(state, foe, amount, crit, events);
      }
      break;
    }
    case "healAll": {
      const allies = state.units.filter((u) => u.side === actor.side && u.alive);
      for (const ally of allies) {
        const amount = Math.round(effectiveAtk(actor, spec) * skill.power);
        const healed = Math.min(amount, ally.maxHp - ally.hp);
        ally.hp += healed;
        events.push({ t: "heal", uid: actor.uid, target: ally.uid, amount: healed, text: `${actor.name} \u043B\u0435\u0447\u0438\u0442 ${ally.name} \u043D\u0430 ${healed}` });
      }
      break;
    }
  }
}
function calcDamage(state, atk, critChance, target, power, isAbility) {
  const targetSpec = state.specs[target.uid];
  let amount = Math.max(1, Math.round(atk * power * 100 / (100 + targetSpec.stats.def)));
  if (isAbility)
    amount = Math.max(1, Math.round(amount * (1 - targetSpec.stats.res / RES_DIVISOR)));
  let crit = false;
  if (rngNext(state) * 100 < critChance) {
    amount = Math.round(amount * CRIT_MULT);
    crit = true;
  }
  return { amount, crit };
}
function applyDamage(state, target, amount, crit, events) {
  let rest = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, rest);
    target.shield -= absorbed;
    rest -= absorbed;
    events.push({ t: "shield", target: target.uid, amount: -absorbed, text: `\u0429\u0438\u0442 ${target.name} \u043F\u043E\u0433\u043B\u043E\u0449\u0430\u0435\u0442 ${absorbed}` });
  }
  if (rest > 0) {
    target.hp = Math.max(0, target.hp - rest);
    events.push({ t: "damage", target: target.uid, amount: rest, crit, text: `${target.name} \u043F\u043E\u043B\u0443\u0447\u0430\u0435\u0442 ${rest}` });
  }
  if (target.hp === 0 && target.alive) {
    target.alive = false;
    events.push({ t: "death", target: target.uid, text: `${target.name} \u0443\u0445\u043E\u0434\u0438\u0442 \u0432 \u0442\u0435\u043C\u043D\u043E\u0442\u0443` });
  }
}
function endOfTurn(state, actor, events) {
  state.turn += 1;
  actor.energy = Math.min(MAX_ENERGY, actor.energy + ENERGY_PER_TURN);
  if (actor.tauntTurns > 0)
    actor.tauntTurns -= 1;
  if (actor.atkBuffTurns > 0)
    actor.atkBuffTurns -= 1;
  for (const u of state.units) {
    if (u.kind !== "boss" || !u.alive)
      continue;
    if (u.phase === 1 && u.hp <= u.maxHp / 2) {
      u.phase = 2;
      events.push({ t: "phase", uid: u.uid, text: `${u.name} \u043F\u0435\u0440\u0435\u0445\u043E\u0434\u0438\u0442 \u0432\u043E \u0432\u0442\u043E\u0440\u0443\u044E \u0444\u0430\u0437\u0443` });
    }
    const spec = state.specs[u.uid];
    if (u.phase === 2 && spec?.active3 && u.hp <= u.maxHp * (spec.phase3At ?? 0.25)) {
      u.phase = 3;
      events.push({ t: "phase", uid: u.uid, text: `${u.name} \u043F\u0435\u0440\u0435\u0445\u043E\u0434\u0438\u0442 \u0432 \u0442\u0440\u0435\u0442\u044C\u044E \u0444\u0430\u0437\u0443` });
    }
  }
  const enemiesAlive = state.units.some((u) => u.side === "enemy" && u.alive);
  const teamAlive = state.units.some((u) => u.side === "team" && u.alive);
  if (!enemiesAlive) {
    state.status = "win";
    events.push({ t: "end", text: "\u041F\u043E\u0431\u0435\u0434\u0430" });
  } else if (!teamAlive) {
    state.status = "lose";
    events.push({ t: "end", text: "\u041F\u043E\u0440\u0430\u0436\u0435\u043D\u0438\u0435" });
  }
  advanceCursor(state);
}
function advanceCursor(state) {
  if (state.status !== "active")
    return;
  for (let i = 0;i < state.order.length; i++) {
    const next = (state.cursor + 1 + i) % state.order.length;
    if (unitOf(state, state.order[next]).alive) {
      state.cursor = next;
      return;
    }
  }
}
function enemyTurn(state, events) {
  const actor = unitOf(state, state.order[state.cursor]);
  const spec = state.specs[actor.uid];
  if ((actor.stunTurns ?? 0) > 0 || (actor.charmTurns ?? 0) > 0) {
    if ((actor.stunTurns ?? 0) > 0)
      actor.stunTurns -= 1;
    if ((actor.charmTurns ?? 0) > 0)
      actor.charmTurns -= 1;
    events.push({ t: "stun", uid: actor.uid, text: `${actor.name} \u043F\u0440\u043E\u043F\u0443\u0441\u043A\u0430\u0435\u0442 \u0445\u043E\u0434` });
    endOfTurn(state, actor, events);
    return;
  }
  if (actor.phase === 1 && actor.kind !== "boss" && spec.active2) {
    if (actor.energy >= spec.active2.cost) {
      actor.energy -= spec.active2.cost;
      resolveSkill(state, actor, spec, spec.active2, pickFoeTarget(state, actor), events, true);
    } else {
      resolveSkill(state, actor, spec, spec.basic, pickFoeTarget(state, actor), events, false);
    }
    endOfTurn(state, actor, events);
    return;
  }
  const skill = actor.phase >= 3 && spec.active3 ? spec.active3 : actor.phase === 2 && spec.active2 ? spec.active2 : spec.active;
  if (skill.kind === "heal" && actor.energy >= skill.cost) {
    const injured = state.units.filter((u) => u.side === actor.side && u.alive && u.hp < u.maxHp * 0.6).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (injured) {
      resolveSkill(state, actor, spec, skill, injured, events, true);
      endOfTurn(state, actor, events);
      return;
    }
  }
  if (skill.kind === "healAll" && actor.energy >= skill.cost) {
    const injured = state.units.some((u) => u.side === actor.side && u.alive && u.hp < u.maxHp * 0.6);
    if (injured) {
      actor.energy -= skill.cost;
      resolveSkill(state, actor, spec, skill, actor, events, true);
      endOfTurn(state, actor, events);
      return;
    }
  }
  if (skill.kind === "damageAll" && actor.energy >= skill.cost) {
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, actor, events, true);
    endOfTurn(state, actor, events);
    return;
  }
  if (skill.kind === "charm" && actor.energy >= skill.cost) {
    const foes = state.units.filter((u) => u.side !== actor.side && u.alive).sort((a, b) => a.uid < b.uid ? -1 : 1);
    if (foes.length > 0) {
      const target = foes[Math.floor(rngNext(state) * foes.length)];
      actor.energy -= skill.cost;
      resolveSkill(state, actor, spec, skill, target, events, true);
      endOfTurn(state, actor, events);
      return;
    }
  }
  if (skill.kind === "stun" && actor.energy >= skill.cost) {
    const target = pickFoeTarget(state, actor);
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, target, events, true);
    endOfTurn(state, actor, events);
    return;
  }
  const target = pickFoeTarget(state, actor);
  if (actor.energy >= skill.cost && skill.kind === "damage") {
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, target, events, true);
  } else {
    resolveSkill(state, actor, spec, spec.basic, target, events, false);
  }
  endOfTurn(state, actor, events);
}
function applyAction(state, action) {
  if (state.status !== "active")
    throw new BattleRuleError("\u0411\u043E\u0439 \u0443\u0436\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D");
  const events = [];
  const actorUid = state.order[state.cursor];
  const actor = unitOf(state, actorUid);
  if (actor.side === "enemy") {
    enemyTurn(state, events);
    return { state, events };
  }
  if ((actor.stunTurns ?? 0) > 0 || (actor.charmTurns ?? 0) > 0) {
    if ((actor.stunTurns ?? 0) > 0)
      actor.stunTurns -= 1;
    if ((actor.charmTurns ?? 0) > 0)
      actor.charmTurns -= 1;
    events.push({ t: "charm", uid: actorUid, text: `${actor.name} \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u0434\u0435\u0439\u0441\u0442\u0432\u043E\u0432\u0430\u0442\u044C` });
    endOfTurn(state, actor, events);
    return { state, events };
  }
  const claimed = state.order[action.unitIdx];
  if (claimed !== actorUid)
    throw new BattleRuleError("\u0421\u0435\u0439\u0447\u0430\u0441 \u0445\u043E\u0434 \u0434\u0440\u0443\u0433\u043E\u0433\u043E \u044E\u043D\u0438\u0442\u0430");
  const targetUid = state.order[action.targetIdx];
  if (!targetUid)
    throw new BattleRuleError("\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0446\u0435\u043B\u044C");
  const target = unitOf(state, targetUid);
  if (!target.alive)
    throw new BattleRuleError("\u0426\u0435\u043B\u044C \u043C\u0435\u0440\u0442\u0432\u0430");
  const spec = state.specs[actorUid];
  if (action.type === "ability") {
    const skill = actor.phase === 2 && spec.active2 ? spec.active2 : spec.active;
    if (actor.energy < skill.cost)
      throw new BattleRuleError("\u041D\u0435 \u0445\u0432\u0430\u0442\u0430\u0435\u0442 \u044D\u043D\u0435\u0440\u0433\u0438\u0438");
    actor.energy -= skill.cost;
    resolveSkill(state, actor, spec, skill, target, events, true);
  } else {
    resolveSkill(state, actor, spec, spec.basic, target, events, false);
  }
  endOfTurn(state, actor, events);
  return { state, events };
}

// server/progression.ts
async function addBattleXp(store, playerId, instanceIds, chapter) {
  const gain = xpPerWin(chapter);
  for (const instanceId of instanceIds) {
    const inst = await store.get("SELECT card_id FROM instances WHERE id = ?1 AND player_id = ?2", instanceId, playerId);
    if (!inst)
      continue;
    const row = await store.get("SELECT level, xp FROM card_progress WHERE instance_id = ?1", instanceId);
    let level = row?.level ?? 1;
    let xp = (row?.xp ?? 0) + gain;
    while (level < MAX_LEVEL && xp >= xpForLevel(level)) {
      xp -= xpForLevel(level);
      level += 1;
    }
    if (level >= MAX_LEVEL)
      xp = 0;
    await store.run(`INSERT INTO card_progress (player_id, instance_id, card_id, level, xp) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(instance_id) DO UPDATE SET level = excluded.level, xp = excluded.xp`, playerId, instanceId, inst.card_id, level, xp);
  }
}
async function rankOf(store, playerId, cardId) {
  const row = await store.get(`SELECT cp.rank AS rank FROM card_ranks cp
     WHERE cp.player_id = ?1 AND cp.card_id = ?2`, playerId, cardId);
  return row?.rank ?? 1;
}
async function mergeCard(store, playerId, cardId) {
  const rank = await rankOf(store, playerId, cardId);
  if (rank >= MAX_RANK)
    throw new ApiError(400, "\u041C\u0430\u043A\u0441\u0438\u043C\u0430\u043B\u044C\u043D\u044B\u0439 \u0440\u0430\u043D\u0433 \u2014 \u043F\u044F\u0442\u044C \u0437\u0432\u0451\u0437\u0434");
  const need = COPIES_FOR_RANK[rank + 1];
  if (!need)
    throw new ApiError(400, "\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u0440\u0430\u043D\u0433");
  const rows = await store.all("SELECT id, manifested FROM instances WHERE player_id = ?1 AND card_id = ?2 ORDER BY acquired_at ASC", playerId, cardId);
  if (rows.length === 0)
    throw new ApiError(404, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  if (rows.length < need) {
    throw new ApiError(400, `\u041D\u0443\u0436\u043D\u043E ${need} \u043A\u043E\u043F\u0438\u0439, \u0435\u0441\u0442\u044C ${rows.length}`);
  }
  const keeper = rows[0];
  const candidates = rows.slice(1).sort((a, b) => Number(a.manifested) - Number(b.manifested));
  const spare = candidates.slice(0, need - 1);
  const keepId = keeper.id;
  for (const s of spare) {
    await store.run("DELETE FROM card_progress WHERE instance_id = ?1", s.id);
    await store.run("DELETE FROM instances WHERE id = ?1", s.id);
  }
  await store.run(`INSERT INTO card_ranks (player_id, card_id, rank) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id, card_id) DO UPDATE SET rank = excluded.rank`, playerId, cardId, rank + 1);
  return { cardId, rank: rank + 1, consumed: spare.map((s) => s.id), keptId: keepId };
}
async function progressListView(store, playerId) {
  const instances = await store.all("SELECT id, card_id, acquired_at FROM instances WHERE player_id = ?1 ORDER BY acquired_at ASC", playerId);
  const progRows = await store.all("SELECT instance_id, level, xp FROM card_progress WHERE player_id = ?1", playerId);
  const prog = new Map(progRows.map((r) => [r.instance_id, r]));
  const rankRows = await store.all("SELECT card_id, rank FROM card_ranks WHERE player_id = ?1", playerId);
  const ranks = new Map(rankRows.map((r) => [r.card_id, r.rank]));
  const copies = new Map;
  for (const inst of instances)
    copies.set(inst.card_id, (copies.get(inst.card_id) ?? 0) + 1);
  const entries = [];
  for (const inst of instances) {
    const p = prog.get(inst.id);
    const level = p?.level ?? 1;
    const rank = ranks.get(inst.card_id) ?? 1;
    entries.push({
      cardId: inst.card_id,
      instanceId: inst.id,
      level,
      xp: p?.xp ?? 0,
      xpNext: level < MAX_LEVEL ? xpForLevel(level) : null,
      rank,
      copies: copies.get(inst.card_id) ?? 0,
      copiesForNextRank: rank < MAX_RANK ? COPIES_FOR_RANK[rank + 1] : null
    });
  }
  return { cards: entries };
}

// server/achievements.ts
async function bump(store, playerId, metric, add = 1) {
  await store.run(`INSERT INTO achievement_counters (player_id, metric, value) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id, metric) DO UPDATE SET value = value + excluded.value`, playerId, metric, add);
}
async function setMax(store, playerId, metric, value) {
  await store.run(`INSERT INTO achievement_counters (player_id, metric, value) VALUES (?1, ?2, ?3)
     ON CONFLICT(player_id, metric) DO UPDATE SET value = MAX(value, excluded.value)`, playerId, metric, value);
}
async function refreshSnapshot(store, playerId) {
  const maxRank = await store.get("SELECT COALESCE(MAX(rank), 1) AS v FROM card_ranks WHERE player_id = ?1", playerId);
  if (maxRank)
    await setMax(store, playerId, "maxRank", maxRank.v);
  const maxLevel = await store.get("SELECT COUNT(*) AS v FROM card_progress WHERE player_id = ?1 AND level >= 10", playerId);
  if (maxLevel)
    await setMax(store, playerId, "maxLevel", maxLevel.v);
  const stages = await store.get("SELECT COUNT(DISTINCT stage_id) AS v FROM battle_results WHERE player_id = ?1 AND win = 1", playerId);
  if (stages)
    await setMax(store, playerId, "stagesDone", stages.v);
  const series = await store.get(`SELECT COUNT(DISTINCT h.series) AS v FROM album a
     JOIN cards_meta c ON c.id = a.card_id JOIN heroines_meta h ON h.id = c.heroine
     WHERE a.player_id = ?1`, playerId);
  if (series)
    await setMax(store, playerId, "seriesOwned", series.v);
}
async function achievementEvent(store, playerId, kind) {
  if (kind === "win")
    await bump(store, playerId, "wins");
  if (kind === "merge")
    await bump(store, playerId, "merges");
  await refreshSnapshot(store, playerId);
}
async function achievementsView(store, playerId) {
  await refreshSnapshot(store, playerId);
  const counters = await store.all("SELECT metric, value FROM achievement_counters WHERE player_id = ?1", playerId);
  const values = new Map(counters.map((c) => [c.metric, c.value]));
  const claims = await store.all("SELECT achievement_id FROM achievement_claims WHERE player_id = ?1", playerId);
  const claimed = new Set(claims.map((c) => c.achievement_id));
  const list = ACHIEVEMENTS.map((def) => ({
    id: def.id,
    title: def.title,
    metric: def.metric,
    goal: def.goal,
    progress: Math.min(values.get(def.metric) ?? 0, def.goal),
    claimed: claimed.has(def.id),
    sparks: def.sparks
  }));
  return { list, done: list.filter((a) => a.claimed).length };
}
async function claimAchievement(store, playerId, id) {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def)
    throw new ApiError404;
  const view = await achievementsView(store, playerId);
  const state = view.list.find((a) => a.id === id);
  if (state.claimed)
    throw new ApiError409;
  if (state.progress < def.goal)
    throw new ApiError400;
  await store.run("INSERT INTO achievement_claims (player_id, achievement_id, at) VALUES (?1, ?2, ?3)", playerId, id, Date.now());
  await addSparks(store, playerId, def.sparks, "achievement", id);
  const fresh = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  return { id, sparks: def.sparks, totalSparks: fresh?.sparks ?? 0 };
}

class ApiError404 extends Error {
  status = 404;
  constructor() {
    super("\u0414\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  }
}

class ApiError409 extends Error {
  status = 409;
  constructor() {
    super("\u041D\u0430\u0433\u0440\u0430\u0434\u0430 \u0443\u0436\u0435 \u0437\u0430\u0431\u0440\u0430\u043D\u0430");
  }
}

class ApiError400 extends Error {
  status = 400;
  constructor() {
    super("\u0414\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u0435 \u0435\u0449\u0451 \u043D\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u043E");
  }
}

// content/trials.ts
var THEME_OF = {
  striker: "\u0420\u0435\u0430\u043A\u0446\u0438\u044F",
  sniper: "\u041F\u043E\u0438\u0441\u043A",
  guard: "\u041B\u043E\u0433\u0438\u043A\u0430",
  support: "\u041F\u0430\u043C\u044F\u0442\u044C",
  controller: "\u041B\u043E\u0433\u0438\u043A\u0430",
  summoner: "\u041F\u0430\u043C\u044F\u0442\u044C"
};
var TRIAL_HEROINES = [
  "raiden",
  "clorinde",
  "ellen",
  "ganyu",
  "dehya",
  "caesar",
  "sucrose",
  "arle",
  "makima",
  "fischl",
  "furina",
  "yae"
];
function stepsFor(theme) {
  return [
    { title: `${theme}: \u043F\u0435\u0440\u0432\u044B\u0439 \u0431\u043E\u0439`, metric: "wins", goal: 1, sparks: 50 },
    { title: `${theme}: \u0431\u0435\u0437 \u043F\u043E\u0442\u0435\u0440\u044C`, metric: "winsNoLoss", goal: 1, sparks: 75 },
    { title: `${theme}: \u043D\u0430\u0434 \u0431\u043E\u0441\u0441\u043E\u043C`, metric: "bossWins", goal: 1, sparks: 100 },
    { title: `${theme}: \u043D\u0430 \u0441\u043B\u043E\u0436\u043D\u043E\u043C`, metric: "winsHard", goal: 1, sparks: 150 },
    { title: `${theme}: \u0441\u0442\u0443\u043F\u0435\u043D\u0438 \u0431\u0430\u0448\u043D\u0438`, metric: "towerFloors", goal: 3, sparks: 250 }
  ];
}
var TRIALS = TRIAL_HEROINES.map((heroineId) => {
  const role = ROLE_OF[heroineId] ?? "striker";
  const theme = THEME_OF[role];
  const heroine = HEROINES.find((h) => h.id === heroineId);
  return {
    heroineId,
    name: heroine?.name ?? heroineId,
    role,
    theme,
    steps: stepsFor(theme)
  };
});
function getTrial(heroineId) {
  return TRIALS.find((t) => t.heroineId === heroineId);
}
var TRIAL_TOTAL_SPARKS = TRIALS[0].steps.reduce((sum, s) => sum + s.sparks, 0);

// server/trials.ts
async function rowsOf(store, playerId, heroineId) {
  return store.all("SELECT step, progress, claimed FROM trial_progress WHERE player_id = ?1 AND heroine_id = ?2 ORDER BY step", playerId, heroineId);
}
async function trialsView(store, playerId) {
  const trials = [];
  for (const trial of TRIALS) {
    const rows = await rowsOf(store, playerId, trial.heroineId);
    const byStep = new Map(rows.map((r) => [r.step, r]));
    const claimed = new Set(rows.filter((r) => r.claimed).map((r) => r.step));
    const steps = trial.steps.map((def, i) => {
      const step = i + 1;
      const row = byStep.get(step);
      const prevClaimed = step === 1 || claimed.has(step - 1);
      return {
        step,
        title: def.title,
        metric: def.metric,
        goal: def.goal,
        progress: Math.min(row?.progress ?? 0, def.goal),
        sparks: def.sparks,
        claimed: claimed.has(step),
        unlocked: prevClaimed
      };
    });
    trials.push({
      heroineId: trial.heroineId,
      name: trial.name,
      role: trial.role,
      theme: trial.theme,
      steps,
      done: claimed.size >= trial.steps.length
    });
  }
  return { trials, done: trials.filter((t) => t.done).length };
}
function metricMatches(metric, ctx) {
  switch (metric) {
    case "wins":
      return true;
    case "winsNoLoss":
      return ctx.noLoss;
    case "bossWins":
      return ctx.isBoss;
    case "winsHard":
      return ctx.difficulty !== "normal";
    case "towerFloors":
      return ctx.towerFloor > 0;
  }
}
async function trialEvent(store, playerId, ctx) {
  const heroines = new Set(ctx.cardIds.map((id) => id.replace(/-\d+$/, "")));
  for (const trial of TRIALS) {
    if (!heroines.has(trial.heroineId))
      continue;
    const rows = await rowsOf(store, playerId, trial.heroineId);
    const claimed = new Set(rows.filter((r) => r.claimed).map((r) => r.step));
    let step = 1;
    while (claimed.has(step))
      step += 1;
    if (step > trial.steps.length)
      continue;
    const def = trial.steps[step - 1];
    if (!metricMatches(def.metric, ctx))
      continue;
    const cur = rows.find((r) => r.step === step)?.progress ?? 0;
    if (cur >= def.goal)
      continue;
    const next = Math.min(def.goal, cur + 1);
    await store.run(`INSERT INTO trial_progress (player_id, heroine_id, step, progress, claimed) VALUES (?1, ?2, ?3, ?4, 0)
       ON CONFLICT(player_id, heroine_id, step) DO UPDATE SET progress = excluded.progress`, playerId, trial.heroineId, step, next);
  }
}
async function claimTrial(store, playerId, heroineId, step) {
  const trial = getTrial(heroineId);
  if (!trial)
    throw new ApiError(404, "\u0418\u0441\u043F\u044B\u0442\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  if (!Number.isInteger(step) || step < 1 || step > trial.steps.length) {
    throw new ApiError(400, "\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u0448\u0430\u0433 \u0438\u0441\u043F\u044B\u0442\u0430\u043D\u0438\u044F");
  }
  const rows = await rowsOf(store, playerId, heroineId);
  const claimed = new Set(rows.filter((r) => r.claimed).map((r) => r.step));
  if (claimed.has(step))
    throw new ApiError(409, "\u041D\u0430\u0433\u0440\u0430\u0434\u0430 \u0443\u0436\u0435 \u0437\u0430\u0431\u0440\u0430\u043D\u0430");
  if (step > 1 && !claimed.has(step - 1))
    throw new ApiError(400, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0437\u0430\u043A\u0440\u043E\u0439 \u043F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u0448\u0430\u0433");
  const def = trial.steps[step - 1];
  const progress = rows.find((r) => r.step === step)?.progress ?? 0;
  if (progress < def.goal)
    throw new ApiError(400, "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u0435\u0449\u0451 \u043D\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u043E");
  await store.run(`INSERT INTO trial_progress (player_id, heroine_id, step, progress, claimed) VALUES (?1, ?2, ?3, ?4, 1)
     ON CONFLICT(player_id, heroine_id, step) DO UPDATE SET claimed = 1`, playerId, heroineId, step, def.goal);
  await creditSparks(store, playerId, def.sparks, "trial", `${heroineId}:${step}`);
  const fresh = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  return { heroineId, step, sparks: def.sparks, totalSparks: fresh?.sparks ?? 0 };
}

// content/bonds.ts
var BOND_NEEDS = [1, 5, 12];
var BOND_REWARDS = [
  { sparks: 40, echo: 0 },
  { sparks: 60, echo: 1 },
  { sparks: 100, echo: 2 }
];
var BOND_CHAPTER_TITLES = ["\u041F\u0435\u0440\u0432\u044B\u0439 \u0432\u0435\u0447\u0435\u0440", "\u041C\u0435\u0436\u0434\u0443 \u0441\u0442\u0440\u043E\u043A", "\u041E\u0431\u0435\u0449\u0430\u043D\u0438\u0435"];
function chapter(index, msgs) {
  const r = BOND_REWARDS[index];
  return {
    title: `\u0413\u043B\u0430\u0432\u0430 ${index + 1} \xB7 ${BOND_CHAPTER_TITLES[index]}`,
    subtitle: ["\u041F\u043E\u0441\u043B\u0435 \u043F\u0435\u0440\u0432\u043E\u0433\u043E \u0441\u043E\u0432\u043C\u0435\u0441\u0442\u043D\u043E\u0433\u043E \u0431\u043E\u044F", "\u041A\u043E\u0433\u0434\u0430 \u0442\u044B \u0443\u0436\u0435 \u043D\u0435 \u0433\u043E\u0441\u0442\u044C", "\u0422\u043E, \u0447\u0442\u043E \u043D\u0435 \u0433\u043E\u0432\u043E\u0440\u044F\u0442 \u0432 \u0437\u0430\u043B\u0435"][index],
    needWins: BOND_NEEDS[index],
    sparks: r.sparks,
    echo: r.echo,
    messages: msgs.map(([from, text]) => ({ from, text }))
  };
}
var BOND_CHATS = {
  raiden: [
    chapter(0, [
      ["h", "\u0422\u044B \u0434\u0435\u0440\u0436\u0430\u043B \u0441\u0442\u0440\u043E\u0439, \u043A\u043E\u0433\u0434\u0430 \u0433\u0440\u043E\u043C \u0443\u0436\u0435 \u0441\u0442\u0438\u0445. \u042D\u0442\u043E \u0440\u0435\u0434\u043A\u043E\u0441\u0442\u044C."],
      ["me", "\u042F \u043F\u0440\u043E\u0441\u0442\u043E \u043D\u0435 \u0445\u043E\u0442\u0435\u043B \u043E\u0442\u0441\u0442\u0443\u043F\u0430\u0442\u044C."],
      ["h", "\u0425\u043E\u0440\u043E\u0448\u043E. \u041D\u0430\u043B\u0435\u0439 \u0447\u0430\u0439. \u0412 \u0431\u0443\u0440\u044E \u0432\u043A\u0443\u0441 \u0443 \u043D\u0435\u0433\u043E \u0434\u0440\u0443\u0433\u043E\u0439."]
    ]),
    chapter(1, [
      ["h", "\u0412\u0447\u0435\u0440\u0430 \u044F \u0441\u043D\u043E\u0432\u0430 \u0441\u0447\u0438\u0442\u0430\u043B\u0430 \u0432\u0441\u043F\u044B\u0448\u043A\u0438. \u041D\u0430 \u0447\u0435\u0442\u0432\u0451\u0440\u0442\u043E\u0439 \u0432\u0441\u043F\u043E\u043C\u043D\u0438\u043B\u0430 \u043E \u0442\u0435\u0431\u0435."],
      ["me", "\u0418 \u0447\u0442\u043E \u0437\u0430\u0433\u0430\u0434\u0430\u043B\u0430?"],
      ["h", "\u0412\u0435\u0447\u043D\u043E\u0441\u0442\u044C \u2014 \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0434\u043E\u043B\u0433\u0438\u0439 \u0441\u0440\u043E\u043A, \u0447\u0442\u043E\u0431\u044B \u0432\u0441\u0451 \u0440\u0435\u0448\u0430\u0442\u044C \u043E\u0434\u043D\u043E\u0439. \u0421\u0430\u0434\u0438\u0441\u044C \u0431\u043B\u0438\u0436\u0435."]
    ]),
    chapter(2, [
      ["h", "\u042F \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430, \u0447\u0442\u043E \u0432\u0441\u0451 \u043F\u0440\u043E\u0445\u043E\u0434\u0438\u0442. \u0422\u044B \u043F\u043E\u0447\u0435\u043C\u0443-\u0442\u043E \u043D\u0435\u0442."],
      ["me", "\u041C\u043E\u0436\u0435\u0442, \u044F \u0442\u043E\u0436\u0435 \u0443\u043F\u0440\u044F\u043C\u044B\u0439."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u043E\u0441\u0442\u0430\u0432\u0430\u0439\u0441\u044F. \u042D\u0442\u0443 \u043D\u043E\u0447\u044C \u044F \u043D\u0435 \u0445\u043E\u0447\u0443 \u043F\u0440\u043E\u0432\u043E\u0434\u0438\u0442\u044C \u043E\u0434\u043D\u0430."]
    ])
  ],
  yume: [
    chapter(0, [
      ["h", "\u0422\u044B \u0432\u0438\u0434\u0435\u043B, \u043A\u0430\u043A \u043C\u043E\u044F \u0442\u0435\u043D\u044C \u0441\u043D\u043E\u0432\u0430 \u0443\u0448\u043B\u0430 \u0432 \u043D\u043E\u043A\u0430\u0443\u0442?"],
      ["me", "\u0412\u0438\u0434\u0435\u043B. \u0422\u044B \u0431\u044B\u043B\u0430 \u0431\u044B\u0441\u0442\u0440\u0435\u0435."],
      ["h", "\u0414\u0430\u0432\u0430\u0439 \u0431\u0435\u0437 \u0437\u0440\u0438\u0442\u0435\u043B\u0435\u0439. \u0417\u0430\u0432\u0442\u0440\u0430 \u0432 \u043F\u043E\u043B\u043D\u043E\u0447\u044C, \u043D\u0430 \u0441\u0442\u0430\u0440\u043E\u043C \u0440\u0438\u043D\u0433\u0435."]
    ]),
    chapter(1, [
      ["h", "\u0422\u0435\u043D\u044C \u0437\u043D\u0430\u0435\u0442 \u043E\u0431\u043E \u043C\u043D\u0435 \u0432\u0441\u0451. \u041A\u0440\u043E\u043C\u0435 \u043E\u0434\u043D\u043E\u0433\u043E \u2014 \u043F\u043E\u0447\u0435\u043C\u0443 \u044F \u0436\u0434\u0443 \u0442\u0432\u043E\u0435\u0433\u043E \u0448\u0430\u0433\u0430."],
      ["me", "\u0418 \u043F\u043E\u0447\u0435\u043C\u0443 \u0436\u0435?"],
      ["h", "\u0415\u0441\u043B\u0438 \u0441\u043A\u0430\u0436\u0443, \u043F\u0435\u0440\u0435\u0441\u0442\u0430\u043D\u0435\u0442 \u0431\u044B\u0442\u044C \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043D\u043E. \u0411\u0438\u043D\u0442\u043E\u0432\u0430\u0442\u044C \u0440\u0443\u043A\u0438 \u043F\u043E\u043C\u043E\u0436\u0435\u0448\u044C?"]
    ]),
    chapter(2, [
      ["h", "\u042F \u0432\u0441\u0435\u0433\u0434\u0430 \u0431\u043E\u043A\u0441\u0438\u0440\u043E\u0432\u0430\u043B\u0430 \u0441 \u0442\u0435\u043D\u044C\u044E. \u0410 \u0442\u0435\u043F\u0435\u0440\u044C \u043E\u043D\u0430 \u0434\u0435\u0440\u0436\u0438\u0442 \u043C\u0435\u043D\u044F \u0437\u0430 \u0440\u0443\u043A\u0443."],
      ["me", "\u042D\u0442\u043E \u043F\u043B\u043E\u0445\u043E?"],
      ["h", "\u041D\u0435\u0442. \u041F\u0440\u043E\u0441\u0442\u043E \u043D\u0435 \u043E\u0442\u043F\u0443\u0441\u043A\u0430\u0439, \u043A\u043E\u0433\u0434\u0430 \u0433\u043E\u043D\u0433 \u0443\u0434\u0430\u0440\u0438\u0442 \u0432 \u0442\u0440\u0435\u0442\u0438\u0439 \u0440\u0430\u0437."]
    ])
  ],
  fischl: [
    chapter(0, [
      ["h", "\u0421\u043C\u0435\u0440\u0442\u043D\u044B\u0439! \u0422\u044B \u0441\u0440\u0430\u0436\u0430\u043B\u0441\u044F \u0434\u043E\u0441\u0442\u043E\u0439\u043D\u043E, \u0438 \u0435\u0451 \u0432\u044B\u0441\u043E\u0447\u0435\u0441\u0442\u0432\u043E \u044D\u0442\u043E \u0437\u0430\u043C\u0435\u0442\u0438\u043B\u0430."],
      ["me", "\u0414\u043B\u044F \u043F\u0440\u0438\u043D\u0446\u0435\u0441\u0441\u044B \u0432\u043E\u0440\u043E\u043D\u043E\u0432 \u2014 \u0447\u0442\u043E \u0443\u0433\u043E\u0434\u043D\u043E."],
      ["h", "\u0412\u043E\u0440\u043E\u043D \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0430\u0435\u0442: \u0442\u044B \u043F\u0440\u0438\u043D\u044F\u0442 \u0432 \u0441\u0432\u0438\u0442\u0443. \u0421\u0432\u0435\u0447\u0443 \u0437\u0430\u0436\u0433\u0438, \u0437\u0434\u0435\u0441\u044C \u0442\u0435\u043C\u043D\u043E."]
    ]),
    chapter(1, [
      ["h", "\u0412 \u0434\u0440\u0435\u0432\u043D\u0438\u0445 \u0445\u0440\u043E\u043D\u0438\u043A\u0430\u0445 \u0441\u043A\u0430\u0437\u0430\u043D\u043E, \u0447\u0442\u043E \u0432\u0435\u0440\u043D\u044B\u0439 \u0441\u043F\u0443\u0442\u043D\u0438\u043A \u0432\u0438\u0434\u0438\u0442 \u043F\u0440\u0438\u043D\u0446\u0435\u0441\u0441\u0443 \u0431\u0435\u0437 \u043A\u043E\u0440\u043E\u043D\u044B."],
      ["me", "\u0410 \u0447\u0442\u043E \u043E\u043D\u0430 \u0431\u0435\u0437 \u043A\u043E\u0440\u043E\u043D\u044B?"],
      ["h", "\u041E\u0431\u044B\u0447\u043D\u0430\u044F \u0434\u0435\u0432\u0443\u0448\u043A\u0430, \u043A\u043E\u0442\u043E\u0440\u043E\u0439 \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0447\u0438\u0442\u0430\u0442\u044C \u0432\u0441\u043B\u0443\u0445. \u0422\u043E\u043B\u044C\u043A\u043E \u0442\u0438\u0448\u0435, \u043B\u0430\u0434\u043D\u043E?"]
    ]),
    chapter(2, [
      ["h", "\u042F \u043F\u0440\u0438\u0434\u0443\u043C\u0430\u043B\u0430 \u0441\u043E\u0442\u043D\u044E \u0442\u0438\u0442\u0443\u043B\u043E\u0432, \u043D\u043E \u043D\u0438 \u043E\u0434\u0438\u043D \u043D\u0435 \u0437\u0432\u0443\u0447\u0438\u0442 \u043A\u0430\u043A \u0442\u0432\u043E\u0451 \u0438\u043C\u044F."],
      ["me", "\u041C\u043E\u0436\u0435\u0442, \u043F\u0440\u043E\u0441\u0442\u043E \u043F\u043E\u0437\u043E\u0432\u0438 \u043C\u0435\u043D\u044F \u043F\u043E \u0438\u043C\u0435\u043D\u0438?"],
      ["h", "\u041F\u0443\u0441\u0442\u044C \u0431\u0443\u0434\u0435\u0442 \u0442\u0430\u043A. \u0418 \u043D\u0435 \u0441\u043C\u0435\u0439, \u0447\u0442\u043E\u0431\u044B \u0441\u043A\u0430\u0437\u043A\u0430 \u0437\u0430\u043A\u043E\u043D\u0447\u0438\u043B\u0430\u0441\u044C \u043D\u0430 \u044D\u0442\u043E\u0439 \u0433\u043B\u0430\u0432\u0435."]
    ])
  ],
  sucrose: [
    chapter(0, [
      ["h", "\u041E\u0439! \u0422\u044B... \u0442\u044B \u043D\u0435 \u043F\u043E\u0441\u0442\u0440\u0430\u0434\u0430\u043B? \u042F \u0437\u0430\u043F\u0438\u0441\u0430\u043B\u0430, \u043A\u0430\u043A \u0442\u044B \u0437\u0430\u043A\u0440\u044B\u043B \u043C\u0435\u043D\u044F \u043E\u0442 \u0443\u0434\u0430\u0440\u0430."],
      ["me", "\u0426\u0430\u0440\u0430\u043F\u0438\u043D\u0430. \u042F \u0432 \u043F\u043E\u0440\u044F\u0434\u043A\u0435."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u0432\u043E\u0442 \u043D\u0430\u0441\u0442\u043E\u0439\u043A\u0430. \u041D\u0435 \u0441\u043C\u043E\u0442\u0440\u0438 \u0442\u0430\u043A, \u043E\u043D\u0430 \u0442\u043E\u0447\u043D\u043E \u043D\u0435 \u0432\u0437\u043E\u0440\u0432\u0451\u0442\u0441\u044F."]
    ]),
    chapter(1, [
      ["h", "\u0421\u043B\u0430\u0434\u043A\u0438\u0435 \u0446\u0432\u0435\u0442\u044B \u0440\u0430\u0441\u043A\u0440\u044B\u0432\u0430\u044E\u0442\u0441\u044F, \u0442\u043E\u043B\u044C\u043A\u043E \u0435\u0441\u043B\u0438 \u0440\u044F\u0434\u043E\u043C \u043A\u0442\u043E-\u0442\u043E \u0434\u044B\u0448\u0438\u0442 \u0441\u043F\u043E\u043A\u043E\u0439\u043D\u043E."],
      ["me", "\u0417\u043D\u0430\u0447\u0438\u0442, \u044F \u043C\u043E\u0433\u0443 \u043F\u043E\u0441\u0442\u043E\u044F\u0442\u044C \u0440\u044F\u0434\u043E\u043C?"],
      ["h", "\u041F-\u043F\u043E\u0436\u0430\u043B\u0443\u0439\u0441\u0442\u0430. \u0422\u043E\u043B\u044C\u043A\u043E \u043D\u0435 \u0448\u0435\u0432\u0435\u043B\u0438\u0441\u044C, \u044F \u0437\u0430\u043F\u0438\u0441\u044B\u0432\u0430\u044E \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442."]
    ]),
    chapter(2, [
      ["h", "\u042F \u0432\u0441\u044E \u0436\u0438\u0437\u043D\u044C \u0438\u0437\u0443\u0447\u0430\u043B\u0430 \u0440\u0435\u0430\u043A\u0446\u0438\u0438. \u0410 \u043D\u0430 \u0442\u0435\u0431\u044F \u0443 \u043C\u0435\u043D\u044F \u043D\u0435\u0442 \u0444\u043E\u0440\u043C\u0443\u043B\u044B."],
      ["me", "\u042D\u0442\u043E \u043F\u043B\u043E\u0445\u043E?"],
      ["h", "\u041D\u0430\u043E\u0431\u043E\u0440\u043E\u0442. \u041E\u0441\u0442\u0430\u043D\u044C\u0441\u044F, \u0447\u0442\u043E\u0431\u044B \u044F \u043C\u043E\u0433\u043B\u0430 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0442\u044C \u043D\u0430\u0431\u043B\u044E\u0434\u0435\u043D\u0438\u044F."]
    ])
  ],
  arle: [
    chapter(0, [
      ["h", "\u0422\u044B \u043D\u0435 \u043E\u0442\u0432\u0435\u0440\u043D\u0443\u043B\u0441\u044F, \u043A\u043E\u0433\u0434\u0430 \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435 \u0441\u0434\u0435\u043B\u0430\u043B\u0438 \u0448\u0430\u0433 \u043D\u0430\u0437\u0430\u0434. \u041F\u043E\u0447\u0435\u043C\u0443?"],
      ["me", "\u041D\u0435 \u043B\u044E\u0431\u043B\u044E \u043E\u0442\u0432\u043E\u0440\u0430\u0447\u0438\u0432\u0430\u0442\u044C\u0441\u044F."],
      ["h", "\u0417\u0430\u043F\u043E\u043C\u043D\u044E. \u0421\u0430\u0434\u0438\u0441\u044C. \u0427\u0430\u0439 \u0437\u0434\u0435\u0441\u044C \u043A\u0440\u0435\u043F\u043A\u0438\u0439, \u043A\u0430\u043A \u043C\u043E\u0438 \u043E\u0431\u0435\u0449\u0430\u043D\u0438\u044F."]
    ]),
    chapter(1, [
      ["h", "\u0412 \u043C\u043E\u0451\u043C \u0434\u043E\u043C\u0435 \u0442\u0435\u043F\u043B\u043E \u043F\u043B\u0430\u0442\u044F\u0442 \u043F\u043E\u0441\u043B\u0443\u0448\u0430\u043D\u0438\u0435\u043C. \u0422\u044B \u043F\u043B\u0430\u0442\u0438\u0448\u044C \u0447\u0435\u043C-\u0442\u043E \u0434\u0440\u0443\u0433\u0438\u043C."],
      ["me", "\u041F\u0440\u043E\u0441\u0442\u043E \u043E\u0441\u0442\u0430\u044E\u0441\u044C \u0440\u044F\u0434\u043E\u043C."],
      ["h", "\u041E\u043F\u0430\u0441\u043D\u0430\u044F \u0449\u0435\u0434\u0440\u043E\u0441\u0442\u044C. \u041C\u043D\u0435, \u043F\u043E\u0436\u0430\u043B\u0443\u0439, \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F."]
    ]),
    chapter(2, [
      ["h", "\u041E\u0434\u043D\u0430\u0436\u0434\u044B \u044F \u043F\u043E\u043F\u0440\u043E\u0448\u0443 \u0442\u0435\u0431\u044F \u043E \u0442\u043E\u043C, \u043E\u0442 \u0447\u0435\u0433\u043E \u043E\u0442\u043A\u0430\u0436\u0443\u0442\u0441\u044F \u0432\u0441\u0435."],
      ["me", "\u0422\u043E\u0433\u0434\u0430 \u0441\u043A\u0430\u0436\u0438 \u044D\u0442\u043E \u043C\u043D\u0435, \u0430 \u043D\u0435 \u0438\u043C."],
      ["h", "\u0425\u043E\u0440\u043E\u0448\u043E. \u041D\u043E \u044D\u0442\u0443 \u043D\u043E\u0447\u044C \u043E\u0441\u0442\u0430\u0432\u0438\u043C \u0431\u0435\u0437 \u0434\u043E\u043B\u0433\u043E\u0432."]
    ])
  ],
  iris: [
    chapter(0, [
      ["h", "\u041C\u0435\u0441\u0441\u0430 \u043E\u043A\u043E\u043D\u0447\u0435\u043D\u0430, \u0430 \u0442\u044B \u0432\u0441\u0451 \u0435\u0449\u0451 \u0437\u0434\u0435\u0441\u044C. \u041E\u0431\u044B\u0447\u043D\u043E \u043F\u043E\u0441\u043B\u0435 \u0447\u0443\u0434\u0430 \u0443\u0445\u043E\u0434\u044F\u0442."],
      ["me", "\u042F \u043D\u0435 \u0437\u0430 \u0447\u0443\u0434\u043E\u043C \u043F\u0440\u0438\u0445\u043E\u0434\u0438\u043B."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u043F\u043E\u0441\u0438\u0434\u0438 \u043D\u0430 \u0441\u043A\u0430\u043C\u044C\u0435. \u0421\u043D\u0435\u0433 \u0432 \u0441\u043E\u0431\u043E\u0440\u0435 \u043D\u0435 \u0442\u0430\u0435\u0442, \u0435\u0441\u043B\u0438 \u0441\u0438\u0434\u0435\u0442\u044C \u0442\u0438\u0445\u043E."]
    ]),
    chapter(1, [
      ["h", "\u042F \u043C\u043E\u043B\u044E\u0441\u044C \u0437\u0430 \u0432\u0441\u0435\u0445 \u043F\u043E\u0438\u043C\u0451\u043D\u043D\u043E. \u0422\u0432\u043E\u0451 \u0438\u043C\u044F \u0441\u0442\u0430\u0432\u043B\u044E \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u043C, \u0447\u0442\u043E\u0431\u044B \u043D\u0435 \u0441\u043F\u0435\u0448\u0438\u0442\u044C."],
      ["me", "\u041F\u043E\u0447\u0435\u043C\u0443 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u043C?"],
      ["h", "\u041F\u043E\u0442\u043E\u043C\u0443 \u0447\u0442\u043E \u043F\u043E\u0441\u043B\u0435 \u043D\u0435\u0433\u043E \u043C\u043D\u0435 \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u0443\u043B\u044B\u0431\u0430\u0442\u044C\u0441\u044F. \u0410 \u044D\u0442\u043E \u043D\u0435 \u043F\u043E \u0443\u0441\u0442\u0430\u0432\u0443."]
    ]),
    chapter(2, [
      ["h", "\u0421\u0432\u0435\u0447\u0438 \u0433\u0430\u0441\u043D\u0443\u0442 \u043E\u0434\u043D\u0430 \u0437\u0430 \u0434\u0440\u0443\u0433\u043E\u0439, \u0430 \u044F \u0432\u0441\u0451 \u0436\u0434\u0443, \u043A\u043E\u0433\u0434\u0430 \u0442\u044B \u0437\u0430\u043A\u0440\u043E\u0435\u0448\u044C \u0434\u0432\u0435\u0440\u044C."],
      ["me", "\u042F \u043D\u0435 \u0441\u043E\u0431\u0438\u0440\u0430\u043B\u0441\u044F \u0443\u0445\u043E\u0434\u0438\u0442\u044C."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u043E\u0441\u0442\u0430\u043D\u044C\u0441\u044F \u0434\u043E \u0440\u0430\u0441\u0441\u0432\u0435\u0442\u0430. \u0421\u0435\u0433\u043E\u0434\u043D\u044F \u044F \u043D\u0435 \u0445\u043E\u0447\u0443 \u0431\u044B\u0442\u044C \u043E\u0434\u043D\u0430 \u043F\u043E\u0434 \u044D\u0442\u0438\u043C\u0438 \u0441\u0432\u043E\u0434\u0430\u043C\u0438."]
    ])
  ],
  clorinde: [
    chapter(0, [
      ["h", "\u0422\u0432\u043E\u0439 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u0443\u0434\u0430\u0440 \u0431\u044B\u043B \u043D\u0435 \u043F\u043E \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u043C. \u041C\u043D\u0435 \u043F\u043E\u043D\u0440\u0430\u0432\u0438\u043B\u043E\u0441\u044C."],
      ["me", "\u041F\u0440\u0430\u0432\u0438\u043B\u0430 \u0432\u0435\u0434\u044C \u0434\u043B\u044F \u0434\u0443\u044D\u043B\u044F\u043D\u0442\u043E\u0432, \u0430 \u043D\u0435 \u0434\u043B\u044F \u0434\u0440\u0443\u0437\u0435\u0439?"],
      ["h", "\u0414\u0440\u0443\u0437\u044C\u044F? \u0421\u043C\u0435\u043B\u043E\u0435 \u0441\u043B\u043E\u0432\u043E. \u041F\u0440\u043E\u0432\u0435\u0440\u0438\u043C \u0437\u0430 \u0447\u0430\u0448\u043A\u043E\u0439 \u0447\u0430\u044F."]
    ]),
    chapter(1, [
      ["h", "\u042F \u0440\u0435\u0434\u043A\u043E \u0433\u043E\u0432\u043E\u0440\u044E \u0434\u043E \u043F\u043E\u0435\u0434\u0438\u043D\u043A\u0430. \u0421 \u0442\u043E\u0431\u043E\u0439 \u043F\u043E\u0447\u0435\u043C\u0443-\u0442\u043E \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u0441\u043A\u0430\u0437\u0430\u0442\u044C \u043F\u043E\u0441\u043B\u0435."],
      ["me", "\u0418 \u0447\u0442\u043E \u0442\u044B \u0445\u043E\u0447\u0435\u0448\u044C \u0441\u043A\u0430\u0437\u0430\u0442\u044C?"],
      ["h", "\u0427\u0442\u043E \u0442\u044B \u0435\u0434\u0438\u043D\u0441\u0442\u0432\u0435\u043D\u043D\u044B\u0439, \u043A\u043E\u043C\u0443 \u044F \u0434\u043E\u0432\u0435\u0440\u044E \u0441\u043F\u0438\u043D\u0443 \u0431\u0435\u0437 \u0436\u0435\u0440\u0435\u0431\u044C\u0451\u0432\u043A\u0438."]
    ]),
    chapter(2, [
      ["h", "\u0428\u043F\u0430\u0433\u0430 \u043D\u0435 \u043F\u043E\u043A\u0438\u0434\u0430\u0435\u0442 \u043D\u043E\u0436\u0435\u043D \u0431\u0435\u0437 \u043F\u0440\u0438\u0447\u0438\u043D\u044B. \u041F\u0440\u0438\u0447\u0438\u043D\u0430 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u2014 \u0442\u044B."],
      ["me", "\u042F \u043D\u0435 \u043F\u0440\u043E\u0441\u0438\u043B \u0437\u0430\u0449\u0438\u0449\u0430\u0442\u044C \u043C\u0435\u043D\u044F."],
      ["h", "\u042F \u0437\u043D\u0430\u044E. \u041F\u043E\u044D\u0442\u043E\u043C\u0443 \u0438 \u0441\u0442\u043E\u044E \u0440\u044F\u0434\u043E\u043C \u043F\u043E \u0441\u0432\u043E\u0435\u0439 \u0432\u043E\u043B\u0435."]
    ])
  ],
  dehya: [
    chapter(0, [
      ["h", "\u041D\u0435\u043F\u043B\u043E\u0445\u043E \u0434\u0435\u0440\u0436\u0430\u043B\u0441\u044F. \u0412 \u043F\u0443\u0441\u0442\u044B\u043D\u0435 \u0437\u0430 \u0442\u0430\u043A\u043E\u0435 \u043D\u0430\u043B\u0438\u0432\u0430\u044E\u0442 \u043B\u0443\u0447\u0448\u0438\u0439 \u0447\u0430\u0439."],
      ["me", "\u0410 \u0443 \u0442\u0435\u0431\u044F \u043E\u043D \u0435\u0441\u0442\u044C?"],
      ["h", "\u0420\u0430\u0434\u0438 \u0445\u043E\u0440\u043E\u0448\u0435\u0439 \u043A\u043E\u043C\u043F\u0430\u043D\u0438\u0438 \u043D\u0430\u0439\u0434\u0443. \u0421\u0430\u0434\u0438\u0441\u044C \u043A \u043A\u043E\u0441\u0442\u0440\u0443."]
    ]),
    chapter(1, [
      ["h", "\u041F\u0435\u0441\u043E\u043A \u043A \u043D\u043E\u0447\u0438 \u043E\u0441\u0442\u044B\u0432\u0430\u0435\u0442, \u043A\u043E\u0441\u0442\u0451\u0440 \u0433\u0430\u0441\u043D\u0435\u0442. \u0410 \u044F \u0432\u0441\u0451 \u0441\u043C\u043E\u0442\u0440\u044E \u043D\u0430 \u0434\u043E\u0440\u043E\u0433\u0443."],
      ["me", "\u0418\u0449\u0435\u0448\u044C, \u043A\u0442\u043E \u043F\u0440\u0438\u0434\u0451\u0442?"],
      ["h", "\u0423\u0436\u0435 \u043D\u0430\u0448\u043B\u0430. \u041F\u0440\u043E\u0441\u0442\u043E \u043F\u0440\u043E\u0432\u0435\u0440\u044F\u044E, \u0447\u0442\u043E \u0442\u044B \u043D\u0435 \u0438\u0441\u0447\u0435\u0437\u043D\u0435\u0448\u044C \u0437\u0430 \u0431\u0430\u0440\u0445\u0430\u043D\u043E\u043C."]
    ]),
    chapter(2, [
      ["h", "\u042F \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430 \u043F\u043B\u0430\u0442\u0438\u0442\u044C \u0437\u0430 \u0432\u0441\u0451 \u0441\u0430\u043C\u0430. \u0421 \u0442\u043E\u0431\u043E\u0439 \u0434\u0430\u0436\u0435 \u0434\u043E\u043B\u0433\u0438 \u043D\u0435 \u0441\u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F."],
      ["me", "\u042D\u0442\u043E \u043F\u043B\u043E\u0445\u043E?"],
      ["h", "\u042D\u0442\u043E \u0437\u043D\u0430\u0447\u0438\u0442, \u0447\u0442\u043E \u0442\u044B \u043C\u043E\u0439. \u0418 \u044F \u0442\u0435\u0431\u044F \u043D\u0438\u043A\u043E\u043C\u0443 \u043D\u0435 \u043E\u0442\u0434\u0430\u043C."]
    ])
  ],
  furina: [
    chapter(0, [
      ["h", "\u0422\u044B \u0432\u0438\u0434\u0435\u043B? \u0417\u0430\u043B \u0440\u0443\u043A\u043E\u043F\u043B\u0435\u0441\u043A\u0430\u043B! \u041D\u0443, \u043F\u043E\u0447\u0442\u0438 \u0440\u0443\u043A\u043E\u043F\u043B\u0435\u0441\u043A\u0430\u043B. \u0422\u044B \u0445\u043B\u043E\u043F\u0430\u043B \u0433\u0440\u043E\u043C\u0447\u0435 \u0432\u0441\u0435\u0445."],
      ["me", "\u0421\u043F\u0435\u043A\u0442\u0430\u043A\u043B\u044C \u0431\u044B\u043B \u0432\u0435\u043B\u0438\u043A\u043E\u043B\u0435\u043F\u0435\u043D."],
      ["h", "\u041A\u043E\u043D\u0435\u0447\u043D\u043E! \u0410 \u043F\u043E\u0441\u043B\u0435 \u043F\u0440\u0435\u043C\u044C\u0435\u0440\u044B \u043F\u043E\u043B\u0430\u0433\u0430\u0435\u0442\u0441\u044F \u0442\u043E\u0440\u0442. \u0418\u0434\u0451\u043C, \u0443 \u043C\u0435\u043D\u044F \u0435\u0441\u0442\u044C \u0432\u0438\u043B\u043A\u0430."]
    ]),
    chapter(1, [
      ["h", "\u041D\u0430 \u0441\u0446\u0435\u043D\u0435 \u044F \u043C\u043E\u0433\u0443 \u0431\u044B\u0442\u044C \u043A\u0435\u043C \u0443\u0433\u043E\u0434\u043D\u043E. \u0410 \u0432\u043E\u0442 \u043C\u043E\u043B\u0447\u0430\u0442\u044C \u0440\u044F\u0434\u043E\u043C \u0443\u043C\u0435\u044E \u0442\u043E\u043B\u044C\u043A\u043E \u0441 \u0442\u043E\u0431\u043E\u0439."],
      ["me", "\u041C\u043D\u0435 \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F, \u043A\u043E\u0433\u0434\u0430 \u0442\u044B \u043D\u0435 \u0438\u0433\u0440\u0430\u0435\u0448\u044C \u0440\u043E\u043B\u044C."],
      ["h", "\u0422\u0438\u0448\u0435! \u0415\u0441\u043B\u0438 \u0443\u0437\u043D\u0430\u044E\u0442, \u0447\u0442\u043E \u044F \u043D\u0430\u0441\u0442\u043E\u044F\u0449\u0430\u044F, \u0440\u0435\u043F\u0443\u0442\u0430\u0446\u0438\u044F \u043F\u043E\u0433\u0438\u0431\u043D\u0435\u0442."]
    ]),
    chapter(2, [
      ["h", "\u0417\u0430\u043D\u0430\u0432\u0435\u0441 \u043C\u043E\u0436\u0435\u0442 \u0443\u043F\u0430\u0441\u0442\u044C \u0432 \u043B\u044E\u0431\u043E\u0439 \u043C\u043E\u043C\u0435\u043D\u0442. \u0422\u044B \u0432\u0441\u0451 \u0440\u0430\u0432\u043D\u043E \u0431\u0443\u0434\u0435\u0448\u044C \u0432 \u043F\u0435\u0440\u0432\u043E\u043C \u0440\u044F\u0434\u0443?"],
      ["me", "\u0414\u0430\u0436\u0435 \u0435\u0441\u043B\u0438 \u0437\u0440\u0438\u0442\u0435\u043B\u044C \u043E\u0441\u0442\u0430\u043D\u0435\u0442\u0441\u044F \u043E\u0434\u0438\u043D."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u0443 \u043C\u0435\u043D\u044F \u043B\u0443\u0447\u0448\u0438\u0439 \u0437\u0440\u0438\u0442\u0435\u043B\u044C \u0432 \u043C\u0438\u0440\u0435. \u0418 \u043B\u0443\u0447\u0448\u0438\u0439 \u043F\u0430\u0440\u0442\u043D\u0451\u0440."]
    ])
  ],
  ganyu: [
    chapter(0, [
      ["h", "\u042F... \u044F \u0445\u043E\u0442\u0435\u043B\u0430 \u043F\u043E\u0431\u043B\u0430\u0433\u043E\u0434\u0430\u0440\u0438\u0442\u044C. \u0422\u044B \u043F\u0440\u0438\u043A\u0440\u044B\u043B \u043C\u0435\u043D\u044F, \u0445\u043E\u0442\u044F \u043C\u043E\u0433 \u043E\u0442\u0441\u0442\u0443\u043F\u0438\u0442\u044C."],
      ["me", "\u0422\u044B \u0441\u0442\u043E\u044F\u043B\u0430 \u0434\u043E \u043A\u043E\u043D\u0446\u0430, \u044F \u043F\u0440\u043E\u0441\u0442\u043E \u043F\u043E\u043C\u043E\u0433."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u0432\u043E\u0437\u044C\u043C\u0438 \u044D\u0442\u043E\u0442 \u0441\u0432\u0438\u0442\u043E\u043A. \u041D\u0435\u0442, \u043D\u0435 \u0441\u043C\u043E\u0442\u0440\u0438, \u044D\u0442\u043E \u043F\u0440\u043E\u0441\u0442\u043E \u0437\u0430\u043C\u0435\u0442\u043A\u0430 \u043E \u0442\u0435\u0431\u0435."]
    ]),
    chapter(1, [
      ["h", "\u0421\u0435\u043A\u0440\u0435\u0442\u0430\u0440\u044C \u042E\u044D \u0437\u0430\u0441\u044B\u043F\u0430\u0435\u0442 \u043D\u0430\u0434 \u0431\u0443\u043C\u0430\u0433\u0430\u043C\u0438. \u0422\u044B... \u043D\u0435 \u0441\u043A\u0430\u0436\u0435\u0448\u044C \u043D\u0438\u043A\u043E\u043C\u0443?"],
      ["me", "\u041D\u0438\u043A\u043E\u043C\u0443. \u041C\u043E\u0436\u0435\u0448\u044C \u043F\u043E\u043B\u043E\u0436\u0438\u0442\u044C \u0433\u043E\u043B\u043E\u0432\u0443 \u043C\u043D\u0435 \u043D\u0430 \u043F\u043B\u0435\u0447\u043E."],
      ["h", "\u0422\u043E\u043B\u044C\u043A\u043E \u043D\u0430 \u043C\u0438\u043D\u0443\u0442\u0443. \u0418\u043B\u0438 \u043D\u0430 \u0434\u0432\u0435. \u0420\u0430\u0437\u0431\u0443\u0434\u0438, \u043A\u043E\u0433\u0434\u0430 \u0432\u0437\u043E\u0439\u0434\u0451\u0442 \u043B\u0443\u043D\u0430."]
    ]),
    chapter(2, [
      ["h", "\u042F \u0432\u0441\u044E \u0436\u0438\u0437\u043D\u044C \u0431\u043E\u044F\u043B\u0430\u0441\u044C \u043D\u0435 \u0443\u0441\u043F\u0435\u0442\u044C \u0434\u043E\u043F\u0438\u0441\u0430\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u0441\u0442\u0440\u043E\u043A\u0443."],
      ["me", "\u0410 \u0442\u0435\u043F\u0435\u0440\u044C?"],
      ["h", "\u0422\u0435\u043F\u0435\u0440\u044C \u043C\u043D\u0435 \u0445\u043E\u0447\u0435\u0442\u0441\u044F, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u0432\u0442\u0440\u0430 \u0431\u044B\u043B\u043E \u043A\u043E\u043C\u0443 \u0435\u0451 \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C."]
    ])
  ],
  mona: [
    chapter(0, [
      ["h", "\u0417\u0432\u0451\u0437\u0434\u044B \u0441\u043A\u0430\u0437\u0430\u043B\u0438, \u0447\u0442\u043E \u0442\u044B \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0431\u0443\u0434\u0435\u0448\u044C \u0440\u044F\u0434\u043E\u043C. \u041E\u043D\u0438 \u043D\u0435 \u043E\u0448\u0438\u0431\u043B\u0438\u0441\u044C."],
      ["me", "\u0418 \u0447\u0442\u043E \u0435\u0449\u0451 \u0441\u043A\u0430\u0437\u0430\u043B\u0438 \u0437\u0432\u0451\u0437\u0434\u044B?"],
      ["h", "\u0427\u0442\u043E \u0443 \u043C\u0435\u043D\u044F \u0437\u0430\u043A\u043E\u043D\u0447\u0438\u043B\u0438\u0441\u044C \u043C\u043E\u0440\u0430. \u041D\u0435 \u0441\u043C\u043E\u0442\u0440\u0438 \u0442\u0430\u043A, \u044D\u0442\u043E \u0432\u0440\u0435\u043C\u0435\u043D\u043D\u043E!"]
    ]),
    chapter(1, [
      ["h", "\u042F \u043F\u0440\u0435\u0434\u0441\u043A\u0430\u0437\u044B\u0432\u0430\u044E \u0447\u0443\u0436\u0438\u0435 \u0441\u0443\u0434\u044C\u0431\u044B, \u0430 \u0441\u0432\u043E\u044E \u0432\u0441\u0451 \u0432\u0440\u0435\u043C\u044F \u043E\u0442\u043A\u043B\u0430\u0434\u044B\u0432\u0430\u044E."],
      ["me", "\u041C\u043E\u0436\u0435\u0442, \u044F \u043F\u043E\u043C\u043E\u0433\u0443 \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C?"],
      ["h", "\u0422\u044B \u0438 \u0442\u0430\u043A \u0432 \u043D\u0435\u0439 \u043F\u043E\u044F\u0432\u0438\u043B\u0441\u044F \u0431\u0435\u0437 \u043F\u0440\u0435\u0434\u0443\u043F\u0440\u0435\u0436\u0434\u0435\u043D\u0438\u044F. \u041B\u0430\u0434\u043D\u043E, \u0441\u0430\u0434\u0438\u0441\u044C \u0440\u044F\u0434\u043E\u043C."]
    ]),
    chapter(2, [
      ["h", "\u0412 \u043C\u043E\u0451\u043C \u0433\u043E\u0440\u043E\u0441\u043A\u043E\u043F\u0435 \u043D\u0430 \u0437\u0430\u0432\u0442\u0440\u0430 \u043E\u0434\u043D\u0430 \u0441\u0442\u0440\u043E\u043A\u0430: \xAB\u043D\u0435 \u043E\u0442\u043F\u0443\u0441\u043A\u0430\u0439\xBB."],
      ["me", "\u0421\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0435?"],
      ["h", "\u0410\u0441\u0442\u0440\u043E\u043B\u043E\u0433\u0438 \u043D\u0435 \u0432\u0435\u0440\u044F\u0442 \u0432 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u044F. \u042F \u0442\u043E\u0436\u0435. \u041E\u0441\u0442\u0430\u043D\u044C\u0441\u044F \u0434\u043E \u0443\u0442\u0440\u0430."]
    ])
  ],
  skirk: [
    chapter(0, [
      ["h", "\u0422\u044B \u043D\u0435 \u0438\u0441\u043F\u0443\u0433\u0430\u043B\u0441\u044F \u0411\u0435\u0437\u0434\u043D\u044B. \u0421\u0442\u0440\u0430\u043D\u043D\u043E. \u041E\u0431\u044B\u0447\u043D\u043E \u043E\u043D\u0430 \u043E\u0442\u0440\u0430\u0436\u0430\u0435\u0442 \u0441\u0442\u0440\u0430\u0445."],
      ["me", "\u042F \u0441\u043C\u043E\u0442\u0440\u0435\u043B \u043D\u0430 \u0442\u0435\u0431\u044F, \u0430 \u043D\u0435 \u0432 \u0411\u0435\u0437\u0434\u043D\u0443."],
      ["h", "\u0413\u043B\u0443\u043F\u043E. \u0418... \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043D\u043E. \u041F\u043E\u0434\u043E\u0439\u0434\u0438, \u044F \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u044E \u043D\u0430 \u0442\u0432\u043E\u0451 \u043E\u0442\u0440\u0430\u0436\u0435\u043D\u0438\u0435."]
    ]),
    chapter(1, [
      ["h", "\u0412 \u0411\u0435\u0437\u0434\u043D\u0435 \u043D\u0435\u0442 \u0442\u0438\u0448\u0438\u043D\u044B. \u0410 \u0441 \u0442\u043E\u0431\u043E\u0439 \u043F\u043E\u0447\u0435\u043C\u0443-\u0442\u043E \u0441\u043B\u044B\u0448\u043D\u043E \u0441\u043E\u0431\u0441\u0442\u0432\u0435\u043D\u043D\u043E\u0435 \u0434\u044B\u0445\u0430\u043D\u0438\u0435."],
      ["me", "\u042D\u0442\u043E \u043F\u043B\u043E\u0445\u043E?"],
      ["h", "\u041D\u0435 \u0437\u043D\u0430\u044E. \u042F \u043D\u0435 \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430 \u043A \u0437\u0432\u0443\u043A\u0430\u043C, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u043D\u0435 \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u0437\u0430\u0433\u043B\u0443\u0448\u0438\u0442\u044C."]
    ]),
    chapter(2, [
      ["h", "\u042F \u043E\u0442\u0442\u0430\u0447\u0438\u0432\u0430\u043B\u0430 \u043A\u043B\u0438\u043D\u043E\u043A, \u0447\u0442\u043E\u0431\u044B \u043E\u0434\u043D\u0430\u0436\u0434\u044B \u043D\u0435 \u0431\u043E\u044F\u0442\u044C\u0441\u044F \u043E\u0434\u0438\u043D\u043E\u0447\u0435\u0441\u0442\u0432\u0430."],
      ["me", "\u0418 \u043A\u0430\u043A, \u043F\u043E\u043C\u043E\u0433\u043B\u043E?"],
      ["h", "\u041D\u0435\u0442. \u0417\u0430\u0442\u043E \u0442\u0435\u043F\u0435\u0440\u044C \u044F \u0437\u043D\u0430\u044E, \u043A\u043E\u0433\u043E \u043D\u0435 \u0445\u043E\u0447\u0443 \u0442\u0435\u0440\u044F\u0442\u044C."]
    ])
  ],
  yae: [
    chapter(0, [
      ["h", "\u0410\u0445, \u043A\u0430\u043A\u043E\u0439 \u0433\u0435\u0440\u043E\u0439! \u041D\u0435\u0443\u0436\u0435\u043B\u0438 \u044F \u0431\u044B\u043B\u0430 \u0441\u043F\u0430\u0441\u0435\u043D\u0430? \u041A\u0430\u043A \u0432 \u0441\u0442\u0430\u0440\u044B\u0445 \u0441\u043A\u0430\u0437\u043A\u0430\u0445."],
      ["me", "\u0422\u044B \u0438 \u0431\u0435\u0437 \u043C\u0435\u043D\u044F \u0441\u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0441\u044C \u0431\u044B."],
      ["h", "\u0421\u043F\u0440\u0430\u0432\u043B\u044F\u0442\u044C\u0441\u044F \u0441\u043A\u0443\u0447\u043D\u043E. \u041F\u0440\u0438\u0445\u043E\u0434\u0438 \u0432 \u0441\u0432\u044F\u0442\u0438\u043B\u0438\u0449\u0435, \u044F \u043D\u0430\u043B\u044C\u044E \u0447\u0430\u044E."]
    ]),
    chapter(1, [
      ["h", "\u0422\u044B \u0437\u043D\u0430\u0435\u0448\u044C \u043A\u043E\u043D\u0435\u0446 \u044D\u0442\u043E\u0439 \u0438\u0441\u0442\u043E\u0440\u0438\u0438? \u041D\u0435\u0442? \u0422\u043E\u0433\u0434\u0430 \u044F \u0440\u0430\u0441\u0441\u043A\u0430\u0436\u0443 \u043F\u043E \u0441\u0435\u043A\u0440\u0435\u0442\u0443."],
      ["me", "\u0418 \u0447\u0435\u043C \u043E\u043D\u0430 \u043A\u043E\u043D\u0447\u0430\u0435\u0442\u0441\u044F?"],
      ["h", "\u0422\u0435\u043C, \u0447\u0442\u043E \u043B\u0438\u0441\u0430 \u0432\u043F\u0435\u0440\u0432\u044B\u0435 \u043D\u0435 \u0445\u043E\u0447\u0435\u0442 \u0443\u0431\u0435\u0433\u0430\u0442\u044C. \u0422\u043E\u043B\u044C\u043A\u043E \u043D\u0438\u043A\u043E\u043C\u0443 \u043D\u0438 \u0441\u043B\u043E\u0432\u0430."]
    ]),
    chapter(2, [
      ["h", "\u042F \u0447\u0438\u0442\u0430\u043B\u0430 \u043C\u043D\u043E\u0433\u043E \u0441\u0443\u0434\u0435\u0431. \u0412 \u0442\u0432\u043E\u0435\u0439 \u043C\u043D\u0435 \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u043A\u0430\u0436\u0434\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430."],
      ["me", "\u0410 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F?"],
      ["h", "\u041E\u043D\u0430 \u0435\u0449\u0451 \u043D\u0435 \u043D\u0430\u043F\u0438\u0441\u0430\u043D\u0430. \u041E\u0441\u0442\u0430\u0432\u0438\u043C \u0435\u0451 \u043D\u0430 \u0434\u0432\u043E\u0438\u0445, \u0445\u043E\u0440\u043E\u0448\u043E?"]
    ])
  ],
  yelan: [
    chapter(0, [
      ["h", "\u0421\u0442\u0430\u0432\u043B\u044E \u043D\u0430 \u0442\u043E, \u0447\u0442\u043E \u0442\u044B \u0432\u0435\u0440\u043D\u0451\u0448\u044C\u0441\u044F. \u0421\u043E \u0441\u0447\u0451\u0442\u043E\u043C \u043E\u0434\u0438\u043D-\u043D\u043E\u043B\u044C \u0432 \u043C\u043E\u044E \u043F\u043E\u043B\u044C\u0437\u0443."],
      ["me", "\u0422\u043E\u0433\u0434\u0430 \u044F \u0434\u043E\u043B\u0436\u0435\u043D \u043E\u0442\u044B\u0433\u0440\u0430\u0442\u044C\u0441\u044F."],
      ["h", "\u041E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E. \u041D\u043E \u043A\u0443\u0431\u0438\u043A\u0438 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u043C\u043E\u0438. \u0418 \u043C\u0435\u0441\u0442\u043E \u0440\u044F\u0434\u043E\u043C \u0442\u043E\u0436\u0435."]
    ]),
    chapter(1, [
      ["h", "\u041D\u0438\u0442\u044C \u0442\u044F\u043D\u0435\u0442\u0441\u044F \u0432 \u0442\u0435\u043C\u043D\u043E\u0442\u0443 \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u0442\u0441\u044F \u0441 \u043E\u0442\u0432\u0435\u0442\u043E\u043C. \u0421\u0435\u0433\u043E\u0434\u043D\u044F \u043E\u043D\u0430 \u043F\u0440\u0438\u0432\u0435\u043B\u0430 \u043A \u0442\u0435\u0431\u0435."],
      ["me", "\u0421\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0435?"],
      ["h", "\u042F \u0440\u0435\u0434\u043A\u043E \u0432\u0435\u0440\u044E \u0432 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u044F. \u041E\u0441\u043E\u0431\u0435\u043D\u043D\u043E \u043A\u043E\u0433\u0434\u0430 \u043E\u043D\u0438 \u043C\u043D\u0435 \u043D\u0440\u0430\u0432\u044F\u0442\u0441\u044F."]
    ]),
    chapter(2, [
      ["h", "\u041C\u043E\u0438 \u0442\u0430\u0439\u043D\u044B \u0441\u0442\u043E\u044F\u0442 \u0434\u043E\u0440\u043E\u0433\u043E. \u041E\u0434\u043D\u0443 \u044F \u043F\u043E\u0434\u0430\u0440\u044E \u0442\u0435\u0431\u0435 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E."],
      ["me", "\u041A\u0430\u043A\u0443\u044E?"],
      ["h", "\u0422\u0443, \u0447\u0442\u043E \u044F \u0436\u0434\u0443 \u0442\u0435\u0431\u044F \u0437\u0434\u0435\u0441\u044C \u043A\u0430\u0436\u0434\u0443\u044E \u043D\u043E\u0447\u044C. \u041D\u0435 \u0437\u0430\u0441\u0442\u0430\u0432\u043B\u044F\u0439 \u0436\u0434\u0430\u0442\u044C \u0434\u043E\u043B\u0433\u043E."]
    ])
  ],
  blackswan: [
    chapter(0, [
      ["h", "\u0422\u0432\u043E\u0439 \u0441\u043E\u043D \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0431\u044B\u043B \u044F\u0440\u0447\u0435, \u0447\u0435\u043C \u043E\u0431\u044B\u0447\u043D\u043E. \u0412 \u043D\u0451\u043C \u043F\u0430\u0445\u043B\u043E \u0433\u0440\u043E\u0437\u043E\u0439 \u0438 \u043F\u043E\u0431\u0435\u0434\u043E\u0439."],
      ["me", "\u0422\u044B \u0432\u0438\u0434\u0435\u043B\u0430 \u043C\u043E\u0439 \u0441\u043E\u043D?"],
      ["h", "\u041A\u0440\u0430\u0435\u043C \u0433\u043B\u0430\u0437\u0430. \u041D\u0435 \u0441\u0435\u0440\u0434\u0438\u0441\u044C \u2014 \u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u043B\u0430 \u0435\u0433\u043E \u043D\u0430 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0439 \u043A\u0430\u0440\u0442\u0435."]
    ]),
    chapter(1, [
      ["h", "\u0427\u0443\u0436\u0438\u0435 \u0432\u043E\u0441\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u044F \u0440\u0430\u0437\u0431\u0438\u0440\u0430\u044E \u043F\u043E \u043D\u0438\u0442\u044F\u043C. \u0422\u0432\u043E\u0438 \u043D\u0435 \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u0440\u0430\u0441\u043F\u0443\u0441\u043A\u0430\u0442\u044C."],
      ["me", "\u041F\u043E\u0447\u0435\u043C\u0443?"],
      ["h", "\u041F\u043E\u0442\u043E\u043C\u0443 \u0447\u0442\u043E \u0432 \u043D\u0438\u0445 \u0435\u0441\u0442\u044C \u043C\u0435\u0441\u0442\u043E \u0438 \u0434\u043B\u044F \u043C\u0435\u043D\u044F. \u042D\u0442\u043E \u0440\u0435\u0434\u043A\u043E\u0441\u0442\u044C."]
    ]),
    chapter(2, [
      ["h", "\u041F\u0430\u043C\u044F\u0442\u044C \u2014 \u0442\u043A\u0430\u043D\u044C. \u041E\u0434\u043D\u0430\u0436\u0434\u044B \u044F \u0441\u043E\u0442\u043A\u0443 \u0438\u0437 \u043D\u0430\u0448\u0438\u0445 \u0432\u0435\u0447\u0435\u0440\u043E\u0432 \u0446\u0435\u043B\u043E\u0435 \u043F\u043E\u043B\u043E\u0442\u043D\u043E."],
      ["me", "\u0418 \u043A\u0430\u043A \u043E\u043D\u043E \u0431\u0443\u0434\u0435\u0442 \u043D\u0430\u0437\u044B\u0432\u0430\u0442\u044C\u0441\u044F?"],
      ["h", "\u041F\u043E\u043A\u0430 \u043D\u0435 \u0437\u043D\u0430\u044E. \u041D\u043E \u0432 \u043D\u0451\u043C \u043D\u0435 \u0431\u0443\u0434\u0435\u0442 \u043D\u0438 \u043E\u0434\u043D\u043E\u0439 \u0442\u0451\u043C\u043D\u043E\u0439 \u043D\u0438\u0442\u0438."]
    ])
  ],
  feixiao: [
    chapter(0, [
      ["h", "\u0412\u0435\u0442\u0435\u0440 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0431\u044B\u043B \u043D\u0430 \u043D\u0430\u0448\u0435\u0439 \u0441\u0442\u043E\u0440\u043E\u043D\u0435. \u041D\u0435\u043F\u043B\u043E\u0445\u0430\u044F \u0441\u0442\u0440\u0435\u043B\u044C\u0431\u0430."],
      ["me", "\u0423 \u0442\u0435\u0431\u044F \u0432\u044B\u0441\u0442\u0440\u0435\u043B\u044B \u0442\u043E\u0447\u043D\u0435\u0435."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u0432\u0441\u0442\u0430\u043D\u044C \u0440\u044F\u0434\u043E\u043C. \u0412\u0435\u0442\u0435\u0440 \u043B\u044E\u0431\u0438\u0442 \u0442\u0435\u0445, \u043A\u0442\u043E \u043D\u0435 \u0431\u043E\u0438\u0442\u0441\u044F \u0432\u044B\u0441\u043E\u0442\u044B."]
    ]),
    chapter(1, [
      ["h", "\u041D\u0430 \u043B\u0443\u043A\u0430\u0445 \u043D\u043E\u0447\u044C \u043F\u0430\u0445\u043D\u0435\u0442 \u0432\u0438\u043D\u043E\u043C \u0438 \u0441\u0432\u043E\u0431\u043E\u0434\u043E\u0439. \u042F \u0440\u0435\u0434\u043A\u043E \u043F\u044C\u044E \u043E\u0434\u043D\u0430."],
      ["me", "\u041D\u0430\u043C\u0435\u043A\u0430\u0435\u0448\u044C?"],
      ["h", "\u041D\u0435\u0442, \u043F\u0440\u0438\u0433\u043B\u0430\u0448\u0430\u044E. \u041D\u0430\u043B\u0435\u0439 \u043C\u043D\u0435 \u0438 \u043D\u0435 \u043E\u0442\u0445\u043E\u0434\u0438 \u0434\u0430\u043B\u0435\u043A\u043E."]
    ]),
    chapter(2, [
      ["h", "\u042F \u0432\u044B\u043F\u0443\u0441\u043A\u0430\u044E \u0441\u0442\u0440\u0435\u043B\u044B \u0442\u0443\u0434\u0430, \u043A\u0443\u0434\u0430 \u0432\u0435\u0442\u0435\u0440 \u0435\u0449\u0451 \u043D\u0435 \u0434\u043E\u0448\u0451\u043B. \u041D\u043E \u043E\u0434\u043D\u0443 \u0434\u0435\u0440\u0436\u0443 \u0434\u043B\u044F \u0442\u0435\u0431\u044F."],
      ["me", "\u041E\u043D\u0430 \u043E\u043F\u0430\u0441\u043D\u0430\u044F?"],
      ["h", "\u041D\u0435\u0442. \u041E\u043D\u0430 \u043F\u0440\u043E\u0441\u0442\u043E \u0432\u0441\u0435\u0433\u0434\u0430 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u0442\u0441\u044F \u043A \u0442\u0435\u0431\u0435."]
    ])
  ],
  astra: [
    chapter(0, [
      ["h", "\u0422\u044B \u0431\u044B\u043B \u043B\u0443\u0447\u0448\u0438\u043C \u0437\u0440\u0438\u0442\u0435\u043B\u0435\u043C \u0441\u0435\u0433\u043E\u0434\u043D\u044F. \u0414\u0443\u044D\u0442 \u0443 \u043D\u0430\u0441 \u043F\u043E\u043B\u0443\u0447\u0438\u043B\u0441\u044F \u0447\u0442\u043E \u043D\u0430\u0434\u043E!"],
      ["me", "\u0422\u044B \u043F\u0440\u043E\u0441\u0442\u043E \u043D\u0435 \u0434\u0430\u043B\u0430 \u043C\u043D\u0435 \u0441\u0431\u0438\u0442\u044C\u0441\u044F."],
      ["h", "\u0412\u043E\u0442 \u0438 \u0445\u043E\u0440\u043E\u0448\u043E. \u041F\u043E\u0441\u043B\u0435 \u043A\u043E\u043D\u0446\u0435\u0440\u0442\u0430 \u0443 \u043C\u0435\u043D\u044F \u0435\u0441\u0442\u044C \u043F\u043E\u043B\u0447\u0430\u0441\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u0442\u0435\u0431\u044F."]
    ]),
    chapter(1, [
      ["h", "\u0413\u043E\u0440\u043E\u0434 \u0441\u043B\u0443\u0448\u0430\u0435\u0442 \u043C\u0435\u043D\u044F, \u043A\u043E\u0433\u0434\u0430 \u0441\u0446\u0435\u043D\u0430 \u043F\u0443\u0441\u0442\u0430. \u0410 \u044F \u0441\u043B\u0443\u0448\u0430\u044E \u0442\u0435\u0431\u044F."],
      ["me", "\u042F \u0436\u0435 \u043F\u043E\u0447\u0442\u0438 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u0433\u043E\u0432\u043E\u0440\u044E."],
      ["h", "\u041F\u043E\u044D\u0442\u043E\u043C\u0443 \u0438 \u0441\u043B\u0443\u0448\u0430\u044E. \u0421 \u0442\u043E\u0431\u043E\u0439 \u043D\u0435 \u043D\u0443\u0436\u043D\u043E \u0438\u0433\u0440\u0430\u0442\u044C \u043D\u0438 \u043E\u0434\u043D\u043E\u0439 \u043D\u043E\u0442\u044B."]
    ]),
    chapter(2, [
      ["h", "\u042F \u043F\u0435\u043B\u0430 \u0434\u043B\u044F \u0442\u044B\u0441\u044F\u0447 \u043B\u044E\u0434\u0435\u0439. \u041D\u043E \u044D\u0442\u0443 \u043F\u0435\u0441\u043D\u044E \u0445\u043E\u0447\u0443 \u0441\u043F\u0435\u0442\u044C \u0442\u043E\u043B\u044C\u043A\u043E \u0442\u0435\u0431\u0435."],
      ["me", "\u041E\u043D\u0430 \u043E \u0447\u0451\u043C?"],
      ["h", "\u041E \u0442\u043E\u043C, \u0447\u0442\u043E \u043F\u043E\u0441\u043B\u0435 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0433\u043E \u0430\u043A\u043A\u043E\u0440\u0434\u0430 \u044F \u0445\u043E\u0447\u0443 \u0432\u0438\u0434\u0435\u0442\u044C \u0442\u0432\u043E\u0451 \u043B\u0438\u0446\u043E."]
    ])
  ],
  caesar: [
    chapter(0, [
      ["h", "\u041A\u043E\u0440\u043E\u043D\u0430 \u0441\u0438\u0434\u0438\u0442 \u043A\u0440\u0438\u0432\u043E, \u0437\u0430\u0442\u043E \u0432\u044B \u0432\u0434\u0432\u043E\u0451\u043C \u0443\u0434\u0435\u043B\u0430\u043B\u0438 \u044D\u0442\u0438\u0445 \u0440\u0435\u0431\u044F\u0442. \u0423\u0432\u0430\u0436\u0430\u044E!"],
      ["me", "\u041A\u043E\u043C\u0430\u043D\u0434\u0430 \u0443 \u043D\u0430\u0441 \u0445\u043E\u0440\u043E\u0448\u0430\u044F."],
      ["h", "\u041A\u043E\u043C\u0430\u043D\u0434\u0430 \u2014 \u0434\u0430. \u0421\u0430\u0434\u0438\u0441\u044C \u043D\u0430 \u0431\u0430\u0439\u043A, \u043F\u0440\u043E\u043A\u0430\u0447\u0443 \u0434\u043E \u0437\u0430\u043A\u0430\u0442\u0430."]
    ]),
    chapter(1, [
      ["h", "\u041A\u043E\u0440\u043E\u043B\u0435\u0432\u0441\u0442\u0432\u043E \u2014 \u044D\u0442\u043E \u043D\u0435 \u0442\u0440\u043E\u043D, \u0430 \u043B\u044E\u0434\u0438, \u0437\u0430 \u043A\u043E\u0442\u043E\u0440\u044B\u0445 \u0442\u044B \u0433\u043E\u0442\u043E\u0432 \u0432\u043F\u0440\u044F\u0447\u044C\u0441\u044F."],
      ["me", "\u0418 \u043C\u043D\u043E\u0433\u043E \u0442\u0430\u043A\u0438\u0445?"],
      ["h", "\u0421\u0447\u0438\u0442\u0430\u044E \u043F\u043E \u043F\u0430\u043B\u044C\u0446\u0430\u043C. \u0422\u044B \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0434\u043E\u0431\u0430\u0432\u0438\u043B\u0441\u044F, \u0442\u0430\u043A \u0447\u0442\u043E \u043D\u0435 \u043F\u043E\u0434\u0432\u0435\u0434\u0438."]
    ]),
    chapter(2, [
      ["h", "\u0414\u043E\u0440\u043E\u0433\u0430 \u043A\u043E\u043D\u0447\u0430\u0435\u0442\u0441\u044F \u0442\u0430\u043C, \u0433\u0434\u0435 \u044F \u043E\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u044E\u0441\u044C. \u041D\u043E \u0441 \u0442\u043E\u0431\u043E\u0439 \u043D\u0435 \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u0442\u043E\u0440\u043C\u043E\u0437\u0438\u0442\u044C."],
      ["me", "\u0422\u043E\u0433\u0434\u0430 \u043F\u043E\u0435\u0434\u0435\u043C \u0434\u0430\u043B\u044C\u0448\u0435?"],
      ["h", "\u041F\u043E\u0435\u0445\u0430\u043B\u0438. \u0422\u043E\u043B\u044C\u043A\u043E \u0434\u0435\u0440\u0436\u0438\u0441\u044C \u043A\u0440\u0435\u043F\u0447\u0435 \u0438 \u043D\u0435 \u043E\u0442\u043F\u0443\u0441\u043A\u0430\u0439."]
    ])
  ],
  ellen: [
    chapter(0, [
      ["h", "\u0422\u044B \u0441\u0440\u0430\u0436\u0430\u043B\u0441\u044F \u0431\u044B\u0441\u0442\u0440\u0435\u0435, \u0447\u0435\u043C \u044F \u0443\u0441\u043F\u0435\u043B\u0430 \u043D\u0430\u0434\u0435\u0442\u044C \u043D\u0430\u0443\u0448\u043D\u0438\u043A\u0438. \u041D\u0435\u043F\u043B\u043E\u0445\u043E \u0434\u043B\u044F \u0441\u043C\u0435\u0440\u0442\u043D\u043E\u0433\u043E."],
      ["me", "\u0414\u043B\u044F \u0430\u043A\u0443\u043B\u044B \u2014 \u044D\u0442\u043E \u043A\u043E\u043C\u043F\u043B\u0438\u043C\u0435\u043D\u0442?"],
      ["h", "\u0421\u0447\u0438\u0442\u0430\u0439, \u0447\u0442\u043E \u0434\u0430. \u0422\u043E\u043B\u044C\u043A\u043E \u043D\u0435 \u0433\u043E\u0432\u043E\u0440\u0438 \u0432\u0441\u0435\u043C, \u0447\u0442\u043E \u044F \u0443\u043B\u044B\u0431\u0430\u043B\u0430\u0441\u044C."]
    ]),
    chapter(1, [
      ["h", "\u0421\u043C\u0435\u043D\u0430 \u0432 \u043A\u043E\u0444\u0435\u0439\u043D\u0435 \u0437\u0430\u043A\u043E\u043D\u0447\u0438\u043B\u0430\u0441\u044C, \u0430 \u0445\u0432\u043E\u0441\u0442 \u0432\u0441\u0451 \u0435\u0449\u0451 \u0434\u0451\u0440\u0433\u0430\u0435\u0442\u0441\u044F. \u042D\u0442\u043E \u0442\u044B \u0432\u0438\u043D\u043E\u0432\u0430\u0442."],
      ["me", "\u042F \u043F\u043E\u0447\u0442\u0438 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u0434\u0435\u043B\u0430\u043B."],
      ["h", "\u0412\u043E\u0442 \u0438\u043C\u0435\u043D\u043D\u043E. \u041B\u0430\u0434\u043D\u043E, \u043F\u043E\u0441\u0438\u0434\u0438 \u0441\u043E \u043C\u043D\u043E\u0439. \u0422\u043E\u043B\u044C\u043A\u043E \u0431\u0435\u0437 \u0440\u0435\u0437\u043A\u0438\u0445 \u0434\u0432\u0438\u0436\u0435\u043D\u0438\u0439."]
    ]),
    chapter(2, [
      ["h", "\u042F \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430 \u043F\u043B\u0430\u0432\u0430\u0442\u044C \u043E\u0434\u043D\u0430. \u0422\u044B \u043F\u043E\u0447\u0435\u043C\u0443-\u0442\u043E \u043D\u0435 \u0434\u0430\u0451\u0448\u044C \u043C\u043D\u0435 \u0443\u0439\u0442\u0438 \u043D\u0430 \u0433\u043B\u0443\u0431\u0438\u043D\u0443."],
      ["me", "\u041C\u043D\u0435 \u043F\u043B\u044B\u0442\u044C \u0437\u0430 \u0442\u043E\u0431\u043E\u0439?"],
      ["h", "\u041F\u0440\u043E\u0441\u0442\u043E \u0434\u0435\u0440\u0436\u0438\u0441\u044C \u0440\u044F\u0434\u043E\u043C. \u0418 \u043D\u0435 \u0441\u043C\u0435\u0439 \u043E\u0442\u043F\u0443\u0441\u043A\u0430\u0442\u044C \u0440\u0443\u043A\u0443."]
    ])
  ],
  evelyn: [
    chapter(0, [
      ["h", "\u041E\u0434\u0438\u043D \u0432\u044B\u0441\u0442\u0440\u0435\u043B, \u043E\u0434\u043D\u0430 \u0446\u0435\u043B\u044C. \u0422\u044B \u043F\u0440\u0438\u043A\u0440\u044B\u043B \u0443\u0433\u043E\u043B, \u044F \u043D\u0435 \u043F\u0440\u043E\u043C\u0430\u0445\u043D\u0443\u043B\u0430\u0441\u044C."],
      ["me", "\u0420\u0430\u0431\u043E\u0442\u0430 \u0432 \u043F\u0430\u0440\u0435."],
      ["h", "\u041F\u0435\u0440\u0447\u0430\u0442\u043A\u0443 \u044F \u0441\u043D\u0438\u043C\u0430\u044E \u0440\u0435\u0434\u043A\u043E. \u041D\u043E \u0441 \u0442\u043E\u0431\u043E\u0439, \u043F\u043E\u0436\u0430\u043B\u0443\u0439, \u043C\u043E\u0436\u043D\u043E."]
    ]),
    chapter(1, [
      ["h", "\u042F \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430 \u0434\u0435\u0440\u0436\u0430\u0442\u044C \u0432\u0441\u0435\u0445 \u043D\u0430 \u0440\u0430\u0441\u0441\u0442\u043E\u044F\u043D\u0438\u0438 \u0432\u044B\u0441\u0442\u0440\u0435\u043B\u0430."],
      ["me", "\u0410 \u043C\u0435\u043D\u044F?"],
      ["h", "\u0422\u044B \u0441\u0442\u043E\u0438\u0448\u044C \u0431\u043B\u0438\u0436\u0435. \u0418 \u044F \u0434\u043E \u0441\u0438\u0445 \u043F\u043E\u0440 \u043D\u0435 \u0440\u0435\u0448\u0438\u043B\u0430, \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u043B\u0438 \u043C\u043D\u0435 \u044D\u0442\u043E."]
    ]),
    chapter(2, [
      ["h", "\u0423 \u043C\u0435\u043D\u044F \u043E\u0441\u0442\u0430\u043B\u0441\u044F \u043E\u0434\u0438\u043D \u043F\u0430\u0442\u0440\u043E\u043D. \u042F \u043D\u0435 \u043F\u043E\u0442\u0440\u0430\u0447\u0443 \u0435\u0433\u043E \u043D\u0430 \u0442\u043E\u0433\u043E, \u043A\u0442\u043E \u043D\u0435 \u0432\u0435\u0440\u043D\u0451\u0442\u0441\u044F."],
      ["me", "\u0417\u043D\u0430\u0447\u0438\u0442, \u0432\u0435\u0440\u043D\u0443\u0441\u044C."],
      ["h", "\u0414\u043E\u0433\u043E\u0432\u043E\u0440\u0438\u043B\u0438\u0441\u044C. \u0422\u043E\u0433\u0434\u0430 \u0432\u0441\u0442\u0440\u0435\u0442\u0438\u043C\u0441\u044F \u0437\u0434\u0435\u0441\u044C \u0436\u0435, \u043A\u043E\u0433\u0434\u0430 \u0441\u0442\u0438\u0445\u043D\u0435\u0442 \u0433\u043E\u0440\u043E\u0434."]
    ])
  ],
  sunbringer: [
    chapter(0, [
      ["h", "\u0422\u044B \u0434\u0435\u0440\u0436\u0430\u043B\u0441\u044F \u0432 \u043C\u043E\u0451\u043C \u0441\u0432\u0435\u0442\u0435 \u0438 \u043D\u0435 \u0441\u0433\u043E\u0440\u0435\u043B. \u0421\u0438\u043B\u044C\u043D\u044B\u0439 \u0445\u0430\u0440\u0430\u043A\u0442\u0435\u0440!"],
      ["me", "\u0422\u0432\u043E\u0439 \u0441\u0432\u0435\u0442 \u0441\u043A\u043E\u0440\u0435\u0435 \u0433\u0440\u0435\u0435\u0442, \u0447\u0435\u043C \u0436\u0436\u0451\u0442."],
      ["h", "\u0417\u0430\u043F\u043E\u043C\u043D\u0438\u043B\u0430! \u0422\u043E\u0433\u0434\u0430 \u043F\u043E\u0433\u0440\u0435\u0435\u043C\u0441\u044F \u0432\u043C\u0435\u0441\u0442\u0435, \u043F\u043E\u043A\u0430 \u043D\u043E\u0447\u044C \u043D\u0435 \u0441\u0442\u0430\u043B\u0430 \u0441\u043E\u0432\u0441\u0435\u043C \u0445\u043E\u043B\u043E\u0434\u043D\u043E\u0439."]
    ]),
    chapter(1, [
      ["h", "\u041D\u043E\u0447\u044C \u0434\u043B\u0438\u043D\u043D\u0430\u044F, \u0430 \u044F \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430 \u0431\u044B\u0442\u044C \u0447\u044C\u0438\u043C-\u0442\u043E \u0441\u043E\u043B\u043D\u0446\u0435\u043C."],
      ["me", "\u0423\u0441\u0442\u0430\u043B\u0430?"],
      ["h", "\u041D\u0435\u043C\u043D\u043E\u0433\u043E. \u0420\u044F\u0434\u043E\u043C \u0441 \u0442\u043E\u0431\u043E\u0439 \u043C\u043E\u0436\u043D\u043E \u043D\u0435\u043D\u0430\u0434\u043E\u043B\u0433\u043E \u043F\u043E\u0431\u044B\u0442\u044C \u043F\u0440\u043E\u0441\u0442\u043E \u0438\u0441\u043A\u0440\u043E\u0439."]
    ]),
    chapter(2, [
      ["h", "\u0421\u043E\u043B\u043D\u0446\u0435 \u0432\u0441\u0445\u043E\u0434\u0438\u0442 \u0441\u0430\u043C\u043E. \u041D\u043E \u044F \u0445\u043E\u0447\u0443, \u0447\u0442\u043E\u0431\u044B \u0442\u044B \u0432\u0441\u0442\u0440\u0435\u0447\u0430\u043B \u0435\u0433\u043E \u0441\u043E \u043C\u043D\u043E\u0439."],
      ["me", "\u041A\u0430\u0436\u0434\u043E\u0435 \u0443\u0442\u0440\u043E?"],
      ["h", "\u0425\u043E\u0442\u044F \u0431\u044B \u044D\u0442\u043E. \u0410 \u0442\u0430\u043C, \u0433\u043B\u044F\u0434\u0438\u0448\u044C, \u0438 \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435."]
    ])
  ],
  trigger: [
    chapter(0, [
      ["h", "\u0426\u0435\u043B\u044C \u0431\u044B\u043B\u0430 \u043D\u0430 \u043F\u0440\u0438\u0446\u0435\u043B\u0435. \u0422\u044B \u043D\u0435 \u0434\u0440\u043E\u0433\u043D\u0443\u043B \u2014 \u0438 \u043E\u043D\u0430 \u043E\u0441\u0442\u0430\u043B\u0430\u0441\u044C \u043D\u0430 \u043C\u0435\u0441\u0442\u0435."],
      ["me", "\u042F \u043F\u0440\u043E\u0441\u0442\u043E \u0434\u043E\u0432\u0435\u0440\u0438\u043B\u0441\u044F \u0442\u0432\u043E\u0435\u043C\u0443 \u0432\u044B\u0441\u0442\u0440\u0435\u043B\u0443."],
      ["h", "\u0422\u0435\u0440\u043F\u0435\u043D\u0438\u0435 \u2014 \u0442\u043E\u0436\u0435 \u043E\u0440\u0443\u0436\u0438\u0435. \u0421\u044F\u0434\u044C \u0440\u044F\u0434\u043E\u043C, \u043F\u043E\u0434\u043E\u0436\u0434\u0451\u043C \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0443\u044E."]
    ]),
    chapter(1, [
      ["h", "\u041D\u0430 \u043A\u0440\u044B\u0448\u0435 \u0432\u0435\u0442\u0435\u0440, \u0438 \u0432\u0441\u0451 \u0441\u043B\u044B\u0448\u043D\u043E \u0437\u0430 \u043A\u0432\u0430\u0440\u0442\u0430\u043B \u0434\u0430\u043B\u044C\u0448\u0435."],
      ["me", "\u0427\u0442\u043E \u0442\u044B \u0441\u043B\u044B\u0448\u0438\u0448\u044C \u0441\u0435\u0439\u0447\u0430\u0441?"],
      ["h", "\u0422\u0432\u043E\u0451 \u0434\u044B\u0445\u0430\u043D\u0438\u0435. \u041E\u043D\u043E \u043C\u0435\u043D\u044F \u043F\u043E\u0447\u0435\u043C\u0443-\u0442\u043E \u043D\u0435 \u0440\u0430\u0437\u0434\u0440\u0430\u0436\u0430\u0435\u0442."]
    ]),
    chapter(2, [
      ["h", "\u041F\u0440\u0438\u0446\u0435\u043B \u0434\u0435\u0440\u0436\u0438\u0442 \u0446\u0435\u043B\u044C, \u043A\u043E\u0442\u043E\u0440\u043E\u0439 \u0435\u0449\u0451 \u043D\u0435\u0442. \u0410 \u044F \u0434\u0435\u0440\u0436\u0443 \u0432 \u0433\u043E\u043B\u043E\u0432\u0435 \u0442\u0432\u043E\u0439 \u043C\u0430\u0440\u0448\u0440\u0443\u0442."],
      ["me", "\u0427\u0442\u043E\u0431\u044B \u043F\u0440\u0438\u043A\u0440\u044B\u0442\u044C?"],
      ["h", "\u0427\u0442\u043E\u0431\u044B \u0437\u043D\u0430\u0442\u044C, \u043A\u0443\u0434\u0430 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0442\u044C\u0441\u044F. \u041D\u0435 \u043F\u043E\u0442\u0435\u0440\u044F\u0439\u0441\u044F."]
    ])
  ],
  zhuyuan: [
    chapter(0, [
      ["h", "\u0420\u0430\u043F\u043E\u0440\u0442 \u0441\u043E\u0441\u0442\u0430\u0432\u043B\u0435\u043D: \u043D\u0430\u0440\u0443\u0448\u0435\u043D\u0438\u0439 \u043D\u0435\u0442, \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u044B. \u0421\u043F\u0430\u0441\u0438\u0431\u043E \u0437\u0430 \u0441\u043B\u0443\u0436\u0431\u0443."],
      ["me", "\u0410 \u0431\u0435\u0437 \u0440\u0430\u043F\u043E\u0440\u0442\u0430?"],
      ["h", "\u0411\u0435\u0437 \u0440\u0430\u043F\u043E\u0440\u0442\u0430 \u2014 \u0441\u043F\u0430\u0441\u0438\u0431\u043E, \u0447\u0442\u043E \u0440\u044F\u0434\u043E\u043C. \u041F\u043E\u0441\u043B\u0435 \u0441\u043C\u0435\u043D\u044B \u0438\u0434\u0451\u043C \u0437\u0430 \u0440\u0430\u043C\u0435\u043D\u043E\u043C."]
    ]),
    chapter(1, [
      ["h", "\u041F\u0430\u0442\u0440\u0443\u043B\u044C \u0434\u043B\u0438\u043D\u043D\u044B\u0439, \u0430 \u0433\u043E\u0440\u043E\u0434 \u0432\u0441\u0451 \u0440\u0430\u0432\u043D\u043E \u043D\u0435 \u0441\u043F\u0438\u0442. \u0422\u044B \u0434\u0435\u0440\u0436\u0438\u0448\u044C\u0441\u044F \u043B\u0443\u0447\u0448\u0435 \u043C\u043D\u043E\u0433\u0438\u0445."],
      ["me", "\u042F \u0441\u0442\u0430\u0440\u0430\u044E\u0441\u044C."],
      ["h", "\u0417\u043D\u0430\u044E. \u0412\u043E\u0437\u044C\u043C\u0438 \u043C\u043E\u044E \u043A\u0443\u0440\u0442\u043A\u0443, \u043D\u0430 \u043C\u043E\u0441\u0442\u0443 \u0432\u0435\u0442\u0440\u0435\u043D\u043E."]
    ]),
    chapter(2, [
      ["h", "\u042F \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430 \u043E\u0442\u0432\u0435\u0447\u0430\u0442\u044C \u0437\u0430 \u0432\u0441\u0435\u0445. \u0410 \u043A\u0442\u043E \u043E\u0442\u0432\u0435\u0442\u0438\u0442 \u0437\u0430 \u043C\u0435\u043D\u044F \u2014 \u043D\u0435 \u0434\u0443\u043C\u0430\u043B\u0430."],
      ["me", "\u042F \u043C\u043E\u0433\u0443."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u0437\u0430\u043F\u043E\u043C\u043D\u0438: \u043F\u043E\u0441\u043B\u0435 \u0441\u043C\u0435\u043D\u044B \u044F \u0432\u0441\u0435\u0433\u0434\u0430 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u044E\u0441\u044C \u0441\u044E\u0434\u0430. \u041A \u0442\u0435\u0431\u0435."]
    ])
  ],
  asuna: [
    chapter(0, [
      ["h", "\u0422\u044B \u043F\u0440\u0438\u043A\u0440\u044B\u043B \u043C\u0435\u043D\u044F \u0432 \u0431\u043E\u044E! \u0418... \u0441\u043F\u0430\u0441\u0438\u0431\u043E, \u0447\u0442\u043E \u043D\u0435 \u0434\u0430\u043B \u043C\u043E\u0435\u0439 \u0444\u043E\u0440\u043C\u0435 \u0438\u0441\u043F\u0430\u0447\u043A\u0430\u0442\u044C\u0441\u044F."],
      ["me", "\u042D\u0442\u043E \u0431\u044B\u043B\u043E \u0432\u0430\u0436\u043D\u0435\u0435 \u043F\u043E\u0431\u0435\u0434\u044B?"],
      ["h", "\u041A\u043E\u043D\u0435\u0447\u043D\u043E! \u041B\u0430\u0434\u043D\u043E, \u043F\u043E\u0441\u043B\u0435 \u0431\u043E\u044F \u044F \u043F\u0440\u0438\u0433\u043E\u0442\u043E\u0432\u043B\u044E \u0447\u0442\u043E-\u043D\u0438\u0431\u0443\u0434\u044C \u0432\u043A\u0443\u0441\u043D\u043E\u0435."]
    ]),
    chapter(1, [
      ["h", "\u042F \u043B\u044E\u0431\u043B\u044E \u0433\u043E\u0442\u043E\u0432\u0438\u0442\u044C \u0434\u043B\u044F \u043C\u043D\u043E\u0433\u0438\u0445. \u041D\u043E \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u043D\u0430\u043A\u0440\u044B\u0442\u044C \u0441\u0442\u043E\u043B \u043D\u0430 \u0434\u0432\u043E\u0438\u0445."],
      ["me", "\u042F \u043F\u043E\u043C\u043E\u0433\u0443 \u043D\u0430\u0440\u0435\u0437\u0430\u0442\u044C."],
      ["h", "\u0422\u043E\u043B\u044C\u043A\u043E \u043D\u0435 \u0435\u0448\u044C \u0432\u0441\u0451 \u0434\u043E \u0433\u043E\u0442\u043E\u0432\u043D\u043E\u0441\u0442\u0438. \u0418 \u0434\u0435\u0440\u0436\u0438 \u0444\u0430\u0440\u0442\u0443\u043A, \u043E\u043D \u0442\u0435\u0431\u0435 \u0438\u0434\u0451\u0442."]
    ]),
    chapter(2, [
      ["h", "\u0412 \u0432\u0438\u0440\u0442\u0443\u0430\u043B\u044C\u043D\u043E\u043C \u043C\u0438\u0440\u0435 \u044F \u043C\u043D\u043E\u0433\u043E\u043C\u0443 \u043D\u0430\u0443\u0447\u0438\u043B\u0430\u0441\u044C. \u041D\u043E \u0434\u043E\u043C \u2014 \u044D\u0442\u043E \u043A\u043E\u0433\u0434\u0430 \u0440\u044F\u0434\u043E\u043C \u0442\u044B."],
      ["me", "\u0422\u043E\u0433\u0434\u0430 \u044F \u0434\u043E\u043C\u0430."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u0438 \u044F. \u041E\u0431\u0435\u0449\u0430\u044E \u0432\u0441\u0435\u0433\u0434\u0430 \u0436\u0434\u0430\u0442\u044C \u0442\u0435\u0431\u044F \u0437\u0430 \u044D\u0442\u0438\u043C \u0441\u0442\u043E\u043B\u043E\u043C."]
    ])
  ],
  echidna: [
    chapter(0, [
      ["h", "\u0422\u044B \u0432\u044B\u0436\u0438\u043B \u0442\u0430\u043C, \u0433\u0434\u0435 \u043C\u043D\u043E\u0433\u0438\u0435 \u0431\u044B \u043E\u0442\u0441\u0442\u0443\u043F\u0438\u043B\u0438. \u041B\u044E\u0431\u043E\u043F\u044B\u0442\u043D\u043E. \u041E\u0447\u0435\u043D\u044C \u043B\u044E\u0431\u043E\u043F\u044B\u0442\u043D\u043E."],
      ["me", "\u042D\u0442\u043E \u043A\u043E\u043C\u043F\u043B\u0438\u043C\u0435\u043D\u0442 \u043E\u0442 \u0432\u0435\u0434\u044C\u043C\u044B \u0436\u0430\u0434\u043D\u043E\u0441\u0442\u0438?"],
      ["h", "\u0410\u0432\u0430\u043D\u0441. \u042F \u0445\u043E\u0447\u0443 \u0443\u0437\u043D\u0430\u0442\u044C \u043E \u0442\u0435\u0431\u0435 \u0431\u043E\u043B\u044C\u0448\u0435. \u041F\u0440\u0438\u0441\u044F\u0434\u044C, \u0447\u0430\u0439 \u043D\u0435 \u043E\u0442\u0440\u0430\u0432\u043B\u0435\u043D."]
    ]),
    chapter(1, [
      ["h", "\u0412 \u043C\u043E\u0435\u0439 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0435 \u0442\u044B\u0441\u044F\u0447\u0438 \u0438\u0441\u0442\u043E\u0440\u0438\u0439. \u0422\u0432\u043E\u044F \u043F\u043E\u043A\u0430 \u043A\u043E\u0440\u043E\u0442\u043A\u0430\u044F, \u043D\u043E \u044F \u0435\u0451 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u043E\u043D\u0438\u0440\u0443\u044E."],
      ["me", "\u0427\u0442\u043E \u0442\u044B \u0445\u043E\u0447\u0435\u0448\u044C \u0432\u0437\u0430\u043C\u0435\u043D?"],
      ["h", "\u0421\u043E\u0432\u0441\u0435\u043C \u043D\u0435\u043C\u043D\u043E\u0433\u043E. \u041E\u0441\u0442\u0430\u043D\u044C\u0441\u044F \u043D\u0430 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0443\u044E \u0433\u043B\u0430\u0432\u0443."]
    ]),
    chapter(2, [
      ["h", "\u0416\u0430\u0434\u043D\u043E\u0441\u0442\u044C \u0443 \u043C\u0435\u043D\u044F \u0442\u0438\u0445\u0430\u044F. \u042F \u043F\u0440\u043E\u0448\u0443 \u043B\u0438\u0448\u044C \u0442\u043E, \u0447\u0435\u0433\u043E \u0435\u0449\u0451 \u043D\u0435 \u0441\u043A\u0430\u0437\u0430\u043B\u0430."],
      ["me", "\u0418 \u0447\u0435\u0433\u043E \u0436\u0435?"],
      ["h", "\u0427\u0442\u043E\u0431\u044B \u0442\u044B \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u043B\u0441\u044F. \u0412\u0441\u0435\u0433\u0434\u0430. \u042D\u0442\u043E \u043C\u043E\u044F \u0435\u0434\u0438\u043D\u0441\u0442\u0432\u0435\u043D\u043D\u0430\u044F \u0441\u043B\u0430\u0431\u043E\u0441\u0442\u044C."]
    ])
  ],
  emilia: [
    chapter(0, [
      ["h", "\u0422\u044B \u0442\u0430\u043A\u043E\u0439 \u0441\u043C\u0435\u043B\u044B\u0439! \u042F \u0440\u0430\u0441\u0442\u0435\u0440\u044F\u043B\u0430\u0441\u044C, \u0430 \u0442\u044B \u043D\u0435 \u0434\u0430\u043B \u043C\u0435\u043D\u044F \u0432 \u043E\u0431\u0438\u0434\u0443."],
      ["me", "\u0422\u044B \u0441\u0430\u043C\u0430 \u0441\u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0441\u044C, \u044F \u043F\u0440\u043E\u0441\u0442\u043E \u0431\u044B\u043B \u0440\u044F\u0434\u043E\u043C."],
      ["h", "\u0412\u0441\u0451 \u0440\u0430\u0432\u043D\u043E \u0441\u043F\u0430\u0441\u0438\u0431\u043E. \u041F\u043E\u0439\u0434\u0451\u043C \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0438\u043C, \u043A\u0430\u043A \u043F\u0430\u0434\u0430\u044E\u0442 \u0441\u043D\u0435\u0436\u0438\u043D\u043A\u0438?"]
    ]),
    chapter(1, [
      ["h", "\u041C\u043E\u0438 \u0434\u0443\u0445\u0438 \u0432\u0441\u0435\u0433\u0434\u0430 \u0441\u043E \u043C\u043D\u043E\u0439. \u0418 \u0438\u043C, \u043A\u0430\u0436\u0435\u0442\u0441\u044F, \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0442\u0432\u043E\u044F \u043A\u043E\u043C\u043F\u0430\u043D\u0438\u044F."],
      ["me", "\u041E\u043D\u0438 \u0443 \u0442\u0435\u0431\u044F \u0441\u0442\u0440\u043E\u0433\u0438\u0435?"],
      ["h", "\u041D\u0435\u043C\u043D\u043E\u0433\u043E. \u041D\u043E \u0435\u0441\u043B\u0438 \u0442\u044B \u0443\u043B\u044B\u0431\u043D\u0451\u0448\u044C\u0441\u044F, \u043E\u043D\u0438 \u043F\u0440\u043E\u0441\u0442\u044F\u0442 \u0432\u0441\u0451."]
    ]),
    chapter(2, [
      ["h", "\u042F \u0434\u043E\u043B\u0433\u043E \u0431\u043E\u044F\u043B\u0430\u0441\u044C, \u0447\u0442\u043E \u043C\u0435\u043D\u044F \u043F\u0440\u0438\u043C\u0443\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0437\u0430 \u0432\u043D\u0435\u0448\u043D\u043E\u0441\u0442\u044C."],
      ["me", "\u0410 \u043C\u0435\u043D\u044F?"],
      ["h", "\u0422\u0435\u0431\u044F \u044F \u043F\u0440\u0438\u043D\u044F\u043B\u0430 \u0441\u0440\u0430\u0437\u0443. \u0422\u044B \u0434\u043E\u0431\u0440\u044B\u0439. \u041E\u0441\u0442\u0430\u043D\u044C\u0441\u044F, \u043F\u043E\u0436\u0430\u043B\u0443\u0439\u0441\u0442\u0430."]
    ])
  ],
  gura: [
    chapter(0, [
      ["h", "\u0410! \u0422\u044B \u0442\u043E\u0436\u0435 \u0430\u043A\u0443\u043B\u0430? \u041D\u0435\u0442? \u0416\u0430\u043B\u044C. \u041D\u043E \u0434\u0435\u0440\u0451\u0448\u044C\u0441\u044F \u043A\u0440\u0443\u0442\u043E!"],
      ["me", "\u0421\u0442\u0430\u0440\u0430\u044E\u0441\u044C. \u0422\u044B \u0431\u044B\u043B\u0430 \u0431\u044B\u0441\u0442\u0440\u0435\u0435."],
      ["h", "\u0425\u0438-\u0445\u0438. \u041F\u043E\u0441\u043B\u0435 \u0431\u043E\u044F \u043F\u043E\u043B\u0430\u0433\u0430\u0435\u0442\u0441\u044F \u043F\u0435\u0440\u0435\u043A\u0443\u0441. \u0423 \u043C\u0435\u043D\u044F \u0435\u0441\u0442\u044C \u0447\u0438\u043F\u0441\u044B... \u0431\u044B\u043B\u0438."]
    ]),
    chapter(1, [
      ["h", "\u0418\u043D\u043E\u0433\u0434\u0430 \u044F \u043F\u043B\u044B\u0432\u0443 \u043E\u0434\u043D\u0430, \u0447\u0442\u043E\u0431\u044B \u043D\u0438\u043A\u0442\u043E \u043D\u0435 \u0432\u0438\u0434\u0435\u043B, \u043A\u0430\u043A \u044F \u0441\u043A\u0443\u0447\u0430\u044E."],
      ["me", "\u041F\u043E \u043A\u043E\u043C\u0443 \u0441\u043A\u0443\u0447\u0430\u0435\u0448\u044C?"],
      ["h", "\u041D\u0435 \u0441\u043A\u0430\u0436\u0443! \u041B\u0430\u0434\u043D\u043E... \u043F\u043E \u0442\u0435\u0431\u0435. \u041D\u043E \u044D\u0442\u043E \u0441\u0435\u043A\u0440\u0435\u0442, \u043F\u043E\u043D\u044F\u043B?"]
    ]),
    chapter(2, [
      ["h", "\u0410\u043A\u0443\u043B\u044B \u0434\u043E\u043B\u0433\u043E \u043F\u043E\u043C\u043D\u044F\u0442 \u0442\u0435\u0445, \u043A\u0442\u043E \u0431\u044B\u043B \u0434\u043E\u0431\u0440. \u042F \u0442\u043E\u0436\u0435."],
      ["me", "\u042D\u0442\u043E \u043D\u0430\u0434\u043E\u043B\u0433\u043E?"],
      ["h", "\u041D\u0430\u0432\u0441\u0435\u0433\u0434\u0430! \u0422\u0430\u043A \u0447\u0442\u043E \u043F\u043B\u044B\u0432\u0438 \u0440\u044F\u0434\u043E\u043C \u0438 \u043D\u0435 \u043E\u0442\u0441\u0442\u0430\u0432\u0430\u0439, \u043B\u0430\u0434\u043D\u043E?"]
    ])
  ],
  makima: [
    chapter(0, [
      ["h", "\u0422\u044B \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u043B \u0432\u0441\u0451, \u043A\u0430\u043A \u044F \u0438 \u043E\u0436\u0438\u0434\u0430\u043B\u0430. \u0425\u043E\u0440\u043E\u0448\u0438\u0439 \u043F\u0451\u0441."],
      ["me", "\u042D\u0442\u043E \u0431\u044B\u043B\u0430 \u043D\u0435 \u043A\u043E\u043C\u0430\u043D\u0434\u0430, \u0430 \u043F\u0440\u043E\u0441\u044C\u0431\u0430."],
      ["h", "\u0415\u0449\u0451 \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043D\u0435\u0435. \u0421\u044F\u0434\u044C \u0440\u044F\u0434\u043E\u043C. \u042F \u043B\u044E\u0431\u043B\u044E \u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043D\u0430 \u0442\u0435\u0445, \u043A\u0442\u043E \u0443\u043C\u0435\u0435\u0442 \u0434\u0443\u043C\u0430\u0442\u044C."]
    ]),
    chapter(1, [
      ["h", "\u042F \u0432\u0438\u0436\u0443 \u043B\u044E\u0434\u0435\u0439 \u043D\u0430\u0441\u043A\u0432\u043E\u0437\u044C. \u0421 \u0442\u043E\u0431\u043E\u0439 \u043F\u043E\u0447\u0435\u043C\u0443-\u0442\u043E \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u043D\u0435 \u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C, \u0430 \u0441\u043B\u0443\u0448\u0430\u0442\u044C."],
      ["me", "\u0427\u0442\u043E \u0442\u044B \u0441\u043B\u044B\u0448\u0438\u0448\u044C?"],
      ["h", "\u0420\u043E\u0432\u043D\u044B\u0439 \u043F\u0443\u043B\u044C\u0441. \u0420\u0435\u0434\u043A\u0438\u0439 \u0441\u043B\u0443\u0447\u0430\u0439. \u041D\u0435 \u0440\u0430\u0437\u043E\u0447\u0430\u0440\u0443\u0439 \u043C\u0435\u043D\u044F."]
    ]),
    chapter(2, [
      ["h", "\u0412\u0441\u0435 \u0432\u043E\u043A\u0440\u0443\u0433 \u043B\u0438\u0431\u043E \u0431\u043E\u044F\u0442\u0441\u044F \u043C\u0435\u043D\u044F, \u043B\u0438\u0431\u043E \u0445\u043E\u0442\u044F\u0442 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C."],
      ["me", "\u0410 \u043A\u0442\u043E \u044F?"],
      ["h", "\u0422\u043E\u0442, \u043A\u0442\u043E \u043E\u0441\u0442\u0430\u0451\u0442\u0441\u044F. \u0421\u0435\u0433\u043E\u0434\u043D\u044F \u0438, \u043F\u043E\u0436\u0430\u043B\u0443\u0439, \u0432\u0441\u0435\u0433\u0434\u0430."]
    ])
  ],
  marin: [
    chapter(0, [
      ["h", "\u0422\u044B \u0432\u0438\u0434\u0435\u043B, \u043A\u0430\u043A \u044F \u0434\u0435\u0440\u0436\u0430\u043B\u0430\u0441\u044C \u0432 \u0431\u043E\u044E? \u042D\u0442\u043E \u0431\u044B\u043B\u043E \u043F\u0440\u044F\u043C\u043E \u043A\u0430\u043A \u0432 \u0430\u043D\u0438\u043C\u0435!"],
      ["me", "\u0422\u044B \u0431\u044B\u043B\u0430 \u043D\u0430 \u0432\u044B\u0441\u043E\u0442\u0435."],
      ["h", "\u0410\u0433\u0430! \u0417\u043D\u0430\u0447\u0438\u0442, \u043F\u043E\u0441\u043B\u0435 \u043F\u043E\u0431\u0435\u0434\u044B \u0438\u0434\u0451\u043C \u0437\u0430 \u043F\u043E\u043A\u0443\u043F\u043A\u0430\u043C\u0438... \u0438\u043B\u0438 \u043F\u0440\u043E\u0441\u0442\u043E \u043F\u043E\u0433\u0443\u043B\u044F\u0435\u043C?"]
    ]),
    chapter(1, [
      ["h", "\u042F \u043B\u044E\u0431\u043B\u044E \u043F\u0435\u0440\u0435\u0432\u043E\u043F\u043B\u043E\u0449\u0430\u0442\u044C\u0441\u044F, \u043D\u043E \u0434\u043E\u043C\u0430 \u0432\u0441\u0435\u0433\u0434\u0430 \u044F \u043D\u0430\u0441\u0442\u043E\u044F\u0449\u0430\u044F. \u0412\u043E\u0442 \u0442\u0430\u043A\u0430\u044F, \u0432 \u0444\u0443\u0442\u0431\u043E\u043B\u043A\u0435."],
      ["me", "\u041C\u043D\u0435 \u043D\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u044D\u0442\u0430 \u0432\u0435\u0440\u0441\u0438\u044F."],
      ["h", "\u041F\u0440\u0430\u0432\u0434\u0430? \u0422\u043E\u0433\u0434\u0430 \u043E\u0441\u0442\u0430\u0432\u0430\u0439\u0441\u044F, \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0438\u043C \u0447\u0442\u043E-\u043D\u0438\u0431\u0443\u0434\u044C \u0432\u043C\u0435\u0441\u0442\u0435?"]
    ]),
    chapter(2, [
      ["h", "\u041A\u043E\u0441\u0442\u044E\u043C \u0441\u0438\u0434\u0438\u0442 \u0438\u0434\u0435\u0430\u043B\u044C\u043D\u043E \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0434\u0438\u043D \u0432\u0435\u0447\u0435\u0440. \u0410 \u0442\u044B \u0440\u044F\u0434\u043E\u043C \u2014 \u0432\u0441\u0435\u0433\u0434\u0430 \u043A\u0430\u043A \u043D\u0430\u0434\u043E."],
      ["me", "\u0414\u0430\u0436\u0435 \u0431\u0435\u0437 \u043A\u043E\u0441\u0442\u044E\u043C\u0430?"],
      ["h", "\u041E\u0441\u043E\u0431\u0435\u043D\u043D\u043E \u0431\u0435\u0437! \u041D\u0435 \u0441\u043C\u043E\u0442\u0440\u0438 \u0442\u0430\u043A, \u044F \u0436\u0435 \u043A\u0440\u0430\u0441\u043D\u0435\u044E!"]
    ])
  ],
  rem: [
    chapter(0, [
      ["h", "\u0412\u044B \u0431\u044B\u043B\u0438 \u0442\u0430\u043A \u043C\u0443\u0436\u0435\u0441\u0442\u0432\u0435\u043D\u043D\u044B \u0432 \u0431\u043E\u044E. \u041F\u043E\u0437\u0432\u043E\u043B\u044C\u0442\u0435... \u044F \u043F\u043E\u0434\u0435\u0440\u0436\u0443 \u0432\u0430\u0448\u0443 \u0440\u0443\u043A\u0443?"],
      ["me", "\u0414\u0435\u0440\u0436\u0438, \u043A\u043E\u043D\u0435\u0447\u043D\u043E."],
      ["h", "\u0421\u043F\u0430\u0441\u0438\u0431\u043E. \u042F \u043F\u0440\u0438\u0433\u043E\u0442\u043E\u0432\u043B\u044E \u0447\u0430\u0439 \u0438 \u043F\u0440\u043E\u0441\u043B\u0435\u0436\u0443, \u0447\u0442\u043E\u0431\u044B \u0432\u044B \u043E\u0442\u0434\u043E\u0445\u043D\u0443\u043B\u0438."]
    ]),
    chapter(1, [
      ["h", "\u0423\u0442\u0440\u043E \u044F \u0432\u0441\u0435\u0433\u0434\u0430 \u0432\u0441\u0442\u0440\u0435\u0447\u0430\u044E \u0440\u0430\u043D\u044C\u0448\u0435 \u0432\u0441\u0435\u0445. \u0410 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0436\u0434\u0430\u043B\u0430, \u043A\u043E\u0433\u0434\u0430 \u043F\u0440\u043E\u0441\u043D\u0451\u0442\u0435\u0441\u044C \u0432\u044B."],
      ["me", "\u041F\u043E\u0447\u0435\u043C\u0443?"],
      ["h", "\u0427\u0442\u043E\u0431\u044B \u043F\u0435\u0440\u0432\u044B\u043C \u0434\u0435\u043B\u043E\u043C \u0443\u0432\u0438\u0434\u0435\u0442\u044C \u0432\u0430\u0448\u0443 \u0443\u043B\u044B\u0431\u043A\u0443. \u042D\u0442\u043E\u0433\u043E \u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u0434\u043B\u044F \u0441\u0447\u0430\u0441\u0442\u044C\u044F."]
    ]),
    chapter(2, [
      ["h", "\u041C\u043E\u0439 \u0440\u043E\u0433... \u044F \u0431\u043E\u044F\u043B\u0430\u0441\u044C, \u0447\u0442\u043E \u0432\u044B \u0431\u0443\u0434\u0435\u0442\u0435 \u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0438\u043D\u0430\u0447\u0435."],
      ["me", "\u0422\u044B \u043E\u0441\u0442\u0430\u0451\u0448\u044C\u0441\u044F \u0441\u043E\u0431\u043E\u0439."],
      ["h", "\u0422\u043E\u0433\u0434\u0430 \u044F \u0431\u0443\u0434\u0443 \u0440\u044F\u0434\u043E\u043C. \u0412\u0441\u0435\u0433\u0434\u0430, \u0435\u0441\u043B\u0438 \u0432\u044B \u043F\u043E\u0437\u0432\u043E\u043B\u0438\u0442\u0435."]
    ])
  ],
  yoruichi: [
    chapter(0, [
      ["h", "\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u0435\u0434\u043B\u0435\u043D\u043D\u043E, \u043C\u0430\u043B\u044B\u0448! \u041D\u043E \u0443\u0434\u0430\u0440 \u043D\u0435\u043F\u043B\u043E\u0445\u043E\u0439. \u0411\u044B\u0441\u0442\u0440\u043E \u0443\u0447\u0438\u0448\u044C\u0441\u044F."],
      ["me", "\u0422\u044B \u043F\u0440\u043E\u0441\u0442\u043E \u043D\u0435\u0443\u043B\u043E\u0432\u0438\u043C\u0430\u044F."],
      ["h", "\u0425\u0430! \u041F\u043E\u0441\u043B\u0435 \u0431\u043E\u044F \u043D\u0430 \u043A\u0440\u044B\u0448\u0443. \u0422\u0430\u043C \u043B\u0443\u0447\u0448\u0438\u0439 \u0432\u0438\u0434 \u0438 \u043D\u0438\u043A\u0442\u043E \u043D\u0435 \u043F\u043E\u043C\u0435\u0448\u0430\u0435\u0442."]
    ]),
    chapter(1, [
      ["h", "\u042F \u043F\u0440\u0438\u0432\u044B\u043A\u043B\u0430 \u0438\u0441\u0447\u0435\u0437\u0430\u0442\u044C \u0440\u0430\u043D\u044C\u0448\u0435, \u0447\u0435\u043C \u043C\u0435\u043D\u044F \u0437\u0430\u043C\u0435\u0442\u044F\u0442. \u0410 \u0442\u044B \u0432\u0441\u0451 \u0432\u0440\u0435\u043C\u044F \u043D\u0430\u0445\u043E\u0434\u0438\u0448\u044C."],
      ["me", "\u041C\u043E\u0436\u0435\u0442, \u043F\u0440\u043E\u0441\u0442\u043E \u0441\u043C\u043E\u0442\u0440\u044E \u0432\u043D\u0438\u043C\u0430\u0442\u0435\u043B\u044C\u043D\u0435\u0435."],
      ["h", "\u0412\u043D\u0438\u043C\u0430\u0442\u0435\u043B\u044C\u043D\u044B\u0439, \u0437\u043D\u0430\u0447\u0438\u0442. \u0421\u0430\u0434\u0438\u0441\u044C \u0440\u044F\u0434\u043E\u043C, \u0440\u0430\u0441\u0441\u043A\u0430\u0436\u0443 \u043F\u0430\u0440\u0443 \u0438\u0441\u0442\u043E\u0440\u0438\u0439."]
    ]),
    chapter(2, [
      ["h", "\u0411\u043E\u0433\u0438\u043D\u044F \u0432\u0441\u043F\u044B\u0448\u043A\u0438 \u043D\u0438\u0433\u0434\u0435 \u043D\u0435 \u0437\u0430\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u0442\u0441\u044F. \u0418 \u0432\u0441\u0451 \u0436\u0435 \u044F \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u044E\u0441\u044C \u0441\u044E\u0434\u0430."],
      ["me", "\u041A\u043E \u043C\u043D\u0435?"],
      ["h", "\u041D\u0435 \u043D\u0430\u0433\u043B\u0435\u0439. \u041D\u043E \u0434\u0430 \u2014 \u043A \u0442\u0435\u0431\u0435. \u041F\u043E\u0439\u043C\u0430\u0439, \u0435\u0441\u043B\u0438 \u0441\u043C\u043E\u0436\u0435\u0448\u044C!"]
    ])
  ]
};

// server/bonds.ts
function heroineArt(heroineId) {
  const card = CARDS.find((c) => c.heroine === heroineId);
  return card?.art ?? "";
}
async function bondsView(store, playerId) {
  const winRows = await store.all("SELECT heroine_id, wins FROM heroine_wins WHERE player_id = ?1", playerId);
  const winsBy = new Map(winRows.map((r) => [r.heroine_id, r.wins]));
  const readRows = await store.all("SELECT heroine_id, chapter FROM bond_reads WHERE player_id = ?1", playerId);
  const readSet = new Set(readRows.map((r) => `${r.heroine_id}:${r.chapter}`));
  const ownedRows = await store.all("SELECT card_id FROM album WHERE player_id = ?1", playerId);
  const ownedHeroines = new Set(ownedRows.map((r) => CARD_BY_ID.get(r.card_id)?.heroine).filter((h) => !!h));
  const list = [];
  let totalUnread = 0;
  let readCount = 0;
  for (const h of HEROINES) {
    const chaptersDef = BOND_CHATS[h.id];
    if (!chaptersDef)
      continue;
    const wins = winsBy.get(h.id) ?? 0;
    const owned = ownedHeroines.has(h.id);
    if (!owned && wins === 0)
      continue;
    let unread = 0;
    const chapters = chaptersDef.map((c, i) => {
      const n = i + 1;
      const read = readSet.has(`${h.id}:${n}`);
      const unlocked = wins >= c.needWins;
      if (unlocked && !read)
        unread++;
      if (read)
        readCount++;
      return {
        n,
        title: c.title,
        subtitle: c.subtitle,
        needWins: c.needWins,
        sparks: c.sparks,
        echo: c.echo,
        unlocked,
        read
      };
    });
    totalUnread += unread;
    list.push({
      heroineId: h.id,
      name: h.name,
      title: h.title,
      kanji: h.kanji,
      accent: h.accent,
      art: heroineArt(h.id),
      owned,
      wins,
      unread,
      chapters
    });
  }
  list.sort((a, b) => {
    if (a.unread !== b.unread)
      return b.unread - a.unread;
    if (a.wins !== b.wins)
      return b.wins - a.wins;
    return a.name.localeCompare(b.name, "ru");
  });
  return {
    heroines: list,
    totalUnread,
    readCount,
    totalChapters: HEROINES.length * BOND_NEEDS.length
  };
}
async function openBond(store, playerId, heroineId, chapter) {
  const heroine = HEROINE_BY_ID.get(heroineId);
  const defs = BOND_CHATS[heroineId];
  if (!heroine || !defs)
    throw new ApiError(404, "\u0413\u0435\u0440\u043E\u0438\u043D\u044F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > defs.length) {
    throw new ApiError(400, "\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0433\u043B\u0430\u0432\u0430 \u0431\u043E\u043D\u0434\u0430");
  }
  const def = defs[chapter - 1];
  const winRow = await store.get("SELECT wins FROM heroine_wins WHERE player_id = ?1 AND heroine_id = ?2", playerId, heroineId);
  const wins = winRow?.wins ?? 0;
  if (wins < def.needWins) {
    throw new ApiError(400, `\u0413\u043B\u0430\u0432\u0430 \u043E\u0442\u043A\u0440\u043E\u0435\u0442\u0441\u044F \u043F\u043E\u0441\u043B\u0435 ${def.needWins} \u043F\u043E\u0431\u0435\u0434 \u0441 \u044D\u0442\u043E\u0439 \u0433\u0435\u0440\u043E\u0438\u043D\u0435\u0439 (\u0441\u0435\u0439\u0447\u0430\u0441 ${wins})`);
  }
  const firstRead = await store.runChanges("INSERT OR IGNORE INTO bond_reads (player_id, heroine_id, chapter, at) VALUES (?1, ?2, ?3, ?4)", playerId, heroineId, chapter, Date.now()) > 0;
  let gained = { sparks: 0, echo: 0 };
  if (firstRead) {
    await creditSparks(store, playerId, def.sparks, "bond", `${heroineId}:${chapter}`);
    if (def.echo > 0)
      await addEcho(store, playerId, def.echo);
    gained = { sparks: def.sparks, echo: def.echo };
  }
  const fresh = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  return {
    heroineId,
    heroineName: heroine.name,
    chapter,
    title: def.title,
    firstRead,
    gained,
    sparks: fresh?.sparks ?? 0,
    echo: await getEcho(store, playerId),
    wins,
    messages: def.messages
  };
}
async function bondEvent(store, playerId, cardIds) {
  const heroines = new Set(cardIds.map((id) => CARD_BY_ID.get(id)?.heroine ?? id.replace(/-\d+$/, "")));
  for (const heroineId of heroines) {
    if (!HEROINE_BY_ID.has(heroineId))
      continue;
    await store.run(`INSERT INTO heroine_wins (player_id, heroine_id, wins, updated_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT(player_id, heroine_id) DO UPDATE SET wins = wins + 1, updated_at = excluded.updated_at`, playerId, heroineId, Date.now());
  }
}

// server/battle-worker.ts
var MAX_TEAM = 3;
var FIRST_SEED = 1e6;
async function getTeam(store, playerId) {
  const row = await store.get("SELECT slots FROM teams WHERE player_id = ?1", playerId);
  const slots = row ? JSON.parse(row.slots) : [null, null, null];
  while (slots.length < MAX_TEAM)
    slots.push(null);
  return { slots: slots.slice(0, MAX_TEAM) };
}
async function setTeam(store, playerId, instanceIds) {
  if (!Array.isArray(instanceIds))
    throw new ApiError(400, "\u041D\u0443\u0436\u0435\u043D \u043C\u0430\u0441\u0441\u0438\u0432 instanceIds");
  if (instanceIds.length === 0 || instanceIds.length > MAX_TEAM) {
    throw new ApiError(400, `\u041E\u0442\u0440\u044F\u0434 \u2014 \u043E\u0442 1 \u0434\u043E ${MAX_TEAM} \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A`);
  }
  if (new Set(instanceIds).size !== instanceIds.length)
    throw new ApiError(400, "\u0414\u0443\u0431\u043B\u0438\u043A\u0430\u0442\u044B \u0432 \u043E\u0442\u0440\u044F\u0434\u0435");
  const rows = await store.all(`SELECT id, card_id FROM instances WHERE player_id = ?1`, playerId);
  const owned = new Map(rows.map((r) => [r.id, r.card_id]));
  for (const id of instanceIds) {
    if (!owned.has(id))
      throw new ApiError(403, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u0432 \u0438\u043D\u0432\u0435\u043D\u0442\u0430\u0440\u0435");
    if (!getCardDef(owned.get(id)))
      throw new ApiError(400, "\u0423 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u043D\u0435\u0442 \u0431\u043E\u0435\u0432\u044B\u0445 \u0441\u0442\u0430\u0442\u043E\u0432");
  }
  const slots = [...instanceIds];
  while (slots.length < MAX_TEAM)
    slots.push(null);
  await store.run(`INSERT INTO teams (player_id, slots) VALUES (?1, ?2)
     ON CONFLICT(player_id) DO UPDATE SET slots = excluded.slots`, playerId, JSON.stringify(slots));
  return { slots };
}
async function heroSpec(store, playerId, instanceId, cardId, i) {
  const def = getCardDef(cardId);
  if (!def)
    throw new ApiError(400, `\u041D\u0435\u0442 \u0441\u0442\u0430\u0442\u043E\u0432 \u0434\u043B\u044F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 ${cardId}`);
  const card = CARD_BY_ID.get(cardId);
  const [prog, rank] = await Promise.all([
    store.get("SELECT level FROM card_progress WHERE instance_id = ?1", instanceId).then((r) => r?.level ?? 1),
    rankOf(store, playerId, cardId)
  ]);
  return {
    uid: `h${i}`,
    name: card?.name ?? def.id,
    side: "team",
    kind: "hero",
    art: card?.art,
    cardId,
    heroineId: card?.heroine,
    stats: statsWithProgress(def.stats, prog, rank),
    basic: { id: `${def.id}-basic`, name: "\u0411\u0430\u0437\u043E\u0432\u0430\u044F \u0430\u0442\u0430\u043A\u0430", kind: "damage", power: 1, cost: 0 },
    active: { ...def.active, cost: 50 }
  };
}
function synergyFor(store, instanceIds, owned) {
  const members = [];
  for (const id of instanceIds) {
    const cardId = owned.get(id);
    if (!cardId)
      continue;
    const card = CARD_BY_ID.get(cardId);
    if (!card)
      continue;
    members.push({ role: ROLE_OF[card.heroine] ?? "striker", series: card.heroine ? seriesOf(card.heroine) : "", tags: card.tags });
  }
  return synergyStatsMul(members);
}
function seriesOf(heroineId) {
  const h = HEROINE_BY_ID.get(heroineId);
  return h?.series ?? "";
}
function freshSeed(playerId) {
  let h = FIRST_SEED;
  for (let i = 0;i < playerId.length; i++)
    h = Math.imul(h ^ playerId.charCodeAt(i), 2654435761) >>> 0;
  return (h ^ Date.now()) >>> 0 || FIRST_SEED;
}
async function strongestInstances(store, playerId) {
  const rows = await store.all(`SELECT i.id FROM instances i
     LEFT JOIN card_progress cp ON cp.instance_id = i.id
     LEFT JOIN card_ranks cr ON cr.player_id = i.player_id AND cr.card_id = i.card_id
     WHERE i.player_id = ?1
     ORDER BY COALESCE(cr.rank, 1) DESC, COALESCE(cp.level, 1) DESC, i.acquired_at ASC
     LIMIT ${MAX_TEAM}`, playerId);
  return rows.map((r) => r.id);
}
function stageKey(stageId, difficulty) {
  return difficulty === "normal" ? stageId : `${stageId}:${difficulty}`;
}
function parseStageKey(key) {
  const idx = key.lastIndexOf(":");
  if (idx < 0)
    return { stageId: key, difficulty: "normal" };
  const d = difficultyDef(key.slice(idx + 1));
  return d ? { stageId: key.slice(0, idx), difficulty: d.id } : { stageId: key, difficulty: "normal" };
}
function firstClearReward(baseReward, difficulty) {
  const diff = difficultyDef(difficulty) ?? DIFFICULTIES[0];
  return Math.round(baseReward * diff.rewardMul);
}
function repeatReward(baseReward, difficulty) {
  const diff = difficultyDef(difficulty) ?? DIFFICULTIES[0];
  return Math.max(REPEAT_REWARD_MIN, Math.round(baseReward * REPEAT_REWARD_MUL * diff.rewardMul));
}
async function startBattleApi(store, playerId, stageId, difficulty = "normal") {
  const stage = getStage(stageId);
  if (!stage)
    throw new ApiError(404, "\u042D\u0442\u0430\u043F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  const diff = difficultyDef(difficulty);
  if (!diff)
    throw new ApiError(400, "\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u0430\u044F \u0441\u043B\u043E\u0436\u043D\u043E\u0441\u0442\u044C");
  const tower = getTowerStage(stageId);
  if (tower && diff.id !== "normal")
    throw new ApiError(400, "\u0412 \u0431\u0430\u0448\u043D\u0435 \u043E\u0434\u043D\u0430 \u0441\u043B\u043E\u0436\u043D\u043E\u0441\u0442\u044C");
  if (tower) {
    const cleared = await towerProgressOf(store, playerId);
    if (tower.floor > cleared + 1)
      throw new ApiError(400, "\u042D\u0442\u0430\u0436 \u0431\u0430\u0448\u043D\u0438 \u0435\u0449\u0451 \u0437\u0430\u043A\u0440\u044B\u0442");
  }
  if (!tower && diff.order > 1) {
    const prev = DIFFICULTIES.find((d) => d.order === diff.order - 1);
    const ok = await store.get("SELECT 1 AS x FROM stage_clears WHERE player_id = ?1 AND stage_id = ?2 AND difficulty = ?3", playerId, stageId, prev.id);
    if (!ok)
      throw new ApiError(400, `\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043F\u0440\u043E\u0439\u0434\u0438 \u0441\u043B\u043E\u0436\u043D\u043E\u0441\u0442\u044C \xAB${prev.title}\xBB`);
  }
  const team = await getTeam(store, playerId);
  let instanceIds = team.slots.filter((s) => !!s);
  let defaultTeam = false;
  if (instanceIds.length === 0) {
    instanceIds = await strongestInstances(store, playerId);
    if (instanceIds.length === 0)
      throw new ApiError(400, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0441\u043E\u0431\u0435\u0440\u0438 \u043E\u0442\u0440\u044F\u0434");
    defaultTeam = true;
  }
  const rows = await store.all(`SELECT id, card_id FROM instances WHERE player_id = ?1`, playerId);
  const owned = new Map(rows.map((r) => [r.id, r.card_id]));
  const heroes = await Promise.all(instanceIds.map(async (id, i) => {
    const cardId = owned.get(id);
    if (!cardId)
      throw new ApiError(403, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u0432 \u0438\u043D\u0432\u0435\u043D\u0442\u0430\u0440\u0435");
    return heroSpec(store, playerId, id, cardId, i);
  }));
  const seed = freshSeed(playerId);
  await questEvent(store, playerId, "battle");
  const synergy = synergyFor(store, instanceIds, owned);
  const enemySpecs = tower ? towerEnemySpecs(tower) : enemySpecsFor(stage, diff.enemyMul);
  const state = startBattle({ seed, team: heroes, enemies: enemySpecs, synergy });
  state.teamInstanceIds = instanceIds;
  const battleId = `b-${seed.toString(36)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await store.run(`INSERT INTO battle_states (battle_id, player_id, stage_id, state, seq, status, created_at)
     VALUES (?1, ?2, ?3, ?4, 0, 'active', ?5)`, battleId, playerId, stageKey(stageId, diff.id), JSON.stringify(state), Date.now());
  return { battleId, state, stageId, defaultTeam };
}
async function battleView(store, playerId, battleId) {
  const row = await store.get("SELECT * FROM battle_states WHERE battle_id = ?1", battleId);
  if (!row || row.player_id !== playerId)
    throw new ApiError(404, "\u0411\u043E\u0439 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  return {
    battleId: row.battle_id,
    stageId: parseStageKey(row.stage_id).stageId,
    status: row.status,
    state: JSON.parse(row.state)
  };
}
async function battleAction(store, playerId, battleId, action) {
  const row = await store.get("SELECT * FROM battle_states WHERE battle_id = ?1", battleId);
  if (!row || row.player_id !== playerId)
    throw new ApiError(404, "\u0411\u043E\u0439 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  if (row.status !== "active")
    throw new ApiError(409, "\u0411\u043E\u0439 \u0443\u0436\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D");
  const state = JSON.parse(row.state);
  const teamRow = await store.get("SELECT slots FROM teams WHERE player_id = ?1", playerId);
  const slotIds = (teamRow ? JSON.parse(teamRow.slots) : []).filter((s) => !!s);
  const battleInstanceIds = state.teamInstanceIds && state.teamInstanceIds.length > 0 ? state.teamInstanceIds : slotIds;
  let events;
  try {
    const r = applyAction(state, action);
    events = r.events;
  } catch (err) {
    if (err instanceof BattleRuleError)
      throw new ApiError(400, err.message);
    throw err;
  }
  const stepSaved = await store.runChanges("UPDATE battle_states SET state = ?1, seq = seq + 1, status = ?2 WHERE battle_id = ?3 AND seq = ?4 AND status = 'active'", JSON.stringify(state), state.status, battleId, row.seq);
  if (!stepSaved)
    throw new ApiError(409, "\u0411\u043E\u0439 \u0443\u0436\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D");
  const parsed = parseStageKey(row.stage_id);
  const stage = getStage(parsed.stageId);
  const diff = difficultyDef(parsed.difficulty) ?? DIFFICULTIES[0];
  const tower = getTowerStage(parsed.stageId);
  let rewards;
  const win = state.status === "win";
  if (state.status !== "active") {
    if (win && tower) {
      const cleared = await towerProgressOf(store, playerId);
      if (tower.floor > cleared) {
        const amount = tower.reward + tower.checkpointBonus;
        await store.run(`INSERT INTO tower_progress (player_id, floor, updated_at) VALUES (?1, ?2, ?3)
           ON CONFLICT(player_id) DO UPDATE SET floor = MAX(floor, excluded.floor), updated_at = excluded.updated_at`, playerId, tower.floor, Date.now());
        await addSparks(store, playerId, amount, "tower", `tower-${tower.floor}`);
        rewards = { sparks: amount, firstClear: true };
        if (tower.checkpointBonus > 0)
          rewards.checkpointBonus = tower.checkpointBonus;
      } else {
        rewards = { sparks: 0 };
      }
    } else if (win) {
      const cleared = await store.get("SELECT 1 AS x FROM stage_clears WHERE player_id = ?1 AND stage_id = ?2 AND difficulty = ?3", playerId, stage.id, diff.id);
      if (!cleared) {
        const amount = firstClearReward(stage.reward, diff.id);
        await store.run("INSERT OR IGNORE INTO stage_clears (player_id, stage_id, difficulty, at) VALUES (?1, ?2, ?3, ?4)", playerId, stage.id, diff.id, Date.now());
        await addSparks(store, playerId, amount, "stage", `${stage.id}:${diff.id}`);
        rewards = { sparks: amount, firstClear: true };
      } else {
        const day = dayKey();
        const farm = await store.get("SELECT count FROM pve_farm WHERE player_id = ?1 AND day = ?2 AND stage_id = ?3 AND difficulty = ?4", playerId, day, stage.id, diff.id);
        if ((farm?.count ?? 0) < DAILY_FARM_LIMIT) {
          const amount = repeatReward(stage.reward, diff.id);
          await store.run(`INSERT INTO pve_farm (player_id, day, stage_id, difficulty, count) VALUES (?1, ?2, ?3, ?4, 1)
             ON CONFLICT(player_id, day, stage_id, difficulty) DO UPDATE SET count = count + 1`, playerId, day, stage.id, diff.id);
          await addSparks(store, playerId, amount, "farm", `${stage.id}:${diff.id}`);
          rewards = { sparks: amount, repeat: true };
        } else {
          rewards = { sparks: 0, farmLimit: true };
        }
      }
    }
    if (win) {
      const survivors = battleInstanceIds.filter((id, i) => {
        const u = state.units.find((x) => x.uid === `h${i}`);
        return u?.alive;
      });
      if (survivors.length > 0)
        await addBattleXp(store, playerId, survivors, stage.chapter);
      await questEvent(store, playerId, "win");
      await achievementEvent(store, playerId, "win");
      const instRows = await store.all("SELECT id, card_id FROM instances WHERE player_id = ?1", playerId);
      const cardById = new Map(instRows.map((r) => [r.id, r.card_id]));
      const winCardIds = battleInstanceIds.map((id) => cardById.get(id)).filter((c) => !!c);
      await bondEvent(store, playerId, winCardIds);
      const teamUnits = state.units.filter((u) => u.side === "team");
      const noLoss = teamUnits.length > 0 && teamUnits.every((u) => u.alive);
      const isBoss = (tower ? towerEnemySpecs(tower) : enemySpecsFor(stage)).some((e) => e.kind === "boss");
      await trialEvent(store, playerId, {
        cardIds: winCardIds,
        difficulty: diff.id,
        isBoss,
        towerFloor: tower ? tower.floor : 0,
        noLoss
      });
      await store.run(`INSERT INTO battle_results (battle_id, player_id, stage_id, win, rewards, at)
         VALUES (?1, ?2, ?3, 1, ?4, ?5)
         ON CONFLICT(battle_id) DO NOTHING`, battleId, playerId, stage.id, JSON.stringify(rewards ?? { sparks: 0 }), Date.now());
    }
    let voice = null;
    const firstInstId = battleInstanceIds[0];
    if (firstInstId) {
      const inst = await store.get("SELECT card_id FROM instances WHERE id = ?1", firstInstId);
      const card = inst ? CARD_BY_ID.get(inst.card_id) : null;
      voice = battleVoiceLine(card?.heroine, win);
    }
    return { battleId, stageId: parsed.stageId, status: state.status, state, events, rewards, voice };
  }
  return { battleId, stageId: parsed.stageId, status: state.status, state, events };
}
async function battleTurn(store, playerId, battleId, action) {
  const steps = [];
  let r = await battleAction(store, playerId, battleId, action);
  steps.push(r);
  for (let i = 0;i < 24 && r.status === "active"; i++) {
    const actor = r.state.units.find((u) => u.uid === r.state.order[r.state.cursor]);
    if (!actor || actor.side !== "enemy")
      break;
    r = await battleAction(store, playerId, battleId, {
      type: "basic",
      unitIdx: r.state.cursor,
      targetIdx: r.state.cursor
    });
    steps.push(r);
  }
  return { steps };
}
async function chaptersView(store, playerId) {
  const rows = await store.all("SELECT stage_id, difficulty FROM stage_clears WHERE player_id = ?1", playerId);
  const cleared = new Set(rows.map((r) => `${r.stage_id}:${r.difficulty}`));
  const day = dayKey();
  const farmRows = await store.all("SELECT stage_id, difficulty, count FROM pve_farm WHERE player_id = ?1 AND day = ?2", playerId, day);
  const farm = new Map(farmRows.map((r) => [`${r.stage_id}:${r.difficulty}`, r.count]));
  return {
    chapters: CHAPTERS.map((ch) => ({
      id: ch.id,
      title: ch.title,
      stages: ch.stages.map((s) => ({
        id: s.id,
        index: s.index,
        title: s.title,
        enemyKinds: s.enemyIds.map((id) => {
          const spec = enemySpecsFor(s).find((e) => e.uid === id);
          return spec?.kind ?? "normal";
        }),
        reward: firstClearReward(s.reward, "normal"),
        cleared: cleared.has(`${s.id}:normal`),
        difficulties: DIFFICULTIES.map((d) => {
          const prev = DIFFICULTIES.find((x) => x.order === d.order - 1);
          const unlocked = !prev || cleared.has(`${s.id}:${prev.id}`);
          const used = farm.get(`${s.id}:${d.id}`) ?? 0;
          return {
            id: d.id,
            title: d.title,
            enemyMul: d.enemyMul,
            reward: firstClearReward(s.reward, d.id),
            repeatReward: repeatReward(s.reward, d.id),
            repeatLeft: Math.max(0, DAILY_FARM_LIMIT - used),
            unlocked,
            cleared: cleared.has(`${s.id}:${d.id}`)
          };
        })
      }))
    }))
  };
}
async function towerProgressOf(store, playerId) {
  const row = await store.get("SELECT floor FROM tower_progress WHERE player_id = ?1", playerId);
  return row?.floor ?? 0;
}
async function towerView(store, playerId) {
  const cleared = await towerProgressOf(store, playerId);
  const floors = towerFloors().map((f) => ({
    id: f.id,
    floor: f.floor,
    title: f.title,
    enemyKinds: towerEnemySpecs(f).map((e) => e.kind),
    statMul: f.statMul,
    reward: f.reward,
    checkpointBonus: f.checkpointBonus,
    cleared: f.floor <= cleared,
    unlocked: f.floor <= cleared + 1
  }));
  return {
    floors,
    cleared,
    nextFloor: cleared < TOWER_FLOORS ? cleared + 1 : null,
    totalFloors: TOWER_FLOORS,
    checkpointEvery: TOWER_CHECKPOINT_EVERY
  };
}
async function synergiesView(store, playerId) {
  const team = await getTeam(store, playerId);
  const instanceIds = team.slots.filter((s) => !!s);
  const rows = await store.all("SELECT id, card_id FROM instances WHERE player_id = ?1", playerId);
  const owned = new Map(rows.map((r) => [r.id, r.card_id]));
  const members = [];
  const synMembers = [];
  for (const id of instanceIds) {
    const cardId = owned.get(id);
    if (!cardId)
      continue;
    const card = CARD_BY_ID.get(cardId);
    if (!card)
      continue;
    const role = ROLE_OF[card.heroine] ?? "striker";
    members.push({ instanceId: id, cardId, name: card.name, role });
    synMembers.push({ role, series: HEROINE_BY_ID.get(card.heroine)?.series ?? "", tags: card.tags });
  }
  const mul = synergyStatsMul(synMembers);
  const lines = [];
  const byRole = new Map;
  for (const m of synMembers)
    byRole.set(m.role, (byRole.get(m.role) ?? 0) + 1);
  for (const [role, n] of byRole) {
    if (n >= 3)
      lines.push(`3 \xD7 ${ROLE_TITLES[role]}: +15% \u0430\u0442\u0430\u043A\u0430, +5% \u0437\u0434\u043E\u0440\u043E\u0432\u044C\u0435`);
    else if (n === 2)
      lines.push(`2 \xD7 ${ROLE_TITLES[role]}: +8% \u0430\u0442\u0430\u043A\u0430`);
  }
  const bySeries = new Map;
  for (const m of synMembers)
    bySeries.set(m.series, (bySeries.get(m.series) ?? 0) + 1);
  for (const [series, n] of bySeries) {
    if (n >= 3 && series)
      lines.push(`3 \u043A\u0430\u0440\u0442\u044B \u0441\u0435\u0440\u0438\u0438 ${series}: +10% \u0430\u0442\u0430\u043A\u0430`);
  }
  return { members, atk: mul.atk, hp: mul.hp, lines };
}
var ROLE_TITLES = {
  guard: "\u0441\u0442\u0440\u0430\u0436",
  striker: "\u0443\u0434\u0430\u0440",
  support: "\u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0430",
  controller: "\u043A\u043E\u043D\u0442\u0440\u043E\u043B\u044C",
  sniper: "\u0441\u043D\u0430\u0439\u043F\u0435\u0440",
  summoner: "\u043F\u0440\u0438\u0437\u044B\u0432"
};

// server/memory-game.ts
var MEMORY_GAMES_PER_DAY = 3;
var MS_PER_MOON = 400;
var MOON_COUNT = 4;
function mulberry322(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function seedFor(day, playerId, gameNo) {
  const str = `${day}:${playerId}:${gameNo}`;
  let h = 2654435769;
  for (let i = 0;i < str.length; i++)
    h = Math.imul(h ^ str.charCodeAt(i), 2654435761) >>> 0;
  return h >>> 0 || 2654435769;
}
function moonsForGame(gameNo) {
  return Math.min(10, 6 + 2 * (gameNo - 1));
}
function sequenceFor(day, playerId, gameNo) {
  const rnd = mulberry322(seedFor(day, playerId, gameNo));
  const len = moonsForGame(gameNo);
  const seq = [];
  for (let i = 0;i < len; i++)
    seq.push(1 + Math.floor(rnd() * MOON_COUNT));
  return seq;
}
function seqHash(seq) {
  let h = 2166136261;
  for (const n of seq)
    h = Math.imul(h ^ n, 2654435761) >>> 0;
  return h.toString(36);
}
async function gamesToday(store, playerId, day) {
  return store.all("SELECT game_no, seq, started_at, status FROM memory_days WHERE player_id = ?1 AND day = ?2 ORDER BY game_no", playerId, day);
}
async function memoryStart(store, playerId, now = Date.now()) {
  const day = dayKey();
  const rows = await gamesToday(store, playerId, day);
  if (rows.length >= MEMORY_GAMES_PER_DAY) {
    throw new ApiError(409, "\u041B\u0438\u043C\u0438\u0442 \u0438\u0433\u0440 \u043D\u0430 \u0441\u0435\u0433\u043E\u0434\u043D\u044F \u0438\u0441\u0447\u0435\u0440\u043F\u0430\u043D");
  }
  const gameNo = rows.length + 1;
  const seq = sequenceFor(day, playerId, gameNo);
  await store.run("INSERT INTO memory_days (player_id, day, game_no, seq, started_at, status, score) VALUES (?1, ?2, ?3, ?4, ?5, 'active', 0)", playerId, day, gameNo, JSON.stringify(seq), now);
  return {
    day,
    gameNo,
    moons: seq,
    hash: seqHash(seq),
    gamesLeft: MEMORY_GAMES_PER_DAY - gameNo
  };
}
async function memoryFinish(store, playerId, gameNo, input, now = Date.now()) {
  if (!Number.isInteger(gameNo) || gameNo < 1 || gameNo > MEMORY_GAMES_PER_DAY) {
    throw new ApiError(400, "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u043D\u043E\u043C\u0435\u0440 \u0438\u0433\u0440\u044B");
  }
  if (!Array.isArray(input) || input.some((n) => !Number.isInteger(n) || n < 1 || n > MOON_COUNT)) {
    throw new ApiError(400, "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u0430\u044F \u043F\u043E\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C");
  }
  const day = dayKey();
  const row = await store.get("SELECT game_no, seq, started_at, status FROM memory_days WHERE player_id = ?1 AND day = ?2 AND game_no = ?3", playerId, day, gameNo);
  if (!row)
    throw new ApiError(404, "\u0418\u0433\u0440\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430 \u2014 \u0441\u043D\u0430\u0447\u0430\u043B\u0430 start");
  if (row.status !== "active")
    throw new ApiError(409, "\u0418\u0433\u0440\u0430 \u0443\u0436\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0430");
  const seq = JSON.parse(row.seq);
  const elapsed = now - row.started_at;
  if (elapsed < seq.length * MS_PER_MOON) {
    throw new ApiError(400, "\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u044B\u0441\u0442\u0440\u043E \u2014 \u0442\u0430\u043A \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043D\u0435\u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E");
  }
  const correct = input.length === seq.length && seq.every((n, i) => input[i] === n);
  const score = correct ? seq.length * 10 : 0;
  const sparks = correct ? Math.min(40, 10 + 2 * seq.length) : 0;
  await store.run("UPDATE memory_days SET status = 'done', score = ?1 WHERE player_id = ?2 AND day = ?3 AND game_no = ?4", score, playerId, day, gameNo);
  if (sparks > 0)
    await addSparks(store, playerId, sparks, "memory", `game-${gameNo}`);
  const player = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  const gamesLeft = MEMORY_GAMES_PER_DAY - (await gamesToday(store, playerId, day)).length;
  return { correct, score, sparks, totalSparks: player?.sparks ?? 0, gamesLeft };
}

// server/shop.ts
async function grantCard(store, playerId, cardId, source) {
  const card = CARD_BY_ID.get(cardId);
  if (!card)
    return null;
  const instanceId = crypto.randomUUID();
  const now = Date.now();
  await store.run("INSERT INTO instances (id, player_id, card_id, manifested, acquired_at, source) VALUES (?1, ?2, ?3, 0, ?4, ?5)", instanceId, playerId, cardId, now, source);
  await store.run("INSERT OR IGNORE INTO album (player_id, card_id, first_at, source) VALUES (?1, ?2, ?3, ?4)", playerId, cardId, now, source);
  return instanceId;
}
async function purchasedToday(store, playerId, day) {
  const rows = await store.all("SELECT item_kind, item_id FROM shop_purchases WHERE player_id = ?1 AND day = ?2", playerId, day);
  return new Set(rows.map((r) => `${r.item_kind}:${r.item_id}`));
}
async function isPurchased(store, playerId, kind, itemId, day) {
  const row = await store.get("SELECT 1 AS x FROM shop_purchases WHERE player_id = ?1 AND item_kind = ?2 AND item_id = ?3 AND day = ?4", playerId, kind, itemId, day);
  return !!row;
}
async function claimPurchase(store, playerId, kind, itemId, day, price, currency) {
  const changed = await store.runChanges("INSERT OR IGNORE INTO shop_purchases (player_id, item_kind, item_id, day, price, currency, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)", playerId, kind, itemId, day, price, currency, Date.now());
  if (!changed)
    throw new ApiError(409, "\u0421\u0435\u0433\u043E\u0434\u043D\u044F \u044D\u0442\u043E \u0443\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D\u043E");
}
async function shopView(store, playerId, day = dayKey()) {
  const dn = dayNumber(new Date(`${day}T12:00:00`));
  const bought = await purchasedToday(store, playerId, day);
  const sparks = (await store.get("SELECT sparks FROM players WHERE id = ?1", playerId))?.sparks ?? 0;
  const echo = await getEcho(store, playerId);
  const cards = dailyShopCards(dn).map((offer) => {
    const card = CARD_BY_ID.get(offer.cardId);
    return {
      cardId: offer.cardId,
      price: offer.price,
      card: cardData(card, true),
      bought: bought.has(`card:${offer.cardId}`)
    };
  });
  const bundles = BUNDLES.map((b) => ({
    id: b.id,
    title: b.title,
    subtitle: b.subtitle,
    line: b.line,
    price: b.price,
    sumPrice: b.sumPrice,
    cards: b.cards.map((cid) => cardData(CARD_BY_ID.get(cid), true)),
    bought: bought.has(`bundle:${b.id}`)
  }));
  const archive = ARCHIVE_ITEMS.map((a) => ({
    id: a.id,
    price: a.price,
    line: a.line,
    card: cardData(CARD_BY_ID.get(a.cardId), true),
    bought: bought.has(`archive:${a.id}`)
  }));
  return { day, sparks, echo, dailyLimit: SHOP_DAILY_LIMIT, cards, bundles, archive };
}
async function buySparkItem(store, playerId, kind, itemId, day = dayKey()) {
  if (kind !== "card" && kind !== "bundle")
    throw new ApiError(400, "\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0439 \u0442\u043E\u0432\u0430\u0440");
  if (!itemId || typeof itemId !== "string")
    throw new ApiError(400, "\u041D\u0443\u0436\u0435\u043D itemId");
  let price;
  let cardIds;
  if (kind === "card") {
    const dn = dayNumber(new Date(`${day}T12:00:00`));
    const offer = dailyShopCards(dn).find((o) => o.cardId === itemId);
    if (!offer)
      throw new ApiError(404, "\u042D\u0442\u043E\u0439 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u043D\u0435\u0442 \u0432 \u0432\u0438\u0442\u0440\u0438\u043D\u0435 \u0434\u043D\u044F");
    price = offer.price;
    cardIds = [itemId];
  } else {
    const bundle = BUNDLES.find((b) => b.id === itemId);
    if (!bundle)
      throw new ApiError(404, "\u041D\u0430\u0431\u043E\u0440 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
    price = bundle.price;
    cardIds = bundle.cards;
  }
  if (await isPurchased(store, playerId, kind, itemId, day)) {
    throw new ApiError(409, "\u0421\u0435\u0433\u043E\u0434\u043D\u044F \u044D\u0442\u043E \u0443\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D\u043E");
  }
  const row = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  const sparks = row?.sparks ?? 0;
  if (sparks < price)
    throw new ApiError(402, `\u041D\u0435 \u0445\u0432\u0430\u0442\u0430\u0435\u0442 \u0438\u0441\u043A\u0440: \u043D\u0443\u0436\u043D\u043E ${price}`);
  await claimPurchase(store, playerId, kind, itemId, day, price, "sparks");
  const totalSparks = await creditSparks(store, playerId, -price, "shop", `${kind}:${itemId}`);
  const cards = [];
  for (const cid of cardIds) {
    const instanceId = await grantCard(store, playerId, cid, "shop");
    if (instanceId)
      cards.push({ ...cardData(CARD_BY_ID.get(cid), true), instanceId });
  }
  return { kind, itemId, price, cards, sparks: totalSparks };
}
async function buyArchiveItem(store, playerId, itemId, day = dayKey()) {
  const item = ARCHIVE_ITEMS.find((a) => a.id === itemId);
  if (!item)
    throw new ApiError(404, "\u0422\u043E\u0432\u0430\u0440 \u0430\u0440\u0445\u0438\u0432\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  if (await isPurchased(store, playerId, "archive", item.id, day)) {
    throw new ApiError(409, "\u0421\u0435\u0433\u043E\u0434\u043D\u044F \u044D\u0442\u043E \u0443\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D\u043E");
  }
  const echo = await getEcho(store, playerId);
  if (echo < item.price)
    throw new ApiError(402, `\u041D\u0435 \u0445\u0432\u0430\u0442\u0430\u0435\u0442 \u044D\u0445\u0430: \u043D\u0443\u0436\u043D\u043E ${item.price}`);
  await claimPurchase(store, playerId, "archive", item.id, day, item.price, "echo");
  const totalEcho = await addEcho(store, playerId, -item.price);
  const instanceId = await grantCard(store, playerId, item.cardId, "archive");
  const card = CARD_BY_ID.get(item.cardId);
  return {
    itemId: item.id,
    price: item.price,
    card: { ...cardData(card, true), instanceId },
    echo: totalEcho
  };
}

// server/stars.ts
var DAY_MS2 = 86400000;
var STARS_PAYLOAD_PREFIX = "noyume-pay:";
async function tgApi(botToken, method, payload) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    return await res.json().catch(() => ({ ok: false, description: "bad json" }));
  } catch (e) {
    return { ok: false, description: e.message };
  }
}
async function offerAlreadyBought(store, playerId, productId) {
  const row = await store.get("SELECT 1 AS x FROM stars_payments WHERE player_id = ?1 AND product_id = ?2 AND status != 'refunded'", playerId, productId);
  return !!row;
}
async function preparePurchase(store, playerId, productId, cardId) {
  const now = Date.now();
  if (productId === "offer-daily") {
    const dayNum = dayNumber(new Date(now));
    const offer = dailyStarsOffer(dayNum);
    if (!cardId || cardId !== offer.cardId)
      throw new ApiError(400, "\u041F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0434\u043D\u044F \u0443\u0436\u0435 \u0441\u043C\u0435\u043D\u0438\u043B\u043E\u0441\u044C \u2014 \u043E\u0431\u043D\u043E\u0432\u0438 \u043C\u0430\u0433\u0430\u0437\u0438\u043D");
    if (await offerAlreadyBought(store, playerId, `daily:${dayNum}`)) {
      throw new ApiError(409, "\u041F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0434\u043D\u044F \u0443\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D\u043E");
    }
    const card = CARD_BY_ID.get(offer.cardId);
    if (!card)
      throw new ApiError(404, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
    return {
      productId: `daily:${dayNum}`,
      kind: "daily-card",
      title: `\u0421\u043A\u0438\u0434\u043A\u0430 \u0434\u043D\u044F: ${card.name}`.slice(0, 32),
      description: `\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \xAB${card.name}\xBB \u0441\u043E \u0441\u043A\u0438\u0434\u043A\u043E\u0439 ${offer.discount}% \u0442\u043E\u043B\u044C\u043A\u043E \u0441\u0435\u0433\u043E\u0434\u043D\u044F. \u0411\u0435\u0437 \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u043E\u0441\u0442\u0438.`.slice(0, 255),
      price: offer.price,
      cardId: card.id,
      card
    };
  }
  const pack = findStarsPack(productId);
  if (pack) {
    if (await offerAlreadyBought(store, playerId, pack.id))
      throw new ApiError(409, "\u042D\u0442\u043E\u0442 \u043D\u0430\u0431\u043E\u0440 \u0443\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D");
    const names = pack.cards.map((cid) => CARD_BY_ID.get(cid)?.name ?? cid).join(", ");
    return {
      productId: pack.id,
      kind: "pack",
      title: pack.title.slice(0, 32),
      description: `${pack.cards.length} \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438: ${names}. \u0418\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0439 \u0441\u043E\u0441\u0442\u0430\u0432, \u0431\u0435\u0437 \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u043E\u0441\u0442\u0438.`.slice(0, 255),
      price: pack.price,
      cardId: null,
      packCards: [...pack.cards]
    };
  }
  const product = getStarsProduct(productId);
  if (!product)
    throw new ApiError(404, "\u0422\u043E\u0432\u0430\u0440 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  let card = undefined;
  if (product.kind === "portrait") {
    if (!cardId)
      throw new ApiError(400, "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443 \u0434\u043B\u044F \u043F\u043E\u0440\u0442\u0440\u0435\u0442\u0430");
    card = CARD_BY_ID.get(cardId);
    if (!card)
      throw new ApiError(404, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
    if (card.rarity !== product.rarity)
      throw new ApiError(400, "\u042D\u0442\u0430 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u0434\u0440\u0443\u0433\u043E\u0439 \u0440\u0435\u0434\u043A\u043E\u0441\u0442\u0438");
    const owned = await store.get("SELECT 1 AS x FROM player_portraits WHERE player_id = ?1 AND card_id = ?2", playerId, cardId);
    if (owned)
      throw new ApiError(409, "\u042D\u0442\u043E\u0442 \u043F\u043E\u0440\u0442\u0440\u0435\u0442 \u0443\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D");
  } else if (product.kind === "cosmetic") {
    const owned = await store.get("SELECT 1 AS x FROM player_cosmetics WHERE player_id = ?1 AND item_id = ?2", playerId, product.id);
    if (owned)
      throw new ApiError(409, "\u042D\u0442\u043E\u0442 \u043F\u0440\u0435\u0434\u043C\u0435\u0442 \u0443\u0436\u0435 \u043A\u0443\u043F\u043B\u0435\u043D");
  }
  return {
    productId: product.id,
    kind: product.kind,
    title: starsTitleFor(product, card).slice(0, 32),
    description: starsDescriptionFor(product, card).slice(0, 255),
    price: product.price,
    cardId: card?.id ?? null,
    card
  };
}
function resolveInvoiceProduct(productId, cardId) {
  if (productId.startsWith("daily:")) {
    const card = cardId ? CARD_BY_ID.get(cardId) : null;
    if (!card)
      return null;
    return { kind: "daily-card", title: `\u0421\u043A\u0438\u0434\u043A\u0430 \u0434\u043D\u044F: ${card.name}`.slice(0, 64) };
  }
  const pack = findStarsPack(productId);
  if (pack)
    return { kind: "pack", title: pack.title.slice(0, 64), packCards: pack.cards };
  const product = getStarsProduct(productId);
  if (!product)
    return null;
  const card = cardId ? CARD_BY_ID.get(cardId) : null;
  return { kind: product.kind, title: starsTitleFor(product, card).slice(0, 64) };
}
async function createStarsInvoice(store, playerId, productId, cardId, botToken) {
  const plan = await preparePurchase(store, playerId, productId, cardId);
  if (!botToken)
    throw new ApiError(400, "\u041E\u043F\u043B\u0430\u0442\u0430 Stars \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u0432 Telegram");
  const id = crypto.randomUUID();
  const payload = `${STARS_PAYLOAD_PREFIX}${id}`;
  const resp = await tgApi(botToken, "createInvoiceLink", {
    title: plan.title,
    description: plan.description,
    payload,
    currency: "XTR",
    prices: [{ label: plan.title, amount: plan.price }]
  });
  if (!resp.ok || typeof resp.result !== "string") {
    throw new ApiError(502, `Telegram \u043D\u0435 \u0432\u044B\u0434\u0430\u043B \u0441\u0447\u0451\u0442: ${resp.description ?? "\u043E\u0448\u0438\u0431\u043A\u0430"}`);
  }
  await store.run("INSERT INTO stars_invoices (id, player_id, product_id, card_id, stars, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6)", id, playerId, plan.productId, plan.cardId, plan.price, Date.now());
  return {
    dev: false,
    invoiceId: id,
    url: resp.result,
    productId: plan.productId,
    title: plan.title,
    stars: plan.price,
    cardId: plan.cardId
  };
}
async function createDevInvoice(store, playerId, productId, cardId) {
  const plan = await preparePurchase(store, playerId, productId, cardId);
  const id = crypto.randomUUID();
  await store.run("INSERT INTO stars_invoices (id, player_id, product_id, card_id, stars, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6)", id, playerId, plan.productId, plan.cardId, plan.price, Date.now());
  return { dev: true, invoiceId: id, productId: plan.productId, title: plan.title, stars: plan.price, cardId: plan.cardId };
}
async function applyPayment(store, pay) {
  if (!pay.payload?.startsWith(STARS_PAYLOAD_PREFIX) || !pay.chargeId)
    return { ok: false, reason: "bad_payload" };
  const invoiceId = pay.payload.slice(STARS_PAYLOAD_PREFIX.length);
  const invoice = await store.get("SELECT * FROM stars_invoices WHERE id = ?1", invoiceId);
  if (!invoice)
    return { ok: false, reason: "unknown_invoice" };
  if (invoice.status === "paid")
    return { ok: true, duplicate: true };
  if (pay.currency !== "XTR" || pay.stars !== invoice.stars)
    return { ok: false, reason: "amount_mismatch" };
  const resolved = resolveInvoiceProduct(invoice.product_id, invoice.card_id);
  if (!resolved)
    return { ok: false, reason: "unknown_product" };
  const title = resolved.title.slice(0, 64);
  const changed = await store.runChanges(`INSERT OR IGNORE INTO stars_payments (charge_id, invoice_id, player_id, product_id, card_id, title, stars, status, at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'paid', ?8)`, pay.chargeId, invoice.id, invoice.player_id, invoice.product_id, invoice.card_id, title, invoice.stars, Date.now());
  if (!changed)
    return { ok: true, duplicate: true };
  await store.run("UPDATE stars_invoices SET status = 'paid' WHERE id = ?1", invoice.id);
  await deliverProduct(store, invoice.player_id, resolved.kind, invoice.product_id, invoice.card_id, resolved.packCards);
  return { ok: true, duplicate: false };
}
async function deliverProduct(store, playerId, kind, productId, cardId, packCards) {
  const now = Date.now();
  if (kind === "pass") {
    const row = await store.get("SELECT until FROM player_passes WHERE player_id = ?1", playerId);
    const base = row && row.until > now ? row.until : now;
    const until = base + PASS_DURATION_DAYS * DAY_MS2;
    await store.run(`INSERT INTO player_passes (player_id, until, bought_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(player_id) DO UPDATE SET until = ?2, bought_at = ?3`, playerId, until, now);
  } else if (kind === "cosmetic") {
    await store.run("INSERT OR IGNORE INTO player_cosmetics (player_id, item_id, at) VALUES (?1, ?2, ?3)", playerId, productId, now);
  } else if (kind === "portrait" && cardId) {
    await store.run("INSERT OR IGNORE INTO player_portraits (player_id, card_id, at) VALUES (?1, ?2, ?3)", playerId, cardId, now);
    await grantCard(store, playerId, cardId, "stars");
  } else if (kind === "pack" && packCards) {
    for (const cid of packCards)
      await grantCard(store, playerId, cid, "stars");
  } else if (kind === "daily-card" && cardId) {
    await grantCard(store, playerId, cardId, "stars");
  }
}
async function handleSuccessfulPayment(store, sp) {
  return applyPayment(store, {
    payload: sp.invoice_payload,
    chargeId: sp.telegram_payment_charge_id,
    stars: sp.total_amount,
    currency: sp.currency
  });
}
async function devPay(store, playerId, invoiceId) {
  const invoice = await store.get("SELECT * FROM stars_invoices WHERE id = ?1", invoiceId);
  if (!invoice || invoice.player_id !== playerId)
    throw new ApiError(404, "\u0421\u0447\u0451\u0442 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  if (invoice.status === "paid")
    return { ok: true, duplicate: true };
  return applyPayment(store, {
    payload: `${STARS_PAYLOAD_PREFIX}${invoice.id}`,
    chargeId: `dev-${invoice.id}`,
    stars: invoice.stars,
    currency: "XTR"
  });
}
async function markRefunded(store, pay) {
  const now = Date.now();
  await store.run("UPDATE stars_payments SET status = 'refunded', refunded_at = ?1 WHERE charge_id = ?2", now, pay.charge_id);
  const resolved = resolveInvoiceProduct(pay.product_id, pay.card_id);
  const removeOneCard = async (cardId) => {
    const inst = await store.get("SELECT id FROM instances WHERE player_id = ?1 AND card_id = ?2 AND source = 'stars' ORDER BY acquired_at DESC LIMIT 1", pay.player_id, cardId);
    if (inst)
      await store.run("DELETE FROM instances WHERE id = ?1", inst.id);
  };
  if (resolved?.kind === "pass") {
    await store.run("UPDATE player_passes SET until = MIN(until, ?1) WHERE player_id = ?2", now, pay.player_id);
  } else if (resolved?.kind === "cosmetic") {
    await store.run("DELETE FROM player_cosmetics WHERE player_id = ?1 AND item_id = ?2", pay.player_id, pay.product_id);
  } else if (resolved?.kind === "portrait" && pay.card_id) {
    await store.run("DELETE FROM player_portraits WHERE player_id = ?1 AND card_id = ?2", pay.player_id, pay.card_id);
    await removeOneCard(pay.card_id);
  } else if (resolved?.kind === "pack" && resolved.packCards) {
    for (const cid of resolved.packCards)
      await removeOneCard(cid);
  } else if (resolved?.kind === "daily-card" && pay.card_id) {
    await removeOneCard(pay.card_id);
  }
}
async function handleRefundedPayment(store, rp) {
  const pay = await store.get("SELECT * FROM stars_payments WHERE charge_id = ?1", rp.telegram_payment_charge_id);
  if (!pay)
    return { ok: false, reason: "unknown_payment" };
  if (pay.status === "refunded")
    return { ok: true, already: true };
  await markRefunded(store, pay);
  return { ok: true, already: false };
}
async function claimPassDaily(store, playerId, day = dayKey()) {
  const row = await store.get("SELECT until FROM player_passes WHERE player_id = ?1", playerId);
  if (!row || row.until <= Date.now())
    throw new ApiError(400, "\u041B\u0443\u043D\u043D\u044B\u0439 \u043F\u0440\u043E\u043F\u0443\u0441\u043A \u043D\u0435 \u0430\u043A\u0442\u0438\u0432\u0435\u043D");
  const changed = await store.runChanges("INSERT OR IGNORE INTO pass_days (player_id, day) VALUES (?1, ?2)", playerId, day);
  if (!changed)
    throw new ApiError(409, "\u0421\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u044F\u044F \u043D\u0430\u0433\u0440\u0430\u0434\u0430 \u043F\u0440\u043E\u043F\u0443\u0441\u043A\u0430 \u0443\u0436\u0435 \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u0430");
  const totalSparks = await creditSparks(store, playerId, PASS_DAILY_SPARKS, "pass", day);
  const echo = await addEcho(store, playerId, PASS_DAILY_ECHO);
  return { day, gained: PASS_DAILY_SPARKS, sparks: totalSparks, echo, echoGained: PASS_DAILY_ECHO };
}
async function starsPaymentsView(store, playerId, limit = 50) {
  const rows = await store.all("SELECT * FROM stars_payments WHERE player_id = ?1 ORDER BY at DESC LIMIT ?2", playerId, Math.max(1, Math.min(200, limit)));
  return rows.map((r) => ({
    chargeId: r.charge_id,
    productId: r.product_id,
    cardId: r.card_id,
    title: r.title,
    stars: r.stars,
    status: r.status,
    at: r.at,
    refundedAt: r.refunded_at
  }));
}
async function starsView(store, playerId) {
  const pass = await store.get("SELECT until FROM player_passes WHERE player_id = ?1", playerId);
  const now = Date.now();
  const active = !!pass && pass.until > now;
  const daysLeft = active ? Math.ceil((pass.until - now) / DAY_MS2) : 0;
  const claimedToday = await store.get("SELECT 1 AS x FROM pass_days WHERE player_id = ?1 AND day = ?2", playerId, dayKey());
  const cosmetics = await store.all("SELECT item_id FROM player_cosmetics WHERE player_id = ?1", playerId);
  const portraits = await store.all("SELECT card_id FROM player_portraits WHERE player_id = ?1", playerId);
  const ownedCosmetics = new Set(cosmetics.map((c) => c.item_id));
  const ownedPortraits = new Set(portraits.map((p) => p.card_id));
  const products = STARS_PRODUCTS.map((p) => {
    if (p.kind === "cosmetic") {
      return { ...p, owned: ownedCosmetics.has(p.id) };
    }
    if (p.kind === "portrait") {
      const cards = [...CARD_BY_ID.values()].filter((c) => c.rarity === p.rarity).map((c) => ({ ...cardData(c, true), bought: ownedPortraits.has(c.id) }));
      return { ...p, owned: false, cards };
    }
    return { ...p, owned: false };
  });
  const dayNum = dayNumber(new Date(now));
  const daily = dailyStarsOffer(dayNum);
  const dailyCard = CARD_BY_ID.get(daily.cardId);
  const dailyBought = await offerAlreadyBought(store, playerId, `daily:${dayNum}`);
  const packRows = await store.all("SELECT DISTINCT product_id FROM stars_payments WHERE player_id = ?1 AND status != 'refunded' AND product_id LIKE 'offer:%'", playerId);
  const boughtPacks = new Set(packRows.map((r) => r.product_id));
  const midnight = new Date(now);
  midnight.setUTCHours(24, 0, 0, 0);
  const offers = {
    daily: {
      cardId: dailyCard.id,
      card: cardData(dailyCard, true),
      price: daily.price,
      basePrice: daily.basePrice,
      discount: daily.discount,
      endsAt: midnight.getTime(),
      bought: dailyBought
    },
    packs: [STARTER_PACK, ...STARS_PACK_OFFERS].map((p) => ({
      id: p.id,
      title: p.title,
      subtitle: p.subtitle,
      line: p.line,
      badge: p.badge,
      price: p.price,
      comparePrice: p.comparePrice,
      cards: p.cards.map((cid) => cardData(CARD_BY_ID.get(cid), true)),
      bought: boughtPacks.has(p.id)
    }))
  };
  return {
    pass: { active, until: active ? pass.until : 0, daysLeft, claimedToday: !!claimedToday, dailySparks: PASS_DAILY_SPARKS, dailyEcho: PASS_DAILY_ECHO, price: STARS_PRICES.pass },
    products,
    offers,
    payments: await starsPaymentsView(store, playerId)
  };
}

// server/d1-store.ts
var CARDS_SQL = CARDS.map((c) => `('${c.id}','${c.heroine}')`).join(",");
var HEROINES_SQL = [...HEROINE_BY_ID.values()].map((h) => `('${h.id}','${h.series}')`).join(",");
var STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '\u0413\u043E\u0441\u0442\u044C', username TEXT, photo TEXT, sparks INTEGER NOT NULL DEFAULT 0, pigment INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_seal TEXT, pity_epic INTEGER NOT NULL DEFAULT 0, pity_legend INTEGER NOT NULL DEFAULT 0, pity_mythic INTEGER NOT NULL DEFAULT 0, chests INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS instances (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, card_id TEXT NOT NULL, manifested INTEGER NOT NULL DEFAULT 0, acquired_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'chest')`,
  `CREATE INDEX IF NOT EXISTS idx_inst_player ON instances(player_id)`,
  `CREATE TABLE IF NOT EXISTS album (player_id TEXT NOT NULL, card_id TEXT NOT NULL, first_at INTEGER NOT NULL, source TEXT, PRIMARY KEY (player_id, card_id))`,
  `CREATE TABLE IF NOT EXISTS offers (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, kind TEXT NOT NULL, cards TEXT NOT NULL, created_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_offers_player ON offers(player_id, used)`,
  `CREATE TABLE IF NOT EXISTS nights (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, day TEXT NOT NULL, theme_id TEXT NOT NULL, cards TEXT NOT NULL, hits INTEGER NOT NULL, score INTEGER NOT NULL, best INTEGER NOT NULL DEFAULT 0, published_at INTEGER NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_nights_day ON nights(player_id, day)`,
  `CREATE TABLE IF NOT EXISTS hall_seals (player_id TEXT NOT NULL, hall_id TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, hall_id, day))`,
  `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, meta TEXT, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS teams (player_id TEXT PRIMARY KEY, slots TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS battle_states (battle_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, stage_id TEXT NOT NULL, state TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_battles_player ON battle_states(player_id, status)`,
  `CREATE TABLE IF NOT EXISTS battle_results (battle_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, stage_id TEXT NOT NULL, win INTEGER NOT NULL, rewards TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_results_stage ON battle_results(player_id, stage_id)`,
  `CREATE TABLE IF NOT EXISTS card_progress (instance_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, card_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 1, xp INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_card_progress_player ON card_progress(player_id)`,
  `CREATE TABLE IF NOT EXISTS card_ranks (player_id TEXT NOT NULL, card_id TEXT NOT NULL, rank INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (player_id, card_id))`,
  `CREATE TABLE IF NOT EXISTS quest_days (player_id TEXT NOT NULL, day TEXT NOT NULL, progress TEXT NOT NULL DEFAULT '{}', PRIMARY KEY (player_id, day))`,
  `CREATE TABLE IF NOT EXISTS quest_claims (player_id TEXT NOT NULL, day TEXT NOT NULL, quest_id TEXT NOT NULL, PRIMARY KEY (player_id, day, quest_id))`,
  `CREATE TABLE IF NOT EXISTS account_xp (player_id TEXT PRIMARY KEY, level INTEGER NOT NULL DEFAULT 1, xp INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS achievement_counters (player_id TEXT NOT NULL, metric TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, metric))`,
  `CREATE TABLE IF NOT EXISTS achievement_claims (player_id TEXT NOT NULL, achievement_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, achievement_id))`,
  `CREATE TABLE IF NOT EXISTS cards_meta (id TEXT PRIMARY KEY, heroine TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS heroines_meta (id TEXT PRIMARY KEY, series TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS memory_days (player_id TEXT NOT NULL, day TEXT NOT NULL, game_no INTEGER NOT NULL, seq TEXT NOT NULL, started_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', score INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, day, game_no))`,
  `CREATE TABLE IF NOT EXISTS stage_clears (player_id TEXT NOT NULL, stage_id TEXT NOT NULL, difficulty TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, stage_id, difficulty))`,
  `CREATE TABLE IF NOT EXISTS pve_farm (player_id TEXT NOT NULL, day TEXT NOT NULL, stage_id TEXT NOT NULL, difficulty TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, day, stage_id, difficulty))`,
  `CREATE TABLE IF NOT EXISTS tower_progress (player_id TEXT PRIMARY KEY, floor INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS trial_progress (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, step INTEGER NOT NULL, progress INTEGER NOT NULL DEFAULT 0, claimed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, heroine_id, step))`,
  `CREATE TABLE IF NOT EXISTS spark_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, delta INTEGER NOT NULL, source TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', balance_after INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_player ON spark_ledger(player_id, id)`,
  `CREATE TABLE IF NOT EXISTS player_echo (player_id TEXT PRIMARY KEY, echo INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS shop_purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, item_kind TEXT NOT NULL, item_id TEXT NOT NULL, day TEXT NOT NULL, price INTEGER NOT NULL, currency TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_shop_daily ON shop_purchases(player_id, item_kind, item_id, day)`,
  `CREATE TABLE IF NOT EXISTS stars_invoices (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, product_id TEXT NOT NULL, card_id TEXT, stars INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS stars_payments (charge_id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL, player_id TEXT NOT NULL, product_id TEXT NOT NULL, card_id TEXT, title TEXT NOT NULL, stars INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'paid', at INTEGER NOT NULL, refunded_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS idx_stars_player ON stars_payments(player_id, at)`,
  `CREATE TABLE IF NOT EXISTS player_passes (player_id TEXT PRIMARY KEY, until INTEGER NOT NULL DEFAULT 0, bought_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pass_days (player_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (player_id, day))`,
  `CREATE TABLE IF NOT EXISTS player_cosmetics (player_id TEXT NOT NULL, item_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, item_id))`,
  `CREATE TABLE IF NOT EXISTS player_portraits (player_id TEXT NOT NULL, card_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, card_id))`,
  `CREATE TABLE IF NOT EXISTS player_streaks (player_id TEXT PRIMARY KEY, current INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, last_day TEXT, grace_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS birthday_gifts (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, year INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, heroine_id, year))`,
  `CREATE TABLE IF NOT EXISTS player_notify (player_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS notify_log (player_id TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, day, kind))`,
  `CREATE TABLE IF NOT EXISTS support_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS heroine_wins (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, wins INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, heroine_id))`,
  `CREATE TABLE IF NOT EXISTS bond_reads (player_id TEXT NOT NULL, heroine_id TEXT NOT NULL, chapter INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, heroine_id, chapter))`,
  `CREATE TABLE IF NOT EXISTS player_profile (player_id TEXT PRIMARY KEY, main_card_id TEXT, showcase TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS leaderboard_snapshots (week TEXT NOT NULL, board TEXT NOT NULL, player_id TEXT NOT NULL, name TEXT NOT NULL, main_card_id TEXT, score INTEGER NOT NULL, rank INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (week, board, player_id))`,
  `CREATE TABLE IF NOT EXISTS event_claims (player_id TEXT NOT NULL, event_key TEXT NOT NULL, goal_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, event_key, goal_id))`
];

class D1Store {
  d1;
  ready = null;
  constructor(d1) {
    this.d1 = d1;
  }
  ensure() {
    if (!this.ready) {
      this.ready = this.d1.batch(STATEMENTS.map((sql) => this.d1.prepare(sql))).then(async () => {
        const albumCols = await this.d1.prepare("SELECT name FROM pragma_table_info('album')").bind().all();
        const albumHasSource = (albumCols.results ?? []).some((c) => c.name === "source");
        if (!albumHasSource) {
          await this.d1.prepare("ALTER TABLE album ADD COLUMN source TEXT").bind().run();
        }
        await this.d1.prepare(`INSERT OR IGNORE INTO cards_meta (id, heroine) SELECT * FROM (VALUES ${CARDS_SQL})`).bind().run();
        await this.d1.prepare(`INSERT OR IGNORE INTO heroines_meta (id, series) SELECT * FROM (VALUES ${HEROINES_SQL})`).bind().run();
        await this.d1.prepare(`INSERT OR IGNORE INTO stage_clears (player_id, stage_id, difficulty, at)
               SELECT player_id, stage_id, 'normal', MIN(at) FROM battle_results WHERE win = 1 GROUP BY player_id, stage_id`).bind().run();
        const ledgerCount = await this.d1.prepare("SELECT COUNT(*) AS n FROM spark_ledger").bind().first();
        if (!ledgerCount?.n) {
          await this.d1.prepare(`INSERT INTO spark_ledger (player_id, delta, source, ref, balance_after, at)
                 SELECT player_id, amount, kind, COALESCE(meta, ''), 0, at FROM log
                 WHERE kind IN ('start','chest','manifest','night','hall_seal','seal')
                 ORDER BY at ASC, id ASC`).bind().run();
        }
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
  runChanges(sql, ...params) {
    return this.ensure().then(() => this.d1.prepare(sql).bind(...params).run().then((r) => Number(r?.meta?.changes ?? 0)));
  }
}

// server/telegram-worker.ts
import { createHmac as createHmac2, timingSafeEqual as timingSafeEqual2 } from "node:crypto";

// content/legal.ts
var TERMS_TEXT = `\uD83D\uDCDC <b>\u0423\u0441\u043B\u043E\u0432\u0438\u044F NoYume</b>

` + `\u2022 \u0418\u0433\u0440\u0430 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u0430\u044F. \u041F\u043B\u0430\u0442\u043D\u044B\u0435 \u0442\u043E\u0432\u0430\u0440\u044B \u2014 \u0442\u043E\u043B\u044C\u043A\u043E \u0437\u0430 Telegram Stars \u0438 \u0442\u043E\u043B\u044C\u043A\u043E \u0441 \u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u043C \u0441\u043E\u0441\u0442\u0430\u0432\u043E\u043C: \u043B\u0443\u043D\u043D\u044B\u0439 \u043F\u0440\u043E\u043F\u0443\u0441\u043A, \u043F\u043E\u0440\u0442\u0440\u0435\u0442\u044B \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A, \u043A\u043E\u0441\u043C\u0435\u0442\u0438\u043A\u0430 \u0437\u0430\u043B\u0430.
` + `\u2022 \u0421\u043B\u0443\u0447\u0430\u0439\u043D\u044B\u0435 \u043D\u0430\u0433\u0440\u0430\u0434\u044B (\u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0430) \u043F\u043E\u043A\u0443\u043F\u0430\u044E\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u0437\u0430 \u0438\u0433\u0440\u043E\u0432\u044B\u0435 \u0438\u0441\u043A\u0440\u044B. \u0417\u0430 Stars \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u044B\u0445 \u043D\u0430\u0433\u0440\u0430\u0434 \u043D\u0435\u0442.
` + `\u2022 \u0412\u0441\u0435 \u0446\u0435\u043D\u044B \u0438 \u0441\u043E\u0441\u0442\u0430\u0432 \u0443\u043A\u0430\u0437\u0430\u043D\u044B \u043D\u0430 \u044D\u043A\u0440\u0430\u043D\u0435 \u043E\u043F\u043B\u0430\u0442\u044B \u0434\u043E \u0441\u043F\u0438\u0441\u0430\u043D\u0438\u044F.
` + `\u2022 \u0418\u0433\u0440\u043E\u0432\u043E\u0439 \u043F\u0440\u043E\u0433\u0440\u0435\u0441\u0441 \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u043D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0435 \u0438 \u043F\u0440\u0438\u0432\u044F\u0437\u0430\u043D \u043A \u0442\u0432\u043E\u0435\u043C\u0443 Telegram-\u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0443.
` + `\u2022 \u0412\u0435\u0440\u043D\u0443\u0442\u044C Stars \u0437\u0430 \u043F\u043E\u043A\u0443\u043F\u043A\u0443 \u043C\u043E\u0436\u043D\u043E \u0447\u0435\u0440\u0435\u0437 /paysupport. \u041F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 \u0442\u043E\u0432\u0430\u0440 \u043E\u0442\u0437\u044B\u0432\u0430\u0435\u0442\u0441\u044F.
` + "\u2022 \u0418\u0433\u0440\u0430 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u0436\u0435\u0439 \u043A\u0430\u043A \u0444\u0430\u043D\u0430\u0442\u0441\u043A\u0438\u0439 \u0432\u044B\u043C\u044B\u0448\u043B\u0435\u043D\u043D\u044B\u0439 \u0430\u043B\u044C\u0431\u043E\u043C; \u043F\u0440\u0430\u0432\u0430 \u043D\u0430 \u0433\u0435\u0440\u043E\u0438\u043D\u044C \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u0430\u0442 \u0438\u0445 \u0430\u0432\u0442\u043E\u0440\u0430\u043C.";
var PAYSUPPORT_TEXT = `\uD83D\uDCAB <b>\u041F\u043E\u043A\u0443\u043F\u043A\u0438 \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442</b>

` + `\u041F\u043E \u0432\u043E\u043F\u0440\u043E\u0441\u0430\u043C \u043E\u043F\u043B\u0430\u0442\u044B \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 Stars \u043F\u0438\u0448\u0438 \u0441\u044E\u0434\u0430: /support.
` + `\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u0438 \u0447\u0442\u043E \u0438\u043C\u0435\u043D\u043D\u043E \u043A\u0443\u043F\u0438\u043B \u2014 \u043C\u044B \u043D\u0430\u0439\u0434\u0451\u043C \u043F\u043B\u0430\u0442\u0451\u0436.

` + `\u0412\u0435\u0440\u043D\u0443\u0442\u044C Stars \u043C\u043E\u0436\u043D\u043E, \u0435\u0441\u043B\u0438 \u0442\u043E\u0432\u0430\u0440 \u043D\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D \u0438\u043B\u0438 \u043A\u0443\u043F\u043B\u0435\u043D \u043F\u043E \u043E\u0448\u0438\u0431\u043A\u0435. \u041F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 \u043F\u0440\u043E\u043F\u0443\u0441\u043A, \u043F\u043E\u0440\u0442\u0440\u0435\u0442 \u0438\u043B\u0438 \u043A\u043E\u0441\u043C\u0435\u0442\u0438\u043A\u0430 \u043E\u0442\u0437\u044B\u0432\u0430\u044E\u0442\u0441\u044F. \u0421\u0440\u043E\u043A \u0437\u0430\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u044F \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 \u0437\u0430\u0432\u0438\u0441\u0438\u0442 \u043E\u0442 Telegram.

` + "\u041F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0430 Telegram \u0437\u0432\u0451\u0437\u0434\u044B \u0437\u0430 \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u0432 \u0431\u043E\u0442\u0435 \u043D\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u0442 \u2014 \u0432\u043E\u0437\u0432\u0440\u0430\u0442 \u0434\u0435\u043B\u0430\u0435\u0442 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A.";
var SUPPORT_TEXT = `\uD83D\uDEDF <b>\u041F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0430 NoYume</b>

` + `\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u044E\u0434\u0430 \u0432 \u0431\u043E\u0442: \u043A\u043E\u0440\u043E\u0442\u043A\u043E, \u0447\u0442\u043E \u0441\u043B\u0443\u0447\u0438\u043B\u043E\u0441\u044C \u0438 \u043A\u043E\u0433\u0434\u0430. \u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F, \u0438 \u043C\u044B \u043E\u0442\u0432\u0435\u0442\u0438\u043C \u0442\u0435\u0431\u0435 \u0432 \u044D\u0442\u043E\u043C \u0436\u0435 \u0447\u0430\u0442\u0435.

` + `\u041F\u043E \u0434\u0435\u043D\u044C\u0433\u0430\u043C \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430\u043C Stars \u2014 \u043A\u043E\u043C\u0430\u043D\u0434\u0430 /paysupport.
` + "\u0423\u0441\u043B\u043E\u0432\u0438\u044F \u0438\u0433\u0440\u044B \u2014 /terms.";
var SUPPORT_ACK = "\uD83D\uDEDF \u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u043F\u0435\u0440\u0435\u0434\u0430\u043D\u043E. \u041E\u0442\u0432\u0435\u0442 \u043F\u0440\u0438\u0434\u0451\u0442 \u0432 \u044D\u0442\u043E\u0442 \u0447\u0430\u0442.";
var NOTIFY_ENABLED_TEXT = `\uD83C\uDF19 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u044B.

\u0412\u0435\u0447\u0435\u0440\u043E\u043C \u0431\u043E\u0442 \u043E\u0434\u0438\u043D \u0440\u0430\u0437 \u043D\u0430\u043F\u0438\u0448\u0435\u0442, \u0435\u0441\u043B\u0438 \u0434\u043D\u0435\u0432\u043D\u0430\u044F \u043F\u0435\u0447\u0430\u0442\u044C \u0435\u0449\u0451 \u043D\u0435 \u0441\u0442\u043E\u0438\u0442. \u041E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u2014 /notify.`;
var NOTIFY_DISABLED_TEXT = "\uD83C\uDF19 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u044B. \u0412\u0435\u0440\u043D\u0443\u0442\u044C \u2014 /notify.";

// server/telegram-worker.ts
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
async function handleUpdate(botToken, update, webAppUrl, store) {
  WEB_APP_URL = webAppUrl;
  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    let ok = true;
    let errorMessage = "\u0421\u0447\u0451\u0442 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D \u0438\u043B\u0438 \u0443\u0441\u0442\u0430\u0440\u0435\u043B";
    if (store) {
      const invoiceId = (q.invoice_payload ?? "").startsWith(STARS_PAYLOAD_PREFIX) ? q.invoice_payload.slice(STARS_PAYLOAD_PREFIX.length) : "";
      const invoice = invoiceId ? await store.get("SELECT stars, status FROM stars_invoices WHERE id = ?1", invoiceId) : null;
      ok = !!invoice && invoice.status === "pending" && q.currency === "XTR" && q.total_amount === invoice.stars;
    }
    await callApi(botToken, "answerPreCheckoutQuery", ok ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: errorMessage });
    return;
  }
  if (update.message?.successful_payment) {
    if (store)
      await handleSuccessfulPayment(store, update.message.successful_payment);
    return;
  }
  if (update.message?.refunded_payment) {
    if (store)
      await handleRefundedPayment(store, update.message.refunded_payment);
    return;
  }
  const from = update.message?.from ?? update.callback_query?.from;
  const chatId = update.message?.chat.id;
  const text = (update.message?.text ?? "").trim();
  const cmd = text.split(/\s+/)[0].split("@")[0].toLowerCase();
  const openButton = { inline_keyboard: [[{ text: "\uD83C\uDF19 \u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0438\u0433\u0440\u0443", web_app: { url: WEB_APP_URL ?? "" } }]] };
  if (chatId && (cmd === "/start" || cmd === "/game" || text === "/")) {
    await callApi(botToken, "sendMessage", startPayload(chatId));
    return;
  }
  if (chatId && cmd === "/terms") {
    await callApi(botToken, "sendMessage", { chat_id: chatId, text: TERMS_TEXT, parse_mode: "HTML", reply_markup: openButton });
    return;
  }
  if (chatId && cmd === "/paysupport") {
    await callApi(botToken, "sendMessage", { chat_id: chatId, text: PAYSUPPORT_TEXT, parse_mode: "HTML" });
    return;
  }
  if (chatId && cmd === "/support") {
    await callApi(botToken, "sendMessage", { chat_id: chatId, text: SUPPORT_TEXT, parse_mode: "HTML" });
    return;
  }
  if (chatId && cmd === "/notify") {
    let enabled = false;
    if (store) {
      const playerId = `tg:${from?.id ?? chatId}`;
      const current = await notifyEnabled(store, playerId);
      enabled = !current;
      await setNotify(store, playerId, enabled);
    }
    await callApi(botToken, "sendMessage", {
      chat_id: chatId,
      text: enabled ? NOTIFY_ENABLED_TEXT : NOTIFY_DISABLED_TEXT,
      reply_markup: openButton
    });
    return;
  }
  if (chatId && from && text) {
    if (store) {
      await store.run("INSERT INTO support_messages (player_id, text, at) VALUES (?1, ?2, ?3)", `tg:${from.id}`, text.slice(0, 2000), Date.now());
    }
    await callApi(botToken, "sendMessage", { chat_id: chatId, text: SUPPORT_ACK });
  }
}
function checkCronSecret(got, botToken, dedicated = "") {
  if (!got)
    return false;
  const want = webhookSecret(botToken);
  if (got.length === want.length && safeEqual2(got, want))
    return true;
  return !!dedicated && got.length === dedicated.length && safeEqual2(got, dedicated);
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
      { command: "game", description: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0438\u0433\u0440\u0443" },
      { command: "notify", description: "\u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u0432\u0435\u0447\u0435\u0440\u043E\u043C: \u0432\u043A\u043B/\u0432\u044B\u043A\u043B" },
      { command: "support", description: "\u041F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0430" },
      { command: "paysupport", description: "\u041F\u043E\u043A\u0443\u043F\u043A\u0438 \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442 Stars" },
      { command: "terms", description: "\u0423\u0441\u043B\u043E\u0432\u0438\u044F \u0438\u0433\u0440\u044B" }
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
    allowed_updates: ["message", "callback_query", "pre_checkout_query"],
    drop_pending_updates: false
  });
  out.webhook = hook.ok ? { url: webhookUrl } : hook.description;
  const info = await callApi(botToken, "getWebhookInfo", {});
  out.info = info.result ?? info.description;
  const me = await callApi(botToken, "getMe", {});
  out.me = me.result ?? me.description;
  return out;
}

// server/profile.ts
function profileCard(cardId) {
  if (!cardId)
    return null;
  const c = CARD_BY_ID.get(cardId);
  if (!c)
    return null;
  return {
    id: c.id,
    name: c.name,
    rarity: c.rarity,
    heroine: c.heroine,
    heroineName: HEROINE_BY_ID.get(c.heroine)?.name ?? c.heroine,
    art: c.art
  };
}
async function ownedSet(store, playerId) {
  const rows = await store.all("SELECT card_id FROM album WHERE player_id = ?1", playerId);
  return new Set(rows.map((r) => r.card_id));
}
async function statsOf(store, playerId, createdAt) {
  const album = await store.get("SELECT COUNT(*) AS n FROM album WHERE player_id = ?1", playerId);
  const wins = await store.get("SELECT COUNT(*) AS n FROM battle_results WHERE player_id = ?1 AND win = 1", playerId);
  const tower = await store.get("SELECT floor FROM tower_progress WHERE player_id = ?1", playerId);
  const trials = await store.get("SELECT COUNT(*) AS n FROM trial_progress WHERE player_id = ?1 AND claimed = 1", playerId);
  const level = await store.get("SELECT level FROM account_xp WHERE player_id = ?1", playerId);
  const echo = await store.get("SELECT echo FROM player_echo WHERE player_id = ?1", playerId);
  const streak = await streakView(store, playerId, dayKey());
  return {
    albumOwned: album?.n ?? 0,
    albumTotal: CARDS.length,
    wins: wins?.n ?? 0,
    towerFloor: tower?.floor ?? 0,
    trialsDone: trials?.n ?? 0,
    streakCurrent: streak.current,
    streakBest: streak.best,
    level: level?.level ?? 1,
    echo: echo?.echo ?? 0,
    createdAt
  };
}
async function profileView(store, playerId) {
  const player = await store.get("SELECT id, name, photo, created_at FROM players WHERE id = ?1", playerId);
  if (!player)
    throw new ApiError(404, "\u0418\u0433\u0440\u043E\u043A \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  const row = await store.get("SELECT main_card_id, showcase, updated_at FROM player_profile WHERE player_id = ?1", playerId);
  const owned = await ownedSet(store, playerId);
  let showcaseIdsRaw = [];
  if (row) {
    try {
      const parsed = JSON.parse(row.showcase);
      if (Array.isArray(parsed))
        showcaseIdsRaw = parsed.filter((x) => typeof x === "string");
    } catch {
      showcaseIdsRaw = [];
    }
  }
  const showcase = [0, 1, 2].map((i) => {
    const id = showcaseIdsRaw[i];
    if (!id || !owned.has(id))
      return null;
    return profileCard(id) ?? null;
  });
  const mainId = row?.main_card_id && owned.has(row.main_card_id) ? row.main_card_id : null;
  const ownedCards = [...owned].map((id) => profileCard(id)).filter((c) => !!c).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  return {
    playerId,
    name: player.name,
    photo: player.photo ?? null,
    main: profileCard(mainId),
    showcase,
    stats: await statsOf(store, playerId, player.created_at),
    ownedCards
  };
}
async function saveProfile(store, playerId, input) {
  const owned = await ownedSet(store, playerId);
  const showcaseInput = Array.isArray(input.showcase) ? input.showcase : [];
  if (showcaseInput.length > 3)
    throw new ApiError(400, "\u0412 \u0432\u0438\u0442\u0440\u0438\u043D\u0435 \u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 \u0442\u0440\u0451\u0445 \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A");
  const showcase = [];
  for (const id of showcaseInput) {
    if (typeof id !== "string" || !CARD_BY_ID.has(id))
      throw new ApiError(400, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 \u0432\u0438\u0442\u0440\u0438\u043D\u044B \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
    if (!owned.has(id))
      throw new ApiError(400, "\u042D\u0442\u043E\u0439 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u043D\u0435\u0442 \u0432 \u0442\u0432\u043E\u0451\u043C \u0430\u043B\u044C\u0431\u043E\u043C\u0435");
    if (!showcase.includes(id))
      showcase.push(id);
  }
  const existing = await store.get("SELECT main_card_id FROM player_profile WHERE player_id = ?1", playerId);
  let mainCardId = input.mainCardId === undefined ? existing?.main_card_id ?? null : input.mainCardId;
  if (mainCardId === "")
    mainCardId = null;
  if (mainCardId !== null) {
    if (!CARD_BY_ID.has(mainCardId) || !owned.has(mainCardId)) {
      throw new ApiError(400, "Main \u043C\u043E\u0436\u043D\u043E \u0432\u044B\u0431\u0440\u0430\u0442\u044C \u0442\u043E\u043B\u044C\u043A\u043E \u0438\u0437 \u0441\u0432\u043E\u0438\u0445 \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A");
    }
  }
  await store.run(`INSERT INTO player_profile (player_id, main_card_id, showcase, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(player_id) DO UPDATE SET main_card_id = excluded.main_card_id, showcase = excluded.showcase, updated_at = excluded.updated_at`, playerId, mainCardId, JSON.stringify(showcase), Date.now());
  const view = await profileView(store, playerId);
  return view;
}
async function publicProfile(store, playerId) {
  try {
    const view = await profileView(store, playerId);
    return { ...view, ownedCards: undefined };
  } catch {
    return null;
  }
}

// server/leaderboards.ts
var DAY_MS3 = 86400000;
var MONTHS_RU = [
  "\u044F\u043D\u0432\u0430\u0440\u044F",
  "\u0444\u0435\u0432\u0440\u0430\u043B\u044F",
  "\u043C\u0430\u0440\u0442\u0430",
  "\u0430\u043F\u0440\u0435\u043B\u044F",
  "\u043C\u0430\u044F",
  "\u0438\u044E\u043D\u044F",
  "\u0438\u044E\u043B\u044F",
  "\u0430\u0432\u0433\u0443\u0441\u0442\u0430",
  "\u0441\u0435\u043D\u0442\u044F\u0431\u0440\u044F",
  "\u043E\u043A\u0442\u044F\u0431\u0440\u044F",
  "\u043D\u043E\u044F\u0431\u0440\u044F",
  "\u0434\u0435\u043A\u0430\u0431\u0440\u044F"
];
function utcDayKey(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function isoWeekOf(ms) {
  const d = new Date(ms);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / DAY_MS3 + 1) / 7);
}
function weekInfo(ms = Date.now()) {
  const d = new Date(ms);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dow = (new Date(dayStart).getUTCDay() + 6) % 7;
  const start = dayStart - dow * DAY_MS3;
  const end = start + 7 * DAY_MS3;
  const sd = new Date(start);
  const ed = new Date(end - DAY_MS3);
  const label = sd.getUTCMonth() === ed.getUTCMonth() ? `${sd.getUTCDate()}\u2013${ed.getUTCDate()} ${MONTHS_RU[sd.getUTCMonth()]}` : `${sd.getUTCDate()} ${MONTHS_RU[sd.getUTCMonth()]} \u2014 ${ed.getUTCDate()} ${MONTHS_RU[ed.getUTCMonth()]}`;
  return {
    key: `${sd.getUTCFullYear()}-W${String(isoWeekOf(start)).padStart(2, "0")}`,
    start,
    end,
    startDay: utcDayKey(start),
    endDay: utcDayKey(end - DAY_MS3),
    label
  };
}
var BOARD_IDS = ["tower", "sparks", "trials"];
function mainInfo(cardId) {
  if (!cardId)
    return null;
  const c = CARD_BY_ID.get(cardId);
  if (!c)
    return null;
  return {
    id: c.id,
    name: c.name,
    art: c.art,
    heroineName: HEROINE_BY_ID.get(c.heroine)?.name ?? c.heroine
  };
}
async function rawBoard(store, board, week) {
  let rows;
  if (board === "tower") {
    rows = await store.all(`SELECT p.id, p.name, p.created_at, pp.main_card_id, COALESCE(tp.floor, 0) AS score
       FROM players p
       LEFT JOIN tower_progress tp ON tp.player_id = p.id
       LEFT JOIN player_profile pp ON pp.player_id = p.id
       WHERE COALESCE(tp.floor, 0) > 0`);
  } else if (board === "sparks") {
    rows = await store.all(`SELECT p.id, p.name, p.created_at, pp.main_card_id, COALESCE(l.s, 0) AS score
       FROM players p
       LEFT JOIN player_profile pp ON pp.player_id = p.id
       LEFT JOIN (
         SELECT player_id, SUM(delta) AS s FROM spark_ledger
         WHERE delta > 0 AND source != 'start' AND at >= ?1 AND at < ?2 GROUP BY player_id
       ) l ON l.player_id = p.id
       WHERE COALESCE(l.s, 0) > 0`, week.start, week.end);
  } else {
    rows = await store.all(`SELECT p.id, p.name, p.created_at, pp.main_card_id, COALESCE(t.c, 0) AS score
       FROM players p
       LEFT JOIN player_profile pp ON pp.player_id = p.id
       LEFT JOIN (
         SELECT player_id, COUNT(*) AS c FROM trial_progress WHERE claimed = 1 GROUP BY player_id
       ) t ON t.player_id = p.id
       WHERE COALESCE(t.c, 0) > 0`);
  }
  return rows.map((r) => ({
    playerId: r.id,
    name: r.name,
    score: r.score,
    createdAt: r.created_at,
    mainCardId: r.main_card_id
  }));
}
function makeSlice(entries, meId, topLimit = 30) {
  const sorted = [...entries].sort((a, b) => {
    if (b.score !== a.score)
      return b.score - a.score;
    if (a.createdAt !== b.createdAt)
      return a.createdAt - b.createdAt;
    return a.playerId.localeCompare(b.playerId);
  });
  const ranked = sorted.map((e, i) => ({ ...e, rank: i + 1 }));
  const top = ranked.slice(0, topLimit).map((e) => ({
    rank: e.rank,
    playerId: e.playerId,
    name: e.name,
    score: e.score,
    isMe: e.playerId === meId,
    main: mainInfo(e.mainCardId)
  }));
  const mine = ranked.find((e) => e.playerId === meId);
  return {
    top,
    me: mine ? { rank: mine.rank, score: mine.score } : null,
    total: ranked.length
  };
}
async function leaderboardsView(store, playerId, now = Date.now()) {
  const week = weekInfo(now);
  const meRow = await store.get("SELECT id, created_at FROM players WHERE id = ?1", playerId);
  const myCohortKey = weekInfo(meRow?.created_at ?? now).key;
  const cohortStart = weekInfo(meRow?.created_at ?? now).start;
  const cohortEnd = weekInfo(meRow?.created_at ?? now).end;
  const boards = {};
  let cohortSize = 0;
  for (const board of BOARD_IDS) {
    const entries = await rawBoard(store, board, week);
    const cohortEntries = entries.filter((e) => e.createdAt >= cohortStart && e.createdAt < cohortEnd);
    boards[board] = {
      all: makeSlice(entries, playerId),
      cohort: makeSlice(cohortEntries, playerId)
    };
    if (board === "tower") {
      const c = await store.get("SELECT COUNT(*) AS n FROM players WHERE created_at >= ?1 AND created_at < ?2", cohortStart, cohortEnd);
      cohortSize = c?.n ?? 0;
    }
    for (const row of boards[board].all.top.slice(0, 20)) {
      await store.run(`INSERT INTO leaderboard_snapshots (week, board, player_id, name, main_card_id, score, rank, at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(week, board, player_id) DO UPDATE SET
           name = excluded.name, main_card_id = excluded.main_card_id,
           score = excluded.score, rank = excluded.rank, at = excluded.at`, week.key, board, row.playerId, row.name, row.main?.id ?? null, row.score, row.rank, now);
    }
  }
  return {
    week: { key: week.key, label: week.label, start: week.start, end: week.end },
    cohort: { key: myCohortKey, label: `\u041D\u0435\u0434\u0435\u043B\u044F ${myCohortKey.split("-W")[1]}`, size: cohortSize },
    boards
  };
}
async function weekSnapshot(store, weekKey, board = "sparks", limit = 3) {
  const rows = await store.all("SELECT rank, name, score, main_card_id FROM leaderboard_snapshots WHERE week = ?1 AND board = ?2 ORDER BY rank LIMIT ?3", weekKey, board, limit);
  return rows.map((r) => ({
    rank: r.rank,
    name: r.name,
    score: r.score,
    main: mainInfo(r.main_card_id)
  }));
}

// content/events.ts
var WEEKLY_EVENTS = [
  {
    id: "moon-veil",
    title: "\u041B\u0443\u043D\u043D\u0430\u044F \u0432\u0443\u0430\u043B\u044C",
    kanji: "\u6708",
    accent: "#8fa8ff",
    line: "\u0413\u043E\u0440\u043E\u0434 \u043E\u043A\u0443\u0442\u044B\u0432\u0430\u0435\u0442 \u0441\u0432\u0435\u0442, \u0438 \u0442\u0435\u043D\u0438 \u043B\u043E\u0436\u0430\u0442\u0441\u044F \u043D\u0430 \u0441\u0442\u0443\u043F\u0435\u043D\u0438.",
    story: "\u041D\u0430\u0434 \u043A\u0432\u0430\u0440\u0442\u0430\u043B\u043E\u043C \u0432\u0441\u0442\u0430\u043B\u0430 \u043E\u0433\u0440\u043E\u043C\u043D\u0430\u044F \u043B\u0443\u043D\u0430, \u0438 \u043D\u043E\u0447\u043D\u044B\u0435 \u0444\u043E\u043D\u0430\u0440\u0438 \u043F\u043E\u0433\u0430\u0441\u043B\u0438 \u043E\u0434\u0438\u043D \u0437\u0430 \u0434\u0440\u0443\u0433\u0438\u043C. \u0412 \u044D\u0442\u0443 \u043D\u0435\u0434\u0435\u043B\u044E \u0433\u043E\u0440\u043E\u0436\u0430\u043D\u0435 \u0443\u0447\u0438\u043B\u0438\u0441\u044C \u0432\u0438\u0434\u0435\u0442\u044C \u0432 \u0442\u0435\u043C\u043D\u043E\u0442\u0435: \u043F\u043E\u0431\u0435\u0436\u0434\u0430\u043B\u0438, \u0437\u0430\u0436\u0438\u0433\u0430\u043B\u0438 \u043F\u0435\u0447\u0430\u0442\u0438 \u0438 \u043E\u0441\u0442\u0430\u0432\u043B\u044F\u043B\u0438 \u0441\u0432\u0435\u0442 \u0432 \u0447\u0443\u0436\u0438\u0445 \u0437\u0430\u043B\u0430\u0445. \u0423\u0442\u0440\u043E\u043C \u043D\u0430 \u0441\u0442\u0443\u043F\u0435\u043D\u044F\u0445 \u0441\u0432\u044F\u0442\u0438\u043B\u0438\u0449\u0430 \u043D\u0430\u0448\u043B\u0438 \u0441\u0435\u0440\u0435\u0431\u0440\u044F\u043D\u0443\u044E \u043B\u0435\u043D\u0442\u0443 \u2014 \u043F\u0430\u043C\u044F\u0442\u044C \u043E \u0442\u043E\u043C, \u0447\u0442\u043E \u043D\u043E\u0447\u044C \u0431\u044B\u043B\u0430 \u043D\u0430 \u0447\u044C\u0435\u0439-\u0442\u043E \u0441\u0442\u043E\u0440\u043E\u043D\u0435.",
    goals: [
      { id: "wins", label: "\u041E\u0434\u0435\u0440\u0436\u0430\u0442\u044C 3 \u043F\u043E\u0431\u0435\u0434\u044B \u0432 \u0431\u043E\u044F\u0445", kind: "wins", goal: 3, sparks: 50, echo: 1 },
      { id: "seals", label: "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 2 \u0434\u043D\u0435\u0432\u043D\u044B\u0435 \u043F\u0435\u0447\u0430\u0442\u0438", kind: "seals", goal: 2, sparks: 40, echo: 0 },
      { id: "night", label: "\u0412\u044B\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0447\u044C \u0433\u043E\u0440\u043E\u0434\u0430 2 \u0440\u0430\u0437\u0430", kind: "night", goal: 2, sparks: 60, echo: 1 }
    ]
  },
  {
    id: "paper-lanterns",
    title: "\u0411\u0443\u043C\u0430\u0436\u043D\u044B\u0435 \u0444\u043E\u043D\u0430\u0440\u0438",
    kanji: "\u706F",
    accent: "#f0a636",
    line: "\u041A\u0430\u0436\u0434\u044B\u0439 \u0437\u0430\u0436\u0436\u0451\u043D\u043D\u044B\u0439 \u0444\u043E\u043D\u0430\u0440\u044C \u2014 \u0447\u044C\u0451-\u0442\u043E \u043E\u0431\u0435\u0449\u0430\u043D\u0438\u0435 \u0432\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F.",
    story: "\u041A \u043F\u0435\u0440\u0435\u0443\u043B\u043A\u0443 \u043F\u0440\u0438\u0432\u044F\u0437\u0430\u043B\u0438 \u0431\u0443\u043C\u0430\u0436\u043D\u044B\u0435 \u0444\u043E\u043D\u0430\u0440\u0438 \u2014 \u043F\u043E \u043E\u0434\u043D\u043E\u043C\u0443 \u043D\u0430 \u043A\u0430\u0436\u0434\u043E\u0433\u043E, \u043A\u0442\u043E \u0435\u0449\u0451 \u043D\u0435 \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u043B \u043F\u0435\u0447\u0430\u0442\u044C. \u041E\u043D\u0438 \u0433\u043E\u0440\u0435\u043B\u0438 \u0440\u043E\u0432\u043D\u043E \u0441\u0442\u043E\u043B\u044C\u043A\u043E, \u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u0438\u043B\u0430\u0441\u044C \u043D\u0435\u0434\u0435\u043B\u044F. \u041A\u0442\u043E \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u043B \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0438 \u0438 \u043D\u0430\u0432\u0435\u0449\u0430\u043B \u0447\u0443\u0436\u0438\u0435 \u0437\u0430\u043B\u044B, \u0432\u0438\u0434\u0435\u043B, \u043A\u0430\u043A \u0444\u043E\u043D\u0430\u0440\u044C \u043D\u0430\u0434 \u0435\u0433\u043E \u0434\u043E\u043C\u043E\u043C \u0441\u0442\u0430\u043D\u043E\u0432\u0438\u043B\u0441\u044F \u0447\u0443\u0442\u044C \u044F\u0440\u0447\u0435. \u0412 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u043D\u043E\u0447\u044C \u0438\u0445 \u043E\u0442\u043F\u0443\u0441\u0442\u0438\u043B\u0438 \u0432 \u043D\u0435\u0431\u043E, \u0438 \u043D\u0435\u0431\u043E \u043D\u0430 \u043C\u0438\u0433 \u0441\u0442\u0430\u043B\u043E \u043F\u043E\u0445\u043E\u0436\u0435 \u043D\u0430 \u0441\u043E\u0437\u0432\u0435\u0437\u0434\u0438\u0435.",
    goals: [
      { id: "chests", label: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C 3 \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0438", kind: "chests", goal: 3, sparks: 50, echo: 0 },
      { id: "neighbours", label: "\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 3 \u043F\u0435\u0447\u0430\u0442\u0438 \u0432 \u0447\u0443\u0436\u0438\u0445 \u0437\u0430\u043B\u0430\u0445", kind: "neighbours", goal: 3, sparks: 60, echo: 1 },
      { id: "seals", label: "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 3 \u0434\u043D\u0435\u0432\u043D\u044B\u0435 \u043F\u0435\u0447\u0430\u0442\u0438", kind: "seals", goal: 3, sparks: 50, echo: 0 }
    ]
  },
  {
    id: "tide-of-memories",
    title: "\u041F\u0440\u0438\u043B\u0438\u0432 \u043F\u0430\u043C\u044F\u0442\u0438",
    kanji: "\u6F6E",
    accent: "#6ec8ff",
    line: "\u041C\u043E\u0440\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u0442 \u0437\u0430\u0431\u044B\u0442\u044B\u0435 \u043B\u0438\u0446\u0430 \u2014 \u0438 \u0437\u0430\u0431\u0438\u0440\u0430\u0435\u0442 \u043E\u0431\u0435\u0449\u0430\u043D\u0438\u044F.",
    story: "\u0412\u043E\u0434\u0430 \u043F\u043E\u0434\u043D\u044F\u043B\u0430\u0441\u044C \u043A \u0441\u0430\u043C\u044B\u043C \u043F\u0435\u0440\u0438\u043B\u0430\u043C \u043D\u0430\u0431\u0435\u0440\u0435\u0436\u043D\u043E\u0439. \u0412 \u043E\u0442\u0440\u0430\u0436\u0435\u043D\u0438\u044F\u0445 \u043C\u0435\u043B\u044C\u043A\u0430\u043B\u0438 \u043B\u0438\u0446\u0430, \u043A\u043E\u0442\u043E\u0440\u044B\u0445 \u043D\u0438\u043A\u0442\u043E \u043D\u0435 \u043F\u043E\u043C\u043D\u0438\u043B, \u0430 \u043D\u0430 \u043C\u043E\u043A\u0440\u043E\u043C \u043F\u0435\u0441\u043A\u0435 \u043E\u0441\u0442\u0430\u0432\u0430\u043B\u0438\u0441\u044C \u0437\u043D\u0430\u043A\u0438. \u041A\u0442\u043E \u0440\u0435\u0448\u0430\u043B\u0441\u044F \u0441\u044B\u0433\u0440\u0430\u0442\u044C \u0432 \xAB\u041F\u0430\u043C\u044F\u0442\u044C \u043D\u043E\u0447\u0438\xBB \u0438 \u0432\u044B\u0445\u043E\u0434\u0438\u0442\u044C \u043D\u0430 \u0431\u043E\u0438, \u0441\u043B\u044B\u0448\u0430\u043B \u0437\u0430 \u0441\u043F\u0438\u043D\u043E\u0439 \u0448\u0451\u043F\u043E\u0442 \u043F\u0440\u0438\u043B\u0438\u0432\u0430. \u041A\u043E\u0433\u0434\u0430 \u0432\u043E\u0434\u0430 \u043E\u0442\u0441\u0442\u0443\u043F\u0438\u043B\u0430, \u043D\u0430 \u043A\u0430\u043C\u043D\u044F\u0445 \u043E\u0441\u0442\u0430\u043B\u0430\u0441\u044C \u043E\u0434\u043D\u0430 \u0441\u0442\u0440\u043E\u043A\u0430: \xAB\u0412\u0441\u0451, \u0447\u0442\u043E \u0442\u044B \u0432\u0441\u043F\u043E\u043C\u043D\u0438\u043B, \u0442\u0435\u043F\u0435\u0440\u044C \u0442\u0432\u043E\u0451\xBB.",
    goals: [
      { id: "memory", label: "\u0421\u044B\u0433\u0440\u0430\u0442\u044C \u0432 \xAB\u041F\u0430\u043C\u044F\u0442\u044C \u043D\u043E\u0447\u0438\xBB 3 \u0440\u0430\u0437\u0430", kind: "memory", goal: 3, sparks: 50, echo: 1 },
      { id: "wins", label: "\u041E\u0434\u0435\u0440\u0436\u0430\u0442\u044C 5 \u043F\u043E\u0431\u0435\u0434 \u0432 \u0431\u043E\u044F\u0445", kind: "wins", goal: 5, sparks: 60, echo: 0 },
      { id: "night", label: "\u0412\u044B\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0447\u044C \u0433\u043E\u0440\u043E\u0434\u0430 2 \u0440\u0430\u0437\u0430", kind: "night", goal: 2, sparks: 60, echo: 1 }
    ]
  },
  {
    id: "fox-wedding",
    title: "\u041B\u0438\u0441\u0438\u0439 \u0441\u043B\u0435\u0434",
    kanji: "\u72D0",
    accent: "#ff7aa2",
    line: "\u041A\u0442\u043E-\u0442\u043E \u043F\u0443\u0442\u0430\u0435\u0442 \u0441\u043B\u0435\u0434\u044B, \u043A\u0442\u043E-\u0442\u043E \u043E\u0441\u0442\u0430\u0432\u043B\u044F\u0435\u0442 \u043F\u043E\u0434\u0441\u043A\u0430\u0437\u043A\u0438.",
    story: "\u0423 \u0432\u043E\u0440\u043E\u0442 \u0441\u0432\u044F\u0442\u0438\u043B\u0438\u0449\u0430 \u043F\u043E\u044F\u0432\u0438\u043B\u0438\u0441\u044C \u043B\u0438\u0441\u044C\u0438 \u0441\u043B\u0435\u0434\u044B, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u0432\u0435\u043B\u0438 \u0432 \u0440\u0430\u0437\u043D\u044B\u0435 \u0441\u0442\u043E\u0440\u043E\u043D\u044B \u0438 \u043D\u0438\u043A\u0443\u0434\u0430. \u0413\u043E\u0440\u043E\u0434 \u0440\u0430\u0437\u0434\u0435\u043B\u0438\u043B\u0441\u044F \u043D\u0430 \u0442\u0435\u0445, \u043A\u0442\u043E \u0448\u0451\u043B \u043F\u043E \u0441\u043B\u0435\u0434\u0443, \u0438 \u0442\u0435\u0445, \u043A\u0442\u043E \u043F\u0440\u043E\u0441\u0442\u043E \u0436\u0434\u0430\u043B \u0443 \u043E\u043A\u043D\u0430. \u041A \u043A\u043E\u043D\u0446\u0443 \u043D\u0435\u0434\u0435\u043B\u0438 \u0441\u043B\u0435\u0434\u044B \u0441\u043E\u0448\u043B\u0438\u0441\u044C \u0432 \u043E\u0434\u043D\u0443 \u0442\u0440\u043E\u043F\u0443 \u2014 \u043A \u0447\u0443\u0436\u043E\u043C\u0443 \u0437\u0430\u043B\u0443, \u0433\u0434\u0435 \u043A\u0442\u043E-\u0442\u043E \u043E\u0441\u0442\u0430\u0432\u0438\u043B \u043F\u0435\u0447\u0430\u0442\u044C. \u0413\u043E\u0432\u043E\u0440\u044F\u0442, \u043B\u0438\u0441\u0430 \u0432\u0441\u0451 \u044D\u0442\u043E \u0432\u0440\u0435\u043C\u044F \u0441\u043C\u043E\u0442\u0440\u0435\u043B\u0430 \u0438 \u0443\u043B\u044B\u0431\u0430\u043B\u0430\u0441\u044C.",
    goals: [
      { id: "neighbours", label: "\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 4 \u043F\u0435\u0447\u0430\u0442\u0438 \u0432 \u0447\u0443\u0436\u0438\u0445 \u0437\u0430\u043B\u0430\u0445", kind: "neighbours", goal: 4, sparks: 60, echo: 1 },
      { id: "chests", label: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C 2 \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0438", kind: "chests", goal: 2, sparks: 40, echo: 0 },
      { id: "wins", label: "\u041E\u0434\u0435\u0440\u0436\u0430\u0442\u044C 4 \u043F\u043E\u0431\u0435\u0434\u044B \u0432 \u0431\u043E\u044F\u0445", kind: "wins", goal: 4, sparks: 50, echo: 0 }
    ]
  },
  {
    id: "red-thread",
    title: "\u041A\u0440\u0430\u0441\u043D\u0430\u044F \u043D\u0438\u0442\u044C",
    kanji: "\u7CF8",
    accent: "#e0475e",
    line: "\u041D\u0438\u0442\u044C \u0442\u044F\u043D\u0435\u0442\u0441\u044F \u0447\u0435\u0440\u0435\u0437 \u0433\u043E\u0440\u043E\u0434 \u0438 \u0441\u0432\u044F\u0437\u044B\u0432\u0430\u0435\u0442 \u0442\u0435\u0445, \u043A\u0442\u043E \u043D\u0435 \u0441\u0434\u0430\u043B\u0441\u044F.",
    story: "\u041D\u0430 \u0440\u0430\u0441\u0441\u0432\u0435\u0442\u0435 \u0447\u0435\u0440\u0435\u0437 \u043A\u0432\u0430\u0440\u0442\u0430\u043B \u043F\u0440\u043E\u0442\u044F\u043D\u0443\u043B\u0438 \u043A\u0440\u0430\u0441\u043D\u0443\u044E \u043D\u0438\u0442\u044C. \u041E\u043D\u0430 \u0446\u0435\u043F\u043B\u044F\u043B\u0430\u0441\u044C \u0437\u0430 \u043F\u0435\u0440\u0438\u043B\u0430, \u0437\u0430 \u0444\u043E\u043D\u0430\u0440\u0438, \u0437\u0430 \u0440\u0443\u043A\u0430\u0432\u0430 \u0438 \u0432\u0435\u043B\u0430 \u0432\u0432\u0435\u0440\u0445 \u2014 \u043A \u0431\u0430\u0448\u043D\u0435. \u0422\u0435, \u043A\u0442\u043E \u043F\u043E\u0434\u043D\u0438\u043C\u0430\u043B\u0441\u044F \u043F\u043E \u044D\u0442\u0430\u0436\u0430\u043C, \u0447\u0443\u0432\u0441\u0442\u0432\u043E\u0432\u0430\u043B\u0438, \u043A\u0430\u043A \u043D\u0438\u0442\u044C \u043D\u0430\u0442\u044F\u0433\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u0441\u0438\u043B\u044C\u043D\u0435\u0435. \u0412 \u043A\u043E\u043D\u0446\u0435 \u043D\u0435\u0434\u0435\u043B\u0438 \u043E\u043D\u0430 \u043B\u043E\u043F\u043D\u0443\u043B\u0430 \u043E\u0442 \u043D\u0430\u043F\u0440\u044F\u0436\u0435\u043D\u0438\u044F, \u043D\u043E \u0443 \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0432 \u043A\u0430\u0440\u043C\u0430\u043D\u0435 \u043E\u0441\u0442\u0430\u043B\u0441\u044F \u0435\u0451 \u043A\u043E\u0440\u043E\u0442\u043A\u0438\u0439 \u043E\u0431\u0440\u044B\u0432\u043E\u043A \u2014 \u043D\u0430 \u0443\u0434\u0430\u0447\u0443.",
    goals: [
      { id: "wins", label: "\u041E\u0434\u0435\u0440\u0436\u0430\u0442\u044C 6 \u043F\u043E\u0431\u0435\u0434 \u0432 \u0431\u043E\u044F\u0445", kind: "wins", goal: 6, sparks: 70, echo: 1 },
      { id: "seals", label: "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 3 \u0434\u043D\u0435\u0432\u043D\u044B\u0435 \u043F\u0435\u0447\u0430\u0442\u0438", kind: "seals", goal: 3, sparks: 50, echo: 0 },
      { id: "neighbours", label: "\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 2 \u043F\u0435\u0447\u0430\u0442\u0438 \u0432 \u0447\u0443\u0436\u0438\u0445 \u0437\u0430\u043B\u0430\u0445", kind: "neighbours", goal: 2, sparks: 40, echo: 0 }
    ]
  },
  {
    id: "ink-rain",
    title: "\u0427\u0435\u0440\u043D\u0438\u043B\u044C\u043D\u044B\u0439 \u0434\u043E\u0436\u0434\u044C",
    kanji: "\u58A8",
    accent: "#c084f5",
    line: "\u0421 \u043D\u0435\u0431\u0430 \u043F\u0430\u0434\u0430\u044E\u0442 \u0447\u0435\u0440\u043D\u0438\u043B\u0430, \u0438 \u043D\u0430 \u0430\u0441\u0444\u0430\u043B\u044C\u0442\u0435 \u043F\u0440\u043E\u0441\u0442\u0443\u043F\u0430\u044E\u0442 \u0447\u0443\u0436\u0438\u0435 \u0441\u043D\u044B.",
    story: "\u0414\u043E\u0436\u0434\u044C \u0448\u0451\u043B \u0447\u0451\u0440\u043D\u044B\u043C\u0438 \u043A\u0430\u043F\u043B\u044F\u043C\u0438 \u0438 \u043E\u0441\u0442\u0430\u0432\u043B\u044F\u043B \u043D\u0430 \u0430\u0441\u0444\u0430\u043B\u044C\u0442\u0435 \u0441\u0442\u0440\u043E\u043A\u0438. \u0418\u0445 \u0447\u0438\u0442\u0430\u043B\u0438, \u043F\u043E\u043A\u0430 \u043D\u0435 \u0432\u044B\u0441\u043E\u0445\u043B\u043E: \u043E \u0441\u0442\u0430\u0440\u044B\u0445 \u0431\u043E\u044F\u0445, \u043E \u0437\u0430\u0431\u044B\u0442\u044B\u0445 \u0438\u043C\u0435\u043D\u0430\u0445, \u043E \u0442\u0435\u0445, \u043A\u0442\u043E \u043E\u0431\u0435\u0449\u0430\u043B \u0432\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F. \u0412 \u044D\u0442\u0443 \u043D\u0435\u0434\u0435\u043B\u044E \u043E\u0441\u043E\u0431\u0435\u043D\u043D\u043E \u0446\u0435\u043D\u0438\u043B\u0438\u0441\u044C \u043D\u043E\u0447\u0438, \u0432\u044B\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0435 \u0432 \u0437\u0430\u043B\u0435: \u043A\u0430\u0436\u0434\u0430\u044F \u0438\u0437 \u043D\u0438\u0445 \u0441\u0442\u0430\u043D\u043E\u0432\u0438\u043B\u0430\u0441\u044C \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435\u0439 \u043E\u0431\u0449\u0435\u0439 \u043A\u043D\u0438\u0433\u0438. \u0423\u0442\u0440\u043E\u043C \u043B\u0443\u0436\u0438 \u0432\u044B\u0441\u043E\u0445\u043B\u0438, \u0430 \u043A\u043D\u0438\u0433\u0430 \u043E\u0441\u0442\u0430\u043B\u0430\u0441\u044C \u2014 \u0432 \u0430\u0440\u0445\u0438\u0432\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0439.",
    goals: [
      { id: "night", label: "\u0412\u044B\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0447\u044C \u0433\u043E\u0440\u043E\u0434\u0430 3 \u0440\u0430\u0437\u0430", kind: "night", goal: 3, sparks: 60, echo: 1 },
      { id: "seals", label: "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 2 \u0434\u043D\u0435\u0432\u043D\u044B\u0435 \u043F\u0435\u0447\u0430\u0442\u0438", kind: "seals", goal: 2, sparks: 40, echo: 0 },
      { id: "wins", label: "\u041E\u0434\u0435\u0440\u0436\u0430\u0442\u044C 4 \u043F\u043E\u0431\u0435\u0434\u044B \u0432 \u0431\u043E\u044F\u0445", kind: "wins", goal: 4, sparks: 50, echo: 0 }
    ]
  },
  {
    id: "quiet-hearth",
    title: "\u0422\u0438\u0445\u0438\u0439 \u043E\u0447\u0430\u0433",
    kanji: "\u7089",
    accent: "#e07a3a",
    line: "\u0412 \u0433\u043E\u0440\u043E\u0434\u0435 \u0441\u0442\u0430\u043B\u043E \u0445\u043E\u043B\u043E\u0434\u043D\u0435\u0435, \u0438 \u0432\u0441\u0435 \u043F\u043E\u0442\u044F\u043D\u0443\u043B\u0438\u0441\u044C \u043A \u0442\u0451\u043F\u043B\u043E\u043C\u0443 \u0441\u0432\u0435\u0442\u0443.",
    story: "\u041D\u0435\u0434\u0435\u043B\u044F \u0432\u044B\u0434\u0430\u043B\u0430\u0441\u044C \u0442\u0438\u0445\u043E\u0439: \u0434\u043E\u0436\u0434\u0438, \u043A\u043E\u0440\u043E\u0442\u043A\u0438\u0435 \u0432\u0435\u0447\u0435\u0440\u0430, \u0437\u0430\u043F\u0430\u0445 \u0434\u044B\u043C\u0430 \u0438\u0437 \u043E\u043A\u043E\u043D. \u041B\u044E\u0434\u0438 \u0440\u0435\u0436\u0435 \u0432\u044B\u0445\u043E\u0434\u0438\u043B\u0438 \u043D\u0430 \u0443\u043B\u0438\u0446\u0443 \u0438 \u0447\u0430\u0449\u0435 \u0438\u0433\u0440\u0430\u043B\u0438 \u0432 \xAB\u041F\u0430\u043C\u044F\u0442\u044C \u043D\u043E\u0447\u0438\xBB, \u0441\u0438\u0434\u044F \u0443 \u043E\u0447\u0430\u0433\u0430. \u041A\u0442\u043E-\u0442\u043E \u0441\u0442\u0430\u0432\u0438\u043B \u043F\u0435\u0447\u0430\u0442\u0438, \u043A\u0442\u043E-\u0442\u043E \u043F\u0440\u043E\u0441\u0442\u043E \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u043B \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0438 \u0438 \u0441\u043B\u0443\u0448\u0430\u043B, \u043A\u0430\u043A \u043F\u043E\u0442\u0440\u0435\u0441\u043A\u0438\u0432\u0430\u044E\u0442 \u043F\u043E\u043B\u0435\u043D\u044C\u044F. \u0413\u043E\u0432\u043E\u0440\u044F\u0442, \u0432 \u044D\u0442\u0443 \u043D\u0435\u0434\u0435\u043B\u044E \u0434\u0430\u0436\u0435 \u0442\u0435\u043D\u0438 \u0432 \u0447\u0443\u0436\u0438\u0445 \u0437\u0430\u043B\u0430\u0445 \u0433\u0440\u0435\u043B\u0438\u0441\u044C \u0443 \u043E\u0434\u043D\u043E\u0433\u043E \u043E\u0433\u043D\u044F.",
    goals: [
      { id: "chests", label: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C 4 \u0448\u043A\u0430\u0442\u0443\u043B\u043A\u0438", kind: "chests", goal: 4, sparks: 60, echo: 0 },
      { id: "memory", label: "\u0421\u044B\u0433\u0440\u0430\u0442\u044C \u0432 \xAB\u041F\u0430\u043C\u044F\u0442\u044C \u043D\u043E\u0447\u0438\xBB 2 \u0440\u0430\u0437\u0430", kind: "memory", goal: 2, sparks: 40, echo: 0 },
      { id: "seals", label: "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 4 \u0434\u043D\u0435\u0432\u043D\u044B\u0435 \u043F\u0435\u0447\u0430\u0442\u0438", kind: "seals", goal: 4, sparks: 60, echo: 1 }
    ]
  },
  {
    id: "first-star",
    title: "\u041F\u0435\u0440\u0432\u0430\u044F \u0437\u0432\u0435\u0437\u0434\u0430",
    kanji: "\u661F",
    accent: "#ffd36e",
    line: "\u041D\u0430\u0434 \u0431\u0430\u0448\u043D\u0435\u0439 \u0437\u0430\u0436\u0433\u043B\u0430\u0441\u044C \u0437\u0432\u0435\u0437\u0434\u0430, \u0438 \u0432\u0441\u0435 \u0441\u043C\u043E\u0442\u0440\u0435\u043B\u0438 \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u0432\u0435\u0440\u0445.",
    story: "\u041D\u0430\u0434 \u0441\u0430\u043C\u043E\u0439 \u0432\u044B\u0441\u043E\u043A\u043E\u0439 \u0431\u0430\u0448\u043D\u0435\u0439 \u0432\u0441\u043F\u044B\u0445\u043D\u0443\u043B\u0430 \u0437\u0432\u0435\u0437\u0434\u0430, \u043A\u043E\u0442\u043E\u0440\u043E\u0439 \u043D\u0435 \u0431\u044B\u043B\u043E \u043D\u0430 \u043A\u0430\u0440\u0442\u0430\u0445. \u0412\u0441\u044E \u043D\u0435\u0434\u0435\u043B\u044E \u043B\u044E\u0434\u0438 \u043F\u043E\u0434\u043D\u0438\u043C\u0430\u043B\u0438\u0441\u044C \u043F\u043E \u044D\u0442\u0430\u0436\u0430\u043C, \u0447\u0442\u043E\u0431\u044B \u0443\u0432\u0438\u0434\u0435\u0442\u044C \u0435\u0451 \u0431\u043B\u0438\u0436\u0435, \u0438 \u0440\u0430\u0441\u0441\u043A\u0430\u0437\u044B\u0432\u0430\u043B\u0438 \u0434\u0440\u0443\u0433 \u0434\u0440\u0443\u0433\u0443, \u0447\u0442\u043E \u0437\u0430\u0433\u0430\u0434\u0430\u043B\u0438. \u041A\u0442\u043E-\u0442\u043E \u0434\u043E\u0448\u0451\u043B \u0434\u043E \u043A\u0440\u044B\u0448\u0438, \u043A\u0442\u043E-\u0442\u043E \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u043B\u0441\u044F \u043D\u0430 \u043F\u043E\u043B\u043F\u0443\u0442\u0438 \u2014 \u043D\u043E \u0437\u0432\u0435\u0437\u0434\u0430 \u0441\u0432\u0435\u0442\u0438\u043B\u0430 \u0432\u0441\u0435\u043C \u043E\u0434\u0438\u043D\u0430\u043A\u043E\u0432\u043E. \u041A\u043E\u0433\u0434\u0430 \u043E\u043D\u0430 \u043F\u043E\u0433\u0430\u0441\u043B\u0430, \u0432 \u0433\u043E\u0440\u043E\u0434\u0435 \u0441\u0442\u0430\u043B\u043E \u043D\u0430 \u043E\u0434\u043D\u0443 \u043E\u0431\u0449\u0443\u044E \u043C\u0435\u0447\u0442\u0443 \u0431\u043E\u043B\u044C\u0448\u0435.",
    goals: [
      { id: "wins", label: "\u041E\u0434\u0435\u0440\u0436\u0430\u0442\u044C 5 \u043F\u043E\u0431\u0435\u0434 \u0432 \u0431\u043E\u044F\u0445", kind: "wins", goal: 5, sparks: 60, echo: 0 },
      { id: "night", label: "\u0412\u044B\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0447\u044C \u0433\u043E\u0440\u043E\u0434\u0430 2 \u0440\u0430\u0437\u0430", kind: "night", goal: 2, sparks: 50, echo: 1 },
      { id: "neighbours", label: "\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C 3 \u043F\u0435\u0447\u0430\u0442\u0438 \u0432 \u0447\u0443\u0436\u0438\u0445 \u0437\u0430\u043B\u0430\u0445", kind: "neighbours", goal: 3, sparks: 50, echo: 0 }
    ]
  }
];
function eventForWeek(week) {
  const n = WEEKLY_EVENTS.length;
  return WEEKLY_EVENTS[(week % n + n) % n];
}

// server/events.ts
async function progressOf(store, playerId, kind, week, cache) {
  if (cache.has(kind))
    return cache.get(kind);
  let n = 0;
  switch (kind) {
    case "wins": {
      const r = await store.get("SELECT COUNT(*) AS n FROM battle_results WHERE player_id = ?1 AND win = 1 AND at >= ?2 AND at < ?3", playerId, week.start, week.end);
      n = r?.n ?? 0;
      break;
    }
    case "chests": {
      const r = await store.get("SELECT COUNT(*) AS n FROM offers WHERE player_id = ?1 AND used = 1 AND created_at >= ?2 AND created_at < ?3", playerId, week.start, week.end);
      n = r?.n ?? 0;
      break;
    }
    case "seals": {
      const r = await store.get("SELECT COUNT(*) AS n FROM spark_ledger WHERE player_id = ?1 AND source = 'seal' AND at >= ?2 AND at < ?3", playerId, week.start, week.end);
      n = r?.n ?? 0;
      break;
    }
    case "neighbours": {
      const r = await store.get("SELECT COUNT(*) AS n FROM hall_seals WHERE player_id = ?1 AND day >= ?2 AND day <= ?3", playerId, week.startDay, week.endDay);
      n = r?.n ?? 0;
      break;
    }
    case "night": {
      const r = await store.get("SELECT COUNT(*) AS n FROM nights WHERE player_id = ?1 AND published_at >= ?2 AND published_at < ?3", playerId, week.start, week.end);
      n = r?.n ?? 0;
      break;
    }
    case "memory": {
      const r = await store.get("SELECT COUNT(*) AS n FROM memory_days WHERE player_id = ?1 AND started_at >= ?2 AND started_at < ?3", playerId, week.start, week.end);
      n = r?.n ?? 0;
      break;
    }
    case "towerFloor": {
      const r = await store.get("SELECT COALESCE(MAX(floor), 0) AS f FROM tower_progress WHERE player_id = ?1", playerId);
      n = r?.f ?? 0;
      break;
    }
  }
  cache.set(kind, n);
  return n;
}
function eventKey(week, ev) {
  return `${week.key}:${ev.id}`;
}
async function claimedSet(store, playerId, key) {
  const rows = await store.all("SELECT goal_id FROM event_claims WHERE player_id = ?1 AND event_key = ?2", playerId, key);
  return new Set(rows.map((r) => r.goal_id));
}
async function activeFor(store, playerId, ev, week, now) {
  const key = eventKey(week, ev);
  const claimed = await claimedSet(store, playerId, key);
  const cache = new Map;
  const goals = [];
  for (const g of ev.goals) {
    const raw = await progressOf(store, playerId, g.kind, week, cache);
    const progress = Math.min(g.goal, raw);
    goals.push({
      id: g.id,
      label: g.label,
      kind: g.kind,
      goal: g.goal,
      progress,
      sparks: g.sparks,
      echo: g.echo,
      claimed: claimed.has(g.id),
      ready: progress >= g.goal && !claimed.has(g.id)
    });
  }
  return {
    key,
    eventId: ev.id,
    title: ev.title,
    kanji: ev.kanji,
    accent: ev.accent,
    line: ev.line,
    story: ev.story,
    weekKey: week.key,
    weekLabel: week.label,
    startsAt: week.start,
    endsAt: week.end,
    msLeft: Math.max(0, week.end - now),
    goals,
    claimedCount: goals.filter((g) => g.claimed).length,
    done: goals.every((g) => g.claimed)
  };
}
async function eventsView(store, playerId, now = Date.now()) {
  const curWeek = weekInfo(now);
  const ev = eventForWeek(isoWeekOf(curWeek.start));
  const current = await activeFor(store, playerId, ev, curWeek, now);
  const archive = [];
  for (let i = 1;i <= 8; i++) {
    const w = weekInfo(curWeek.start - i * 7 * 86400000);
    const past = eventForWeek(isoWeekOf(w.start));
    const key = eventKey(w, past);
    const claimed = await claimedSet(store, playerId, key);
    const cache = new Map;
    const goals = [];
    for (const g of past.goals) {
      const raw = await progressOf(store, playerId, g.kind, w, cache);
      goals.push({
        id: g.id,
        label: g.label,
        goal: g.goal,
        progress: Math.min(g.goal, raw),
        claimed: claimed.has(g.id)
      });
    }
    archive.push({
      key,
      weekKey: w.key,
      weekLabel: w.label,
      startsAt: w.start,
      endsAt: w.end,
      eventId: past.id,
      title: past.title,
      kanji: past.kanji,
      accent: past.accent,
      line: past.line,
      story: past.story,
      goals,
      claimedCount: claimed.size,
      completed: goals.length > 0 && goals.every((g) => g.claimed),
      top: await weekSnapshot(store, w.key, "sparks", 3)
    });
  }
  return { current, archive };
}
async function claimEventGoal(store, playerId, goalId, now = Date.now()) {
  const week = weekInfo(now);
  const ev = eventForWeek(isoWeekOf(week.start));
  const def = ev.goals.find((g) => g.id === goalId);
  if (!def)
    throw new ApiError(404, "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  const key = eventKey(week, ev);
  const claimed = await claimedSet(store, playerId, key);
  if (claimed.has(goalId))
    throw new ApiError(409, "\u041D\u0430\u0433\u0440\u0430\u0434\u0430 \u0443\u0436\u0435 \u0437\u0430\u0431\u0440\u0430\u043D\u0430");
  const cache = new Map;
  const raw = await progressOf(store, playerId, def.kind, week, cache);
  if (raw < def.goal)
    throw new ApiError(400, "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u0435\u0449\u0451 \u043D\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u043E");
  const changed = await store.runChanges("INSERT OR IGNORE INTO event_claims (player_id, event_key, goal_id, at) VALUES (?1, ?2, ?3, ?4)", playerId, key, goalId, now);
  if (!changed)
    throw new ApiError(409, "\u041D\u0430\u0433\u0440\u0430\u0434\u0430 \u0443\u0436\u0435 \u0437\u0430\u0431\u0440\u0430\u043D\u0430");
  await creditSparks(store, playerId, def.sparks, "event", `${ev.id}:${goalId}`);
  if (def.echo > 0)
    await addEcho(store, playerId, def.echo);
  const fresh = await store.get("SELECT sparks FROM players WHERE id = ?1", playerId);
  return {
    goalId,
    gained: { sparks: def.sparks, echo: def.echo },
    sparks: fresh?.sparks ?? 0,
    echo: await getEcho(store, playerId)
  };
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
  async scheduled(_event, env) {
    const botToken = env.BOT_TOKEN ?? env.BOT_TOKEN_TELEGRAM ?? env.TELEGRAM_BOT_TOKEN ?? "";
    if (!botToken)
      return;
    const store = new D1Store(env.DB);
    const origin = env.APP_URL ?? "";
    if (origin)
      await runEveningNotify(store, botToken, origin);
  },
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
        await handleUpdate(botToken, update, new URL(req.url).origin, store);
        return json({ ok: true });
      }
      if (path === "/api/meta" && method === "GET") {
        return json(metaView(authMode));
      }
      if (path.startsWith("/api/night/") && method === "GET") {
        let nightId = path.slice("/api/night/".length);
        try {
          nightId = decodeURIComponent(nightId);
        } catch {
          return json({ error: "\u041F\u043B\u043E\u0445\u043E\u0439 id" }, 400);
        }
        const night = await nightById(store, nightId);
        if (!night)
          return json({ error: "\u041D\u043E\u0447\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430" }, 404);
        return json(night);
      }
      if (path.startsWith("/api/profile/") && method === "GET") {
        let id = path.slice("/api/profile/".length);
        try {
          id = decodeURIComponent(id);
        } catch {
          return json({ error: "\u041F\u043B\u043E\u0445\u043E\u0439 id" }, 400);
        }
        const profile = await publicProfile(store, id);
        if (!profile)
          return json({ error: "\u041F\u0440\u043E\u0444\u0438\u043B\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D" }, 404);
        return json(profile);
      }
      if (path === "/api/notify/run" && method === "POST") {
        if (!botToken)
          return json({ error: "\u0411\u043E\u0442 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D" }, 400);
        const got = req.headers.get("x-noyume-cron") ?? "";
        if (!checkCronSecret(got, botToken, env.NOTIFY_CRON_SECRET ?? ""))
          return json({ error: "\u041F\u043B\u043E\u0445\u043E\u0439 \u0441\u0435\u043A\u0440\u0435\u0442" }, 401);
        return json(await runEveningNotify(store, botToken, url.origin));
      }
      const user = identify(req, botToken);
      const player = await ensurePlayer(store, user.id, {
        name: user.name,
        username: user.username,
        photo: user.photo
      });
      if (path === "/api/state" && method === "GET")
        return json(await stateView(store, player, authMode));
      if (path === "/api/profile" && method === "GET")
        return json(await profileView(store, player.id));
      if (path === "/api/profile" && method === "POST") {
        const body = await readJson(req);
        return json(await saveProfile(store, player.id, body));
      }
      if (path === "/api/bonds" && method === "GET")
        return json(await bondsView(store, player.id));
      if (path === "/api/bonds/open" && method === "POST") {
        const body = await readJson(req);
        if (!body.heroineId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D heroineId" }, 400);
        return json(await openBond(store, player.id, body.heroineId, Number(body.chapter ?? 1)));
      }
      if (path === "/api/leaderboards" && method === "GET")
        return json(await leaderboardsView(store, player.id));
      if (path === "/api/events" && method === "GET")
        return json(await eventsView(store, player.id));
      if (path === "/api/events/claim" && method === "POST") {
        const body = await readJson(req);
        if (!body.goalId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D goalId" }, 400);
        return json(await claimEventGoal(store, player.id, body.goalId));
      }
      if (path === "/api/notify" && method === "GET")
        return json({ enabled: await notifyEnabled(store, player.id) });
      if (path === "/api/notify" && method === "POST") {
        const body = await readJson(req);
        return json(await setNotify(store, player.id, !!body.enabled));
      }
      if (path === "/api/birthday/claim" && method === "POST") {
        const body = await readJson(req);
        if (!body.heroineId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D heroineId" }, 400);
        return json(await claimBirthday(store, player.id, body.heroineId));
      }
      if (path === "/api/battle/team" && method === "GET")
        return json(await getTeam(store, player.id));
      if (path === "/api/battle/team" && method === "POST") {
        const body = await readJson(req);
        return json(await setTeam(store, player.id, body.instanceIds ?? []));
      }
      if (path === "/api/chapters" && method === "GET")
        return json(await chaptersView(store, player.id));
      if (path === "/api/tower" && method === "GET")
        return json(await towerView(store, player.id));
      if (path === "/api/trials" && method === "GET")
        return json(await trialsView(store, player.id));
      if (path === "/api/shop" && method === "GET")
        return json(await shopView(store, player.id));
      if (path === "/api/shop/buy" && method === "POST") {
        const body = await readJson(req);
        return json(await buySparkItem(store, player.id, body.kind ?? "", body.itemId ?? ""));
      }
      if (path === "/api/shop/archive/buy" && method === "POST") {
        const body = await readJson(req);
        return json(await buyArchiveItem(store, player.id, body.itemId ?? ""));
      }
      if (path === "/api/economy/ledger" && method === "GET") {
        return json(await ledgerView(store, player.id, Number(url.searchParams.get("limit") ?? 50)));
      }
      if (path === "/api/shop/history" && method === "GET") {
        return json({
          ledger: (await ledgerView(store, player.id, 50)).entries,
          payments: await starsPaymentsView(store, player.id)
        });
      }
      if (path === "/api/shop/stars" && method === "GET")
        return json(await starsView(store, player.id));
      if (path === "/api/shop/stars/invoice" && method === "POST") {
        const body = await readJson(req);
        if (authMode === "dev") {
          return json(await createDevInvoice(store, player.id, body.productId ?? "", body.cardId ?? ""));
        }
        return json(await createStarsInvoice(store, player.id, body.productId ?? "", body.cardId ?? "", botToken));
      }
      if (path === "/api/shop/stars/dev-pay" && method === "POST") {
        if (authMode !== "dev")
          return json({ error: "\u0422\u043E\u043B\u044C\u043A\u043E \u0432 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u043E\u043C \u0440\u0435\u0436\u0438\u043C\u0435" }, 403);
        const body = await readJson(req);
        return json(await devPay(store, player.id, body.invoiceId ?? ""));
      }
      if (path === "/api/shop/stars/claim" && method === "POST")
        return json(await claimPassDaily(store, player.id));
      if (path === "/api/trials/claim" && method === "POST") {
        const body = await readJson(req);
        if (!body.heroineId || !body.step)
          return json({ error: "\u041D\u0443\u0436\u043D\u044B heroineId \u0438 step" }, 400);
        return json(await claimTrial(store, player.id, body.heroineId, Number(body.step)));
      }
      if (path === "/api/synergies" && method === "GET")
        return json(await synergiesView(store, player.id));
      if (path === "/api/battle/start" && method === "POST") {
        const body = await readJson(req);
        if (!body.stageId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D stageId" }, 400);
        return json(await startBattleApi(store, player.id, body.stageId, body.difficulty ?? "normal"));
      }
      if (path === "/api/battle/action" && method === "POST") {
        const body = await readJson(req);
        if (!body.battleId || !body.action)
          return json({ error: "\u041D\u0443\u0436\u043D\u044B battleId \u0438 action" }, 400);
        const type = body.action.type === "ability" ? "ability" : "basic";
        return json(await battleAction(store, player.id, body.battleId, {
          type,
          unitIdx: Number(body.action.unitIdx ?? 0),
          targetIdx: Number(body.action.targetIdx ?? 0)
        }));
      }
      if (path === "/api/battle/turn" && method === "POST") {
        const body = await readJson(req);
        if (!body.battleId || !body.action)
          return json({ error: "\u041D\u0443\u0436\u043D\u044B battleId \u0438 action" }, 400);
        const type = body.action.type === "ability" ? "ability" : "basic";
        return json(await battleTurn(store, player.id, body.battleId, {
          type,
          unitIdx: Number(body.action.unitIdx ?? 0),
          targetIdx: Number(body.action.targetIdx ?? 0)
        }));
      }
      if (path === "/api/battle/view" && method === "GET") {
        const battleId = url.searchParams.get("battleId") ?? "";
        if (!battleId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D battleId" }, 400);
        return json(await battleView(store, player.id, battleId));
      }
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
      if (path === "/api/cards/merge" && method === "POST") {
        const body = await readJson(req);
        if (!body.cardId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D cardId" }, 400);
        const result = await mergeCard(store, player.id, body.cardId);
        await achievementEvent(store, player.id, "merge");
        return json(result);
      }
      if (path === "/api/cards/progress" && method === "GET") {
        return json(await progressListView(store, player.id));
      }
      if (path === "/api/quests" && method === "GET")
        return json(await questsView(store, player.id));
      if (path === "/api/quests/claim" && method === "POST") {
        const body = await readJson(req);
        if (!body.questId)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D questId" }, 400);
        return json(await claimQuest(store, player.id, body.questId));
      }
      if (path === "/api/achievements" && method === "GET")
        return json(await achievementsView(store, player.id));
      if (path === "/api/achievements/claim" && method === "POST") {
        const body = await readJson(req);
        if (!body.id)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D id" }, 400);
        return json(await claimAchievement(store, player.id, body.id));
      }
      if (path === "/api/memory/start" && method === "POST")
        return json(await memoryStart(store, player.id));
      if (path === "/api/memory/finish" && method === "POST") {
        const body = await readJson(req);
        if (!body.gameNo)
          return json({ error: "\u041D\u0443\u0436\u0435\u043D gameNo" }, 400);
        return json(await memoryFinish(store, player.id, body.gameNo, body.seq));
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
      const status = err?.status;
      if (typeof status === "number" && status >= 400 && status < 500 && err instanceof Error) {
        return json({ error: err.message }, status);
      }
      console.error("[api]", method, path, err);
      return json({ error: "\u0412\u043D\u0443\u0442\u0440\u0435\u043D\u043D\u044F\u044F \u043E\u0448\u0438\u0431\u043A\u0430" }, 500);
    }
  }
};
export {
  worker_default as default
};
