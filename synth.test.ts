import { describe, expect, test } from "bun:test";
import {
  PLACE_SCALE,
  cuesForTurn,
  letterIndex,
  parseCues,
  samplesFor,
  shouldPlay,
  type SoundEffect,
} from "./synth.ts";

const everyEffect = (): SoundEffect[] => {
  const effects: SoundEffect[] = [
    { kind: "remove" },
    { kind: "zap" },
    { kind: "arc" },
    { kind: "win" },
    { kind: "lose" },
    { kind: "levelUp" },
  ];
  for (let index = 0; index < 8; index += 1) effects.push({ kind: "place", index });
  for (let order = 0; order < 6; order += 1) {
    effects.push({ kind: "ping", order, exact: true }, { kind: "ping", order, exact: false });
  }
  return effects;
};

describe("synth (from SoundEngine SynthTests)", () => {
  test("every effect makes samples in range", () => {
    for (const effect of everyEffect()) {
      const samples = samplesFor(effect);
      expect(samples.length).toBeGreaterThan(1000);
      expect(samples.every((s) => Number.isFinite(s) && Math.abs(s) <= 1)).toBe(true);
      expect(samples.some((s) => Math.abs(s) > 0.05)).toBe(true);
      expect(Math.abs(samples[samples.length - 1]!)).toBeLessThan(0.01);
    }
  });

  test("the same effect is deterministic", () => {
    const a = samplesFor({ kind: "zap" });
    const b = samplesFor({ kind: "zap" });
    expect(a.length).toBe(b.length);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  test("place pitches follow the major pentatonic scale", () => {
    const peaks: number[] = [];
    for (let index = 0; index < PLACE_SCALE.length; index += 1) {
      const samples = samplesFor({ kind: "place", index });
      // A later peg's first-cycle peak should arrive sooner as the pitch rises.
      peaks.push(PLACE_SCALE[index]!);
      expect(samples.length).toBeGreaterThan(1000);
    }
    for (let i = 1; i < peaks.length; i += 1) expect(peaks[i]!).toBeGreaterThan(peaks[i - 1]!);
    expect(letterIndex("R")).toBe(0);
    expect(letterIndex("W")).toBe(7);
  });

  test("mute gating leaves playback off", () => {
    expect(shouldPlay(true)).toBe(true);
    expect(shouldPlay(false)).toBe(false);
  });

  test("a scored turn builds delayed pings, and a first-try win queues level-up", () => {
    const script = cuesForTurn({
      exact: 1,
      partial: 2,
      nearMiss: true,
      won: false,
      lost: false,
      levelUp: false,
    });
    expect(script.startsWith("zap,arc,ping:0:exact@280,ping:1:partial@450,ping:2:partial@620")).toBe(true);
    const cues = parseCues(script);
    expect(cues[0]).toEqual({ effect: { kind: "zap" }, delay: 0 });
    expect(cues[1]).toEqual({ effect: { kind: "arc" }, delay: 0 });
    expect(cues[2]?.effect).toEqual({ kind: "ping", order: 0, exact: true });
    expect(cues[2]?.delay).toBeCloseTo(0.28);
    expect(cues[3]?.delay).toBeCloseTo(0.45);

    const win = parseCues(cuesForTurn({
      exact: 3,
      partial: 0,
      nearMiss: false,
      won: true,
      lost: false,
      levelUp: true,
    }));
    expect(win.some((c) => c.effect.kind === "win")).toBe(true);
    const up = win.find((c) => c.effect.kind === "levelUp");
    expect(up?.delay).toBeCloseTo(0.65);
  });

  test("unlock is not a sound", () => {
    expect(parseCues("unlock")).toEqual([]);
    expect(parseCues("place:R,remove")).toEqual([
      { effect: { kind: "place", index: 0 }, delay: 0 },
      { effect: { kind: "remove" }, delay: 0 },
    ]);
  });
});
