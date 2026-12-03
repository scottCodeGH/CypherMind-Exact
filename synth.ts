import { SeededRNG } from "./rng.ts";

/** Sample rate, matching ciphermind-ios Synth.rate. */
export const RATE = 44_100;

export type SoundEffect =
  | { kind: "place"; index: number }
  | { kind: "remove" }
  | { kind: "zap" }
  | { kind: "ping"; order: number; exact: boolean }
  | { kind: "arc" }
  | { kind: "win" }
  | { kind: "lose" }
  | { kind: "levelUp" };

export const PLACE_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

const LETTER_INDEX: Record<string, number> = {
  R: 0, G: 1, B: 2, Y: 3, M: 4, C: 5, O: 6, W: 7,
};

export const letterIndex = (letter: string): number => LETTER_INDEX[letter] ?? 0;

/** PCM for one effect, matching SoundEngine.swift Synth.samples. */
export const samplesFor = (effect: SoundEffect): Float32Array => {
  let out: number[] = [];
  switch (effect.kind) {
    case "place":
      mix(out, tone(PLACE_SCALE[effect.index % PLACE_SCALE.length], 0.16, 26, [[1, 1], [2, 0.3], [3, 0.1]]), 0, 0.34);
      break;
    case "remove":
      mix(out, sweep(420, 190, 0.1, 22, false), 0, 0.3);
      break;
    case "zap":
      mix(out, noise(0.3, 14, 1, 11n), 0, 0.3);
      mix(out, sweep(2400, 140, 0.28, 9, true), 0, 0.2);
      mix(out, noise(0.45, 8, 0.05, 12n), 0, 0.55);
      break;
    case "ping": {
      const base = effect.exact ? 1318.51 : 880.0;
      const frequency = base * 2 ** ((effect.order * 2) / 12);
      mix(out, tone(frequency, 0.5, 9, [[1, 1], [2.76, 0.25], [5.4, 0.1]]), 0, effect.exact ? 0.28 : 0.2);
      break;
    }
    case "arc":
      out = arc(0.9);
      break;
    case "win":
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((note, i) => {
        mix(out, tone(note, 0.9, 5, [[1, 1], [2, 0.4], [4, 0.15]]), i * 0.085, 0.2);
      });
      break;
    case "lose":
      [392.0, 311.13, 233.08].forEach((note, i) => {
        mix(out, tone(note, 0.55, 6, [[1, 1], [3, 0.3], [5, 0.12]]), i * 0.16, 0.24);
      });
      mix(out, sweep(120, 50, 0.7, 4, false), 0.3, 0.3);
      break;
    case "levelUp":
      mix(out, noise(0.15, 30, 1, 21n), 0, 0.35);
      mix(out, noise(1.6, 2.6, 0.04, 22n), 0, 0.6);
      mix(out, sweep(300, 1800, 0.45, 2, false), 0, 0.16);
      [783.99, 987.77, 1174.66, 1567.98].forEach((note, i) => {
        mix(out, tone(note, 1.0, 4.5, [[1, 1], [2, 0.4], [3, 0.15]]), 0.4 + i * 0.075, 0.18);
      });
      break;
  }
  return finish(out);
};

export type Cue = { effect: SoundEffect; delay: number };

/** Parse a comma-separated cue script from the game actions. */
export const parseCues = (script: string): Cue[] => {
  const cues: Cue[] = [];
  for (const raw of script.split(",")) {
    const part = raw.trim();
    if (!part || part === "unlock") continue;
    const delayed = part.split("@");
    const token = delayed[0];
    const delay = delayed.length > 1 ? Number(delayed[1]) / 1000 : 0;
    const effect = parseEffect(token);
    if (effect) cues.push({ effect, delay: Number.isFinite(delay) ? delay : 0 });
  }
  return cues;
};

const parseEffect = (token: string): SoundEffect | null => {
  if (token === "remove" || token === "zap" || token === "arc" || token === "win" || token === "lose" || token === "levelUp") {
    return { kind: token };
  }
  if (token.startsWith("place:")) {
    const key = token.slice(6);
    const index = /^\d+$/.test(key) ? Number(key) : letterIndex(key);
    return { kind: "place", index };
  }
  if (token.startsWith("ping:")) {
    const bits = token.split(":");
    const order = Number(bits[1]) || 0;
    const exact = bits[2] === "exact" || bits[2] === "1" || bits[2] === "e";
    return { kind: "ping", order, exact };
  }
  return null;
};

/** Cue list for a scored turn, including delayed feedback pings and a late level-up. */
export const cuesForTurn = (opts: {
  exact: number;
  partial: number;
  nearMiss: boolean;
  won: boolean;
  lost: boolean;
  levelUp: boolean;
}): string => {
  const parts = ["zap"];
  if (opts.nearMiss) parts.push("arc");
  let order = 0;
  for (let i = 0; i < opts.exact; i += 1) {
    parts.push(`ping:${order}:exact@${280 + order * 170}`);
    order += 1;
  }
  for (let i = 0; i < opts.partial; i += 1) {
    parts.push(`ping:${order}:partial@${280 + order * 170}`);
    order += 1;
  }
  if (opts.won) parts.push("win");
  if (opts.levelUp) parts.push("levelUp@650");
  if (opts.lost) parts.push("lose");
  return parts.join(",");
};

export const shouldPlay = (soundOn: boolean): boolean => soundOn === true;

const tone = (frequency: number, duration: number, decay: number, partials: [number, number][]): number[] =>
  Array.from({ length: Math.floor(duration * RATE) }, (_, i) => {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.004);
    let value = 0;
    for (const [multiple, amplitude] of partials) {
      value += amplitude * Math.sin(2 * Math.PI * frequency * multiple * t);
    }
    return value * attack * Math.exp(-decay * t);
  });

const sweep = (from: number, to: number, duration: number, decay: number, saw: boolean): number[] => {
  const count = Math.floor(duration * RATE);
  let phase = 0;
  return Array.from({ length: count }, (_, i) => {
    const progress = i / count;
    const frequency = from * (to / from) ** progress;
    phase += frequency / RATE;
    const cycle = phase - Math.floor(phase);
    const value = saw ? 2 * cycle - 1 : Math.sin(2 * Math.PI * cycle);
    const t = i / RATE;
    return value * Math.min(1, t / 0.004) * Math.exp(-decay * t);
  });
};

const noise = (duration: number, decay: number, smoothing: number, seed: bigint): number[] => {
  const rng = new SeededRNG(seed);
  let last = 0;
  const raw = Array.from({ length: Math.floor(duration * RATE) }, () => {
    last += smoothing * (rng.float(-1, 1) - last);
    return last;
  });
  const peak = raw.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  return raw.map((value, i) => (value / peak) * Math.exp(-decay * i / RATE));
};

const arc = (duration: number): number[] => {
  const rng = new SeededRNG(31n);
  const count = Math.floor(duration * RATE);
  const step = Math.floor(0.014 * RATE);
  let gate = 1;
  return Array.from({ length: count }, (_, i) => {
    if (i % step === 0) gate = rng.float(0.15, 1);
    const t = i / RATE;
    const cycle = (98 * t) % 1;
    const buzz = (2 * cycle - 1) * 0.6 + Math.sin(2 * Math.PI * 196 * t) * 0.3;
    const hiss = rng.float(-1, 1) * 0.25;
    const envelope = Math.min(1, t / 0.01) * (1 - t / duration);
    return (buzz + hiss) * gate * envelope * 0.28;
  });
};

const mix = (out: number[], source: number[], offset: number, gain: number) => {
  const start = Math.floor(offset * RATE);
  const need = start + source.length;
  while (out.length < need) out.push(0);
  for (let i = 0; i < source.length; i += 1) out[start + i] += source[i] * gain;
};

const finish = (samples: number[]): Float32Array => {
  const fade = Math.min(samples.length, Math.floor(0.006 * RATE));
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const remaining = samples.length - i;
    const gain = remaining < fade ? remaining / fade : 1;
    out[i] = Math.tanh(samples[i]) * gain;
  }
  return out;
};
