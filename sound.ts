import { parseCues, samplesFor, shouldPlay, type SoundEffect, RATE } from "./synth.ts";

type AudioCtx = {
  state: string;
  sampleRate: number;
  currentTime: number;
  resume(): Promise<void>;
  createBuffer(channels: number, length: number, rate: number): {
    getChannelData(channel: number): Float32Array;
  };
  createBufferSource(): {
    buffer: unknown;
    connect(dest: unknown): void;
    start(when?: number): void;
  };
  destination: unknown;
};

let context: AudioCtx | null = null;
const cache = new Map<string, { getChannelData(channel: number): Float32Array }>();

const effectKey = (effect: SoundEffect): string => {
  switch (effect.kind) {
    case "place":
      return `place:${effect.index}`;
    case "ping":
      return `ping:${effect.order}:${effect.exact ? "e" : "p"}`;
    default:
      return effect.kind;
  }
};

const audioCtor = (): (new (opts?: { sampleRate?: number }) => AudioCtx) | null => {
  const g = globalThis as {
    AudioContext?: new (opts?: { sampleRate?: number }) => AudioCtx;
    webkitAudioContext?: new (opts?: { sampleRate?: number }) => AudioCtx;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
};

/** Create or resume the AudioContext. Call this from a user gesture. */
export const unlockAudio = async (): Promise<boolean> => {
  const Ctor = audioCtor();
  if (!Ctor) return false;
  try {
    if (!context) context = new Ctor({ sampleRate: RATE });
    if (context.state === "suspended") await context.resume();
    return true;
  } catch {
    return false;
  }
};

const bufferFor = (ctx: AudioCtx, effect: SoundEffect) => {
  const key = effectKey(effect);
  const cached = cache.get(key);
  if (cached) return cached;
  const samples = samplesFor(effect);
  const buffer = ctx.createBuffer(1, samples.length, RATE);
  buffer.getChannelData(0).set(samples);
  cache.set(key, buffer);
  return buffer;
};

const playEffect = (effect: SoundEffect, delay: number) => {
  if (!context) return;
  try {
    const src = context.createBufferSource();
    src.buffer = bufferFor(context, effect);
    src.connect(context.destination);
    const when = context.currentTime + Math.max(0, delay);
    src.start(when);
  } catch {
    // Hosts without a complete Web Audio graph just stay silent.
  }
};

/** Vibration patterns for the web path, in milliseconds. */
export const vibratePattern = (kind: string): number | number[] | null => {
  switch (kind) {
    case "place":
      return 8;
    case "remove":
      return 6;
    case "zap":
    case "submit":
      return 18;
    case "win":
      return [20, 40, 30];
    case "levelUp":
      return [12, 30, 20, 30, 40];
    case "lose":
      return [30, 40, 60];
    default:
      return null;
  }
};

export const buzz = (kind: string): boolean => {
  const pattern = vibratePattern(kind);
  const vibrate = (globalThis as { navigator?: { vibrate?: (p: number | number[]) => boolean } }).navigator?.vibrate;
  if (!pattern || typeof vibrate !== "function") return false;
  try {
    vibrate(pattern);
    return true;
  } catch {
    return false;
  }
};

const hapticKinds = new Set(["place", "remove", "zap", "win", "levelUp", "lose"]);

/**
 * Play a cue script (and matching web haptics). No-ops when muted, or when
 * the page has no AudioContext. Always tries to resume the context first
 * so the first gesture can satisfy autoplay rules.
 */
export const cue = (soundOn: boolean, script: string): boolean => {
  const cues = parseCues(script);
  for (const item of cues) {
    if (hapticKinds.has(item.effect.kind) && item.delay === 0) buzz(item.effect.kind);
  }
  if (!shouldPlay(soundOn)) return false;
  const playAll = () => {
    for (const item of cues) playEffect(item.effect, item.delay);
  };
  const Ctor = audioCtor();
  if (!context && Ctor) {
    try {
      context = new Ctor({ sampleRate: RATE });
    } catch {
      return false;
    }
  }
  if (!context) return false;
  if (context.state === "suspended") void context.resume();
  playAll();
  return cues.length > 0;
};
