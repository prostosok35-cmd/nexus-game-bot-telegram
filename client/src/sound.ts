// Звук без файлов (итерация 5): короткие эффекты синтезируются WebAudio прямо в браузере.
// Музыка — отдельные треки, которые кладёт автор в /audio/theme.mp3 (и /audio/battle.mp3).
const MUTE_KEY = "noyume:mute";

type SfxName =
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
  | "heal"
  | "birthday";

let ctx: AudioContext | null = null;
let muted = localStorage.getItem(MUTE_KEY) === "1";
let noiseBuf: AudioBuffer | null = null;
let bgm: HTMLAudioElement | null = null;
let bgmKind: "off" | "theme" | "battle" = "off";

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noise(c: AudioContext): AudioBuffer {
  if (noiseBuf) return noiseBuf;
  const len = Math.floor(c.sampleRate * 0.4);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

function tone(
  c: AudioContext,
  at: number,
  freq: number,
  dur: number,
  type: OscillatorType = "sine",
  vol = 0.12,
  slideTo?: number,
) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), c.currentTime + at + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + at);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + at);
  o.stop(c.currentTime + at + dur + 0.03);
}

function hiss(c: AudioContext, at: number, dur: number, vol = 0.07, freq = 1800) {
  const src = c.createBufferSource();
  src.buffer = noise(c);
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(freq, c.currentTime + at);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, c.currentTime + at);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(c.currentTime + at);
  src.stop(c.currentTime + at + dur + 0.02);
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

export function sfx(name: SfxName) {
  if (muted) return;
  const c = audio();
  if (!c) return;
  const t = 0;
  try {
    switch (name) {
      case "tap":
        tone(c, t, 620, 0.06, "triangle", 0.06, 480);
        break;
      case "hit":
        hiss(c, t, 0.08, 0.09, 900);
        tone(c, t, 150, 0.09, "square", 0.06, 70);
        break;
      case "chest":
        hiss(c, t, 0.25, 0.05, 2400);
        tone(c, t, 330, 0.12, "triangle", 0.09);
        tone(c, t + 0.1, 440, 0.12, "triangle", 0.09);
        tone(c, t + 0.2, 660, 0.22, "triangle", 0.1);
        break;
      case "pick":
        tone(c, t, 880, 0.09, "triangle", 0.08);
        tone(c, t + 0.07, 1320, 0.14, "triangle", 0.07);
        break;
      case "manifest":
        [660, 880, 1100, 1320].forEach((f, i) => tone(c, t + i * 0.07, f, 0.18, "sine", 0.07));
        hiss(c, t + 0.1, 0.3, 0.03, 3200);
        break;
      case "win":
        [523, 659, 784, 1047].forEach((f, i) => tone(c, t + i * 0.13, f, 0.34, "triangle", 0.11));
        tone(c, t + 0.52, 1319, 0.5, "sine", 0.08);
        break;
      case "lose":
        [392, 330, 262, 196].forEach((f, i) => tone(c, t + i * 0.14, f, 0.3, "sine", 0.09));
        break;
      case "seal":
        tone(c, t, 740, 0.5, "sine", 0.1);
        tone(c, t + 0.02, 1110, 0.42, "sine", 0.05);
        break;
      case "buy":
        tone(c, t, 988, 0.08, "square", 0.05);
        tone(c, t + 0.08, 1319, 0.22, "triangle", 0.09);
        break;
      case "coin":
        tone(c, t, 1200, 0.07, "triangle", 0.07);
        tone(c, t + 0.06, 1600, 0.16, "triangle", 0.06);
        break;
      case "error":
        tone(c, t, 180, 0.16, "sawtooth", 0.06, 120);
        tone(c, t + 0.12, 150, 0.18, "sawtooth", 0.05, 100);
        break;
      case "heal":
        tone(c, t, 520, 0.2, "sine", 0.07, 780);
        tone(c, t + 0.12, 780, 0.25, "sine", 0.05, 1040);
        break;
      case "birthday":
        [659, 659, 784, 659, 1047].forEach((f, i) => tone(c, t + i * 0.12, f, 0.22, "triangle", 0.09));
        break;
    }
  } catch {
    /* звук не критичен */
  }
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
    el.volume = 0.28;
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
