import { SeededRNG } from "./rng.ts";

export type Point = { x: number; y: number };
export type Particle = {
  angle: number;
  speed: number;
  life: number;
  radius: number;
  color: string;
};

export const PARTICLE_COUNT = 110;
export const WIN_DURATION = 2.4;
export const WIN_BOLT_DURATION = 0.7;
export const LEVEL_BOLT_DURATION = 1.0;

const jagged = (
  rng: SeededRNG,
  vertical: boolean,
  a: Point,
  b: Point,
  spread: number,
  passes: number,
): Point[] => {
  let points = [a, b];
  let amount = spread;
  for (let p = 0; p < passes; p += 1) {
    const next: Point[] = [points[0]];
    for (let i = 1; i < points.length; i += 1) {
      const q = points[i - 1];
      const r = points[i];
      const offset = rng.float(-amount, amount);
      const mid = vertical
        ? { x: (q.x + r.x) / 2 + offset, y: (q.y + r.y) / 2 }
        : { x: (q.x + r.x) / 2, y: (q.y + r.y) / 2 + offset };
      next.push(mid, r);
    }
    points = next;
    amount *= 0.55;
  }
  return points;
};

/** Midpoint-displacement bolt plus one branch, matching BoltShape. */
export const boltPaths = (
  seed: bigint | number,
  width: number,
  height: number,
  vertical: boolean,
): { main: Point[]; branch: Point[] } => {
  const rng = new SeededRNG(seed);
  const start = vertical ? { x: width / 2, y: 0 } : { x: 0, y: height / 2 };
  const end = vertical
    ? { x: width / 2 + rng.float(-0.25, 0.25) * width, y: height }
    : { x: width, y: height / 2 };
  const spread = vertical ? width * 0.22 : height * 0.55;
  const main = jagged(rng, vertical, start, end, spread, 5);
  const lo = Math.floor(main.length / 4);
  const hi = Math.max(lo + 1, Math.floor(main.length / 2));
  const origin = main[rng.int(lo, hi)];
  const reach = (vertical ? height : width) * 0.28;
  const side = spread * rng.float(-1.6, 1.6);
  const tip = vertical
    ? { x: origin.x + side, y: origin.y + reach }
    : { x: origin.x + reach, y: origin.y + side };
  const branch = jagged(rng, vertical, origin, tip, spread * 0.4, 3);
  return { main, branch };
};

export const boltOpacity = (t: number, duration: number): number => {
  const fade = Math.max(0, 1 - t / duration);
  const frame = Math.floor(Math.max(t, 0) / 0.07);
  const flicker = frame % 2 === 0 ? 1 : 0.55;
  return fade * flicker;
};

export const boltFrameSeed = (seed: bigint | number, t: number): bigint => {
  const frame = BigInt(Math.floor(Math.max(t, 0) / 0.07));
  return (BigInt(seed) + frame) & 0xffff_ffff_ffff_ffffn;
};

export const burstParticles = (seed: bigint | number, colors: string[]): Particle[] => {
  const rng = new SeededRNG(seed);
  const palette = colors.length > 0 ? colors : ["#FFFFFF"];
  return Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
    angle: rng.float(0, 2 * Math.PI),
    speed: rng.float(90, 520),
    life: rng.float(0.9, 2.0),
    radius: rng.float(1.5, 4.5),
    color: palette[i % palette.length],
  }));
};

export const particlePose = (
  particle: Particle,
  t: number,
  cx: number,
  cy: number,
): { x: number; y: number; radius: number; alpha: number; color: string } | null => {
  const p = t / particle.life;
  if (p >= 1) return null;
  const travel = particle.speed * t * (1 - 0.4 * p);
  return {
    x: cx + Math.cos(particle.angle) * travel,
    y: cy + Math.sin(particle.angle) * travel + 260 * t * t,
    radius: particle.radius,
    alpha: 1 - p,
    color: particle.color,
  };
};

export const parseColors = (list: string): string[] =>
  list.split(",").map((c) => c.trim()).filter((c) => c.length > 0);

export type FxMode = "win" | "levelup" | "lose" | "";

export const fxDuration = (mode: string): number => {
  if (mode === "win" || mode === "levelup") return WIN_DURATION;
  return 0;
};

type StrokeCtx = any;

const strokeBolt = (ctx: StrokeCtx, paths: { main: Point[]; branch: Point[] }) => {
  const draw = (points: Point[]) => {
    if (points.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = String(ctx.strokeStyle);
  ctx.shadowBlur = 7;
  ctx.lineWidth = 7;
  draw(paths.main);
  draw(paths.branch);
  ctx.shadowBlur = 2;
  ctx.lineWidth = 3;
  draw(paths.main);
  draw(paths.branch);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 1.4;
  draw(paths.main);
  draw(paths.branch);
};

/** Draw one animation frame of the win / level-up overlay. Returns true if more frames are needed. */
export const drawFx = (
  ctx: StrokeCtx,
  width: number,
  height: number,
  t: number,
  mode: string,
  seed: bigint | number,
  accent: string,
  nextAccent: string,
  colors: string[],
): boolean => {
  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0) return false;
  const duration = fxDuration(mode);
  if (duration <= 0 || t < 0) return false;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  if (t < WIN_DURATION) {
    const particles = burstParticles(seed, colors);
    const cx = width * 0.5;
    const cy = height * 0.22;
    for (const particle of particles) {
      const pose = particlePose(particle, t, cx, cy);
      if (!pose) continue;
      ctx.globalAlpha = pose.alpha * 0.25;
      ctx.fillStyle = pose.color;
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, pose.radius * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = pose.alpha;
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, pose.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (t < WIN_BOLT_DURATION) {
    ctx.globalAlpha = boltOpacity(t, WIN_BOLT_DURATION);
    ctx.strokeStyle = accent;
    strokeBolt(ctx, boltPaths(boltFrameSeed(seed, t), width, height, true));
  }

  if (mode === "levelup" && t < LEVEL_BOLT_DURATION) {
    const opacity = boltOpacity(t, LEVEL_BOLT_DURATION);
    const left = boltPaths(boltFrameSeed(BigInt(seed) + 17n, t), width * 0.45, height, true);
    const right = boltPaths(boltFrameSeed(BigInt(seed) + 41n, t), width * 0.45, height, true);
    ctx.strokeStyle = nextAccent || accent;
    ctx.save();
    ctx.globalAlpha = opacity;
    strokeBolt(ctx, left);
    ctx.restore();
    ctx.save();
    // shift the second bolt to the right half
    ctx.globalAlpha = opacity;
    const shifted = {
      main: right.main.map((p) => ({ x: p.x + width * 0.55, y: p.y })),
      branch: right.branch.map((p) => ({ x: p.x + width * 0.55, y: p.y })),
    };
    strokeBolt(ctx, shifted);
    ctx.restore();
  }

  ctx.restore();
  return t < duration;
};
