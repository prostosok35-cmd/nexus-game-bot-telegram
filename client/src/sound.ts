// Звук NoYume (итерация 5.1): без файлов, но не «пищалки».
// Единая ночная палитра: кото (щипок), храмовый колокол, стекло, тайко (глухой барабан),
// дерево, бумага. Все звуки собраны из слоёв в одной тональности (ре минор/пентатоника),
// проходят через компрессор и искусственную реверберацию; каждый повтор чуть отличается
// по высоте, громкости и панораме — чтобы не звучать механически.
// Музыка — отдельные треки автора: /audio/theme.mp3 (и /audio/battle.mp3).
const MUTE_KEY = "noyume:mute";

export type SfxName =
  | "tap"
  | "chest"
  | "pick"
  | "manifest"
  | "win"
  | "lose"
  | "seal"
  | "buy"
  | "coin"
  | "error"
  | "hit"
  | "crit"
  | "heal"
  | "ability"
  | "debuff"
  | "slash"
  | "cast"
  | "down"
  | "birthday";

type Ctx = AudioContext;

export interface SoundEngine {
  ctx: Ctx;
  master: GainNode;
  wet: GainNode;
  noise: AudioBuffer;
  pink: AudioBuffer;
}

let engine: SoundEngine | null = null;
let failed = false;
let muted = localStorage.getItem(MUTE_KEY) === "1";
let bgm: HTMLAudioElement | null = null;
let bgmKind: "off" | "theme" | "battle" = "off";

// Миди-нота → Гц. Тональность: ре минорная пентатоника (D F G A C) + ми-бемоль для тревоги.
const Hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const D4 = 62, Eb4 = 63, F4 = 65, G4 = 67, A4 = 69, B4 = 71, C5 = 72, D5 = 74, E5 = 76, G5 = 79, A5 = 81, B5 = 83, D6 = 86, E6 = 88, A6 = 93;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const cents = (freq: number, c: number) => freq * Math.pow(2, c / 1200);

function noiseBuffer(c: Ctx, pink = false): AudioBuffer {
  const len = Math.floor(c.sampleRate * 1.2);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  if (!pink) {
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } else {
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.033;
      b2 = 0.95 * b2 + w * 0.04;
      d[i] = (b0 + b1 + b2 + w * 0.02) * 1.6;
    }
  }
  return buf;
}

// Импульс для реверберации: шум с быстрым спадом и мягким «тёмным» хвостом.
function impulse(c: Ctx, seconds = 1.9, decay = 2.8): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const n = Math.random() * 2 - 1;
      lp = lp * 0.72 + n * 0.28; // убираем резкие верха
      d[i] = lp * Math.pow(1 - t, decay) * (ch ? 0.92 : 1);
    }
  }
  return buf;
}

function getEngine(): SoundEngine | null {
  if (engine) return engine;
  if (failed) return null;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) {
      failed = true;
      return null;
    }
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    master.connect(comp).connect(ctx.destination);

    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.24;
    conv.connect(wet).connect(master);

    engine = { ctx, master, wet, noise: noiseBuffer(ctx), pink: noiseBuffer(ctx, true) };
    return engine;
  } catch {
    failed = true;
    return null;
  }
}

function wake(e: SoundEngine) {
  if (e.ctx.state === "suspended") void e.ctx.resume();
}

// connects a source/gain to dry master and to reverb send
function route(e: SoundEngine, node: AudioNode, wet = 0.2, pan = 0) {
  let tail: AudioNode = node;
  if (pan && typeof e.ctx.createStereoPanner === "function") {
    const p = e.ctx.createStereoPanner();
    p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
    node.connect(p);
    tail = p;
  }
  tail.connect(e.master);
  if (wet > 0) {
    const s = e.ctx.createGain();
    s.gain.value = wet;
    tail.connect(s).connect(e.wet);
  }
}

/* ── голоса-инструменты ─────────────────────────────── */

// Кото/щипок: треугольник + мягкий обертон, фильтр закрывается со временем.
function pluck(
  e: SoundEngine,
  opts: { midi: number; t?: number; dur?: number; gain?: number; bright?: number; wet?: number; pan?: number; bend?: number },
) {
  const { ctx } = e;
  const t = ctx.currentTime + (opts.t ?? 0);
  const dur = opts.dur ?? 0.9;
  const gain = (opts.gain ?? 0.09) * rand(0.9, 1.08);
  const freq = cents(Hz(opts.midi), rand(-5, 5));
  const bright = opts.bright ?? 1;
  const out = ctx.createGain();
  out.gain.value = gain;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(Math.min(9000, freq * (5.5 * bright)), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(280, freq * 1.6), t + dur * 0.75);
  lp.Q.value = 1.1;
  lp.connect(out);

  const o1 = ctx.createOscillator();
  o1.type = "triangle";
  o1.frequency.setValueAtTime(freq * (opts.bend ?? 1.012), t);
  o1.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
  const g1 = ctx.createGain();
  g1.gain.setValueAtTime(0.0001, t);
  g1.gain.exponentialRampToValueAtTime(1, t + 0.006);
  g1.gain.exponentialRampToValueAtTime(0.28, t + 0.09);
  g1.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o1.connect(g1).connect(lp);

  const o2 = ctx.createOscillator();
  o2.type = "sawtooth";
  o2.frequency.setValueAtTime(freq * 2.003, t);
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(0.16 * bright, t + 0.004);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.32, dur * 0.45));
  o2.connect(g2).connect(lp);

  // щелчок медиатора
  const pk = ctx.createBufferSource();
  pk.buffer = e.noise;
  const pf = ctx.createBiquadFilter();
  pf.type = "bandpass";
  pf.frequency.value = Math.min(6500, freq * 6.5);
  pf.Q.value = 2.5;
  const pg = ctx.createGain();
  pg.gain.setValueAtTime(0.045 * bright, t);
  pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  pk.connect(pf).connect(pg).connect(lp);
  pk.start(t, rand(0, 0.8), 0.06);

  route(e, out, opts.wet ?? 0.28, (opts.pan ?? 0) + rand(-0.12, 0.12));
  const stopAt = t + dur + 0.08;
  o1.start(t); o1.stop(stopAt);
  o2.start(t); o2.stop(stopAt);
}

// Храмовый/стеклянный колокол: FM с негармоническими обертонами и биением.
function bell(
  e: SoundEngine,
  opts: { midi: number; t?: number; dur?: number; gain?: number; wet?: number; pan?: number; temple?: boolean },
) {
  const { ctx } = e;
  const t = ctx.currentTime + (opts.t ?? 0);
  const dur = opts.dur ?? 1.8;
  const gain = (opts.gain ?? 0.07) * rand(0.92, 1.06);
  const freq = cents(Hz(opts.midi), rand(-3, 3));
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  route(e, out, opts.wet ?? 0.45, (opts.pan ?? 0) + rand(-0.1, 0.1));

  const partials = opts.temple ? [1, 2.02, 2.74, 4.07, 5.4] : [1, 2.76, 5.4];
  partials.forEach((ratio, i) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq * ratio * (i === 0 ? 1 : 1 + rand(-0.002, 0.002));
    const g = ctx.createGain();
    const pGain = (i === 0 ? 1 : 0.34 / i) * rand(0.85, 1.1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(pGain, t + 0.01 + i * 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (1 - i * 0.12));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  });
  // лёгкое биение для «живого» хвоста
  if (opts.temple) {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq * 1.003;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

function glass(e: SoundEngine, opts: { midi: number; t?: number; dur?: number; gain?: number; wet?: number; pan?: number }) {
  const { ctx } = e;
  const t = ctx.currentTime + (opts.t ?? 0);
  const dur = opts.dur ?? 0.7;
  const freq = cents(Hz(opts.midi), rand(-6, 6));
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime((opts.gain ?? 0.04) * rand(0.9, 1.08), t + 0.006);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  route(e, out, opts.wet ?? 0.5, (opts.pan ?? 0) + rand(-0.18, 0.18));
  [1, 2.99, 4.95].forEach((r, i) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq * r;
    const g = ctx.createGain();
    g.gain.value = i === 0 ? 1 : 0.18 / i;
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.04);
  });
}

function taiko(e: SoundEngine, opts: { t?: number; gain?: number; f0?: number; dur?: number; wet?: number }) {
  const { ctx } = e;
  const t = ctx.currentTime + (opts.t ?? 0);
  const dur = opts.dur ?? 0.34;
  const f0 = (opts.f0 ?? 96) * rand(0.94, 1.06);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime((opts.gain ?? 0.14) * rand(0.9, 1.08), t + 0.006);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  route(e, out, opts.wet ?? 0.16, rand(-0.08, 0.08));

  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(f0 * 1.9, t);
  o.frequency.exponentialRampToValueAtTime(f0, t + 0.07);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.82, t + dur);
  o.connect(out);
  o.start(t); o.stop(t + dur + 0.04);

  const n = ctx.createBufferSource();
  n.buffer = e.pink;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(180, t + 0.16);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.6, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  n.connect(f).connect(ng).connect(out);
  n.start(t, rand(0, 0.7), 0.22);
}

function wood(e: SoundEngine, opts: { freq?: number; t?: number; dur?: number; gain?: number; wet?: number }) {
  const { ctx } = e;
  const t = ctx.currentTime + (opts.t ?? 0);
  const dur = opts.dur ?? 0.09;
  const freq = (opts.freq ?? 430) * rand(0.92, 1.1);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime((opts.gain ?? 0.05) * rand(0.9, 1.08), t + 0.003);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  route(e, out, opts.wet ?? 0.1, rand(-0.06, 0.06));
  const o = ctx.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(freq * 1.25, t);
  o.frequency.exponentialRampToValueAtTime(freq, t + dur * 0.7);
  const g = ctx.createGain();
  g.gain.value = 1;
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.03);

  const n = ctx.createBufferSource();
  n.buffer = e.noise;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq * 4.2;
  f.Q.value = 1.2;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.5, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
  n.connect(f).connect(ng).connect(out);
  n.start(t, rand(0, 0.9), 0.03);
}

// Бумага/кисть: шум through bandpass с плавным сдвигом частоты.
function paper(
  e: SoundEngine,
  opts: { t?: number; dur?: number; gain?: number; from?: number; to?: number; q?: number; wet?: number; pink?: boolean },
) {
  const { ctx } = e;
  const t = ctx.currentTime + (opts.t ?? 0);
  const dur = opts.dur ?? 0.35;
  const out = ctx.createGain();
  const g = (opts.gain ?? 0.05) * rand(0.88, 1.1);
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(g, t + dur * 0.22);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = opts.q ?? 1.1;
  f.frequency.setValueAtTime(opts.from ?? 500, t);
  f.frequency.exponentialRampToValueAtTime(opts.to ?? 2400, t + dur * 0.85);
  route(e, out, opts.wet ?? 0.18, rand(-0.2, 0.2));
  const n = ctx.createBufferSource();
  n.buffer = opts.pink ? e.pink : e.noise;
  n.connect(f).connect(out);
  n.start(t, rand(0, 0.4), dur + 0.05);
}

/* ── сами звуки ─────────────────────────────────────── */

function play(name: SfxName) {
  const e = getEngine();
  if (!e) return;
  const { ctx } = e;
  wake(e);
  switch (name) {
    case "tap": {
      // Деревянная палочка по лакированной крышке + шелест бумаги. Очень коротко.
      wood(e, { freq: rand(360, 470), dur: 0.06, gain: 0.035 });
      paper(e, { dur: 0.07, gain: 0.022, from: 1600, to: 900, q: 1.5, wet: 0.06 });
      break;
    }
    case "chest": {
      // Замок шкатулки: два стука, шорох открытия, восходящее кото, искры.
      wood(e, { freq: 240, t: 0.0, dur: 0.11, gain: 0.06 });
      wood(e, { freq: 310, t: 0.085, dur: 0.09, gain: 0.045 });
      paper(e, { t: 0.03, dur: 0.42, gain: 0.055, from: 420, to: 2600, q: 0.9 });
      taiko(e, { t: 0.04, gain: 0.06, f0: 82 });
      pluck(e, { midi: D4, t: 0.17, dur: 0.8, gain: 0.075 });
      pluck(e, { midi: A4, t: 0.25, dur: 0.8, gain: 0.07 });
      pluck(e, { midi: D5, t: 0.33, dur: 1.0, gain: 0.07 });
      glass(e, { midi: A5, t: 0.4, dur: 0.8, gain: 0.03 });
      glass(e, { midi: D6, t: 0.47, dur: 0.9, gain: 0.025 });
      break;
    }
    case "pick": {
      // Карта выбрана: один чистый щипок и стеклянный отклик.
      wood(e, { freq: 520, dur: 0.045, gain: 0.025 });
      pluck(e, { midi: D5, dur: 0.75, gain: 0.08, bright: 1.3 });
      glass(e, { midi: A5, t: 0.045, dur: 0.55, gain: 0.032 });
      break;
    }
    case "manifest": {
      // Туман сошёл: взмах кисти, восходящий перезвон кото и долгий колокольчик.
      paper(e, { t: 0, dur: 0.55, gain: 0.055, from: 300, to: 2200, q: 0.8 });
      paper(e, { t: 0.16, dur: 0.5, gain: 0.035, from: 900, to: 3600, q: 1.0 });
      const run = [D4, F4, G4, A4, C5, D6];
      run.forEach((m, i) => pluck(e, { midi: m, t: 0.12 + i * 0.065, dur: i === run.length - 1 ? 1.6 : 0.7, gain: 0.06 + i * 0.004, bright: 1.15 }));
      bell(e, { midi: D5, t: 0.56, dur: 1.9, gain: 0.045, wet: 0.55 });
      glass(e, { midi: A5, t: 0.6, dur: 1.1, gain: 0.024 });
      break;
    }
    case "win": {
      // Победа: мягкий тайко, восходящее кото, колокол и искры. Тепло, без фанфарного пафоса.
      taiko(e, { t: 0, gain: 0.13, f0: 86 });
      taiko(e, { t: 0.17, gain: 0.08, f0: 72 });
      bell(e, { midi: D5, t: 0.03, dur: 2.1, gain: 0.04, wet: 0.5 });
      const arp = [D4, A4, D5, F4 + 12, A5, D6];
      arp.forEach((m, i) => pluck(e, { midi: m, t: 0.05 + i * 0.1, dur: i === arp.length - 1 ? 1.8 : 0.85, gain: 0.075, bright: 1.2 }));
      glass(e, { midi: D6, t: 0.62, dur: 1.2, gain: 0.028 });
      glass(e, { midi: A6, t: 0.7, dur: 1.1, gain: 0.02 });
      paper(e, { t: 0.42, dur: 0.8, gain: 0.025, from: 1400, to: 3200, q: 1.1 });
      break;
    }
    case "lose": {
      // Поражение: тихий тайко и опадающая фраза кото с приглушёнными струнами.
      taiko(e, { t: 0, gain: 0.09, f0: 64 });
      const fall = [A4, G4, F4, D4];
      fall.forEach((m, i) =>
        pluck(e, { midi: m, t: 0.05 + i * 0.16, dur: 1.05, gain: 0.065, bright: 0.55, wet: 0.35 }),
      );
      paper(e, { t: 0.08, dur: 0.9, gain: 0.022, from: 600, to: 240, q: 0.7, wet: 0.3 });
      break;
    }
    case "seal": {
      // Дневная печать: штамп по бумаге и храмовый колокол.
      wood(e, { freq: 140, dur: 0.13, gain: 0.08, wet: 0.14 });
      paper(e, { dur: 0.18, gain: 0.03, from: 700, to: 500, q: 1.2 });
      bell(e, { midi: D4, t: 0.02, dur: 2.4, gain: 0.085, temple: true, wet: 0.55 });
      bell(e, { midi: A4, t: 0.06, dur: 1.7, gain: 0.03, wet: 0.55 });
      break;
    }
    case "buy": {
      // Покупка: деревянный щелчок, две стеклянные ноты, шелест монет.
      wood(e, { freq: 480, dur: 0.07, gain: 0.045 });
      glass(e, { midi: A5, t: 0.02, dur: 0.5, gain: 0.035 });
      glass(e, { midi: D6, t: 0.09, dur: 0.6, gain: 0.03 });
      pluck(e, { midi: D5, t: 0.02, dur: 0.6, gain: 0.055, bright: 1.2 });
      paper(e, { t: 0.08, dur: 0.25, gain: 0.022, from: 2200, to: 4200, q: 1.4 });
      break;
    }
    case "coin": {
      // Мелкая награда: две стеклянные ноты.
      glass(e, { midi: D6, dur: 0.5, gain: 0.03 });
      glass(e, { midi: A6, t: 0.075, dur: 0.55, gain: 0.022 });
      wood(e, { freq: 620, dur: 0.04, gain: 0.018 });
      break;
    }
    case "error": {
      // Мягкий отказ: приглушённый щипок с ми-бемолем (вне светлой пентатоники).
      pluck(e, { midi: D4 - 12, dur: 0.35, gain: 0.07, bright: 0.4, bend: 0.985 });
      pluck(e, { midi: Eb4 - 12, t: 0.09, dur: 0.42, gain: 0.065, bright: 0.4, bend: 0.985 });
      wood(e, { freq: 260, t: 0.01, dur: 0.1, gain: 0.04, wet: 0.06 });
      break;
    }
    case "hit": {
      // Удар: короткий тайко + шлепок воздуха. Каждый раз чуть разный.
      taiko(e, { gain: 0.11, f0: rand(92, 124), dur: 0.26 });
      paper(e, { dur: 0.11, gain: 0.05, from: rand(900, 1500), to: rand(300, 500), q: 1.2, wet: 0.1 });
      break;
    }
    case "crit": {
      // Крит: росчерк клинка, тяжёлый тайко и высокий звон.
      paper(e, { dur: 0.22, gain: 0.075, from: rand(2600, 3600), to: 700, q: 1.6, wet: 0.2 });
      taiko(e, { gain: 0.14, f0: rand(74, 92), dur: 0.34 });
      glass(e, { midi: A5, t: 0.02, dur: 0.5, gain: 0.035 });
      pluck(e, { midi: D5, t: 0.01, dur: 0.5, gain: 0.06, bright: 1.4 });
      break;
    }
    case "heal": {
      // Лечение: тёплый вдох воздуха и две стеклянные ноты вверх.
      paper(e, { dur: 0.5, gain: 0.028, from: 700, to: 2400, q: 0.9, wet: 0.3 });
      glass(e, { midi: A5, t: 0.02, dur: 0.8, gain: 0.034 });
      glass(e, { midi: D6, t: 0.12, dur: 0.9, gain: 0.03 });
      pluck(e, { midi: D5, t: 0.02, dur: 0.7, gain: 0.04, bright: 0.8 });
      break;
    }
    case "ability": {
      // Умение/бафф: взмах бумаги, квинта кото и искры.
      paper(e, { dur: 0.38, gain: 0.05, from: 380, to: 2600, q: 1.0 });
      pluck(e, { midi: D4, t: 0.04, dur: 0.8, gain: 0.06, bright: 1.1 });
      pluck(e, { midi: A4, t: 0.14, dur: 0.9, gain: 0.06, bright: 1.1 });
      glass(e, { midi: D6, t: 0.22, dur: 0.75, gain: 0.026 });
      break;
    }
    case "debuff": {
      // Оглушение/контроль: нисходящее стекло с ми-бемолем и мягкий низ.
      glass(e, { midi: Eb4 + 12, dur: 0.7, gain: 0.035, wet: 0.4 });
      glass(e, { midi: Eb4, t: 0.13, dur: 0.85, gain: 0.032, wet: 0.4 });
      taiko(e, { t: 0.03, gain: 0.06, f0: 60, dur: 0.32 });
      break;
    }
    case "slash": {
      // Замах/росчерк атаки: шумовой свист сверху вниз и короткий звонкий щипок.
      paper(e, { dur: 0.17, gain: 0.075, from: rand(2600, 3800), to: rand(450, 800), q: 1.9, wet: 0.12 });
      pluck(e, { midi: rand(0, 1) > 0.5 ? D5 : A5, dur: 0.2, gain: 0.035, bright: 1.7, wet: 0.15 });
      break;
    }
    case "cast": {
      // Приём/чары: восходящее стекло и шорох бумаги.
      paper(e, { dur: 0.34, gain: 0.04, from: 500, to: 2800, q: 1.0, wet: 0.25 });
      glass(e, { midi: D5, dur: 0.55, gain: 0.032 });
      glass(e, { midi: A5, t: 0.07, dur: 0.65, gain: 0.028 });
      pluck(e, { midi: A4, dur: 0.6, gain: 0.045, bright: 1.1 });
      break;
    }
    case "down": {
      // Юнит уходит в темноту: глухой низкий тайко и опадающая нота.
      taiko(e, { gain: 0.1, f0: 58, dur: 0.4 });
      pluck(e, { midi: F4, dur: 0.7, gain: 0.05, bright: 0.5, bend: 0.97, wet: 0.35 });
      pluck(e, { midi: D4, t: 0.12, dur: 0.8, gain: 0.045, bright: 0.4, bend: 0.97, wet: 0.35 });
      break;
    }
    case "birthday": {
      // День рождения: музыкальная шкатулка в соль мажорной пентатонике.
      const tune = [B4, E5, G5, E5, G5, B5, E6];
      tune.forEach((m, i) => {
        const t = 0.02 + i * 0.13;
        pluck(e, { midi: m, t, dur: i === tune.length - 1 ? 1.6 : 0.65, gain: 0.06, bright: 1.35 });
        glass(e, { midi: m + 12, t: t + 0.015, dur: 0.5, gain: 0.018 });
      });
      bell(e, { midi: E5, t: 0.82, dur: 1.8, gain: 0.04, wet: 0.5 });
      paper(e, { t: 0.05, dur: 0.5, gain: 0.022, from: 1500, to: 3400, q: 1.2 });
      break;
    }
  }
  void ctx;
}

// Не даём двум одинаковым звукам наложиться вплотную (дребезг при быстрых кликах).
const lastAt: Partial<Record<SfxName, number>> = {};
export function sfx(name: SfxName) {
  if (muted) return;
  const now = performance.now();
  const minGap: Partial<Record<SfxName, number>> = { hit: 45, tap: 28, coin: 40, crit: 60, error: 80, slash: 90, cast: 120, down: 120 };
  if (lastAt[name] && now - (lastAt[name] as number) < (minGap[name] ?? 20)) return;
  lastAt[name] = now;
  try {
    play(name);
  } catch {
    /* звук не критичен */
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? "1" : "0");
  } catch {
    /* ок */
  }
  if (bgm) {
    if (next) bgm.pause();
    else if (bgmKind !== "off") void bgm.play().catch(() => {});
  }
  window.dispatchEvent(new CustomEvent("noyume:mute", { detail: next }));
}

// Фоновая музыка: играет, только если файл существует. Нет файла — тишина, без ошибок.
export function music(kind: "theme" | "battle" | "off") {
  if (kind === "off") {
    bgmKind = "off";
    bgm?.pause();
    return;
  }
  if (bgmKind === kind && bgm) return;
  bgmKind = kind;
  try {
    bgm?.pause();
    const el = new Audio(`/audio/${kind}.mp3`);
    el.loop = true;
    el.volume = 0.26;
    el.preload = "auto";
    el.addEventListener("error", () => {
      if (bgm === el) bgm = null;
    });
    bgm = el;
    if (!muted) void el.play().catch(() => {});
  } catch {
    /* ок */
  }
}
