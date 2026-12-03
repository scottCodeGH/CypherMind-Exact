import { describe, expect, test } from "bun:test";
import {
  PARTICLE_COUNT,
  WIN_DURATION,
  boltFrameSeed,
  boltOpacity,
  boltPaths,
  burstParticles,
  drawFx,
  fxDuration,
  parseColors,
  particlePose,
} from "./effects.ts";
import { vibratePattern } from "./sound.ts";

describe("effects (from Effects.swift)", () => {
  test("a bolt with the same seed is the same path", () => {
    const a = boltPaths(42, 200, 400, true);
    const b = boltPaths(42, 200, 400, true);
    expect(a.main.length).toBeGreaterThan(16);
    expect(a.branch.length).toBeGreaterThan(4);
    expect(a).toEqual(b);
    expect(boltPaths(43, 200, 400, true).main).not.toEqual(a.main);
  });

  test("bolts fade and flicker on the iOS schedule", () => {
    expect(boltOpacity(0, 0.7)).toBe(1);
    expect(boltOpacity(0.7, 0.7)).toBe(0);
    expect(boltOpacity(0.035, 0.7)).toBeCloseTo(1 - 0.035 / 0.7);
    expect(boltOpacity(0.07, 0.7)).toBeCloseTo(0.55 * (1 - 0.07 / 0.7));
    expect(boltFrameSeed(10, 0)).toBe(10n);
    expect(boltFrameSeed(10, 0.14)).toBe(12n);
  });

  test("a burst has 110 sparks that die with their life", () => {
    const colors = parseColors("#FF4560,#38F273,#FFFFFF,#33F2FF");
    expect(colors).toEqual(["#FF4560", "#38F273", "#FFFFFF", "#33F2FF"]);
    const particles = burstParticles(7, colors);
    expect(particles.length).toBe(PARTICLE_COUNT);
    expect(burstParticles(7, colors)).toEqual(particles);
    const first = particles[0]!;
    expect(particlePose(first, 0, 100, 40)?.alpha).toBe(1);
    expect(particlePose(first, first.life, 100, 40)).toBeNull();
    const mid = particlePose(first, first.life * 0.5, 100, 40);
    expect(mid?.alpha).toBeCloseTo(0.5);
    expect(mid!.y).toBeGreaterThan(40);
  });

  test("drawFx paints a win frame and stops after 2.4s", () => {
    const ops: string[] = [];
    const ctx = mockCtx(ops);
    expect(fxDuration("win")).toBe(WIN_DURATION);
    expect(drawFx(ctx, 200, 400, 0, "win", 9, "#33F2FF", "#40FF80", ["#FF4560", "#FFFFFF"])).toBe(true);
    expect(ops.some((o) => o === "arc" || o === "stroke")).toBe(true);
    expect(drawFx(ctx, 200, 400, 2.4, "win", 9, "#33F2FF", "#40FF80", ["#FF4560"])).toBe(false);
    expect(fxDuration("lose")).toBe(0);
  });
});

describe("web haptics", () => {
  test("each cue kind has a vibrate pattern", () => {
    expect(vibratePattern("place")).toBe(8);
    expect(vibratePattern("remove")).toBe(6);
    expect(vibratePattern("zap")).toBe(18);
    expect(vibratePattern("win")).toEqual([20, 40, 30]);
    expect(vibratePattern("levelUp")).toEqual([12, 30, 20, 30, 40]);
    expect(vibratePattern("lose")).toEqual([30, 40, 60]);
    expect(vibratePattern("ping")).toBeNull();
  });
});

const mockCtx = (ops: string[]) => {
  const ctx = {
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    strokeStyle: "#000",
    shadowColor: "",
    shadowBlur: 0,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    fillStyle: "#000",
    save() { ops.push("save"); },
    restore() { ops.push("restore"); },
    clearRect() { ops.push("clear"); },
    beginPath() { ops.push("begin"); },
    moveTo() { ops.push("move"); },
    lineTo() { ops.push("line"); },
    stroke() { ops.push("stroke"); },
    fill() { ops.push("fill"); },
    arc() { ops.push("arc"); },
  };
  return ctx;
};
