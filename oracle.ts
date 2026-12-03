import {
  buildDeal,
  colorInfo,
  feedbackDots,
  makeSecret,
  paletteOf,
  rngFromSeed,
  score,
  specFor,
  type Deal,
  type Feedback,
  type LevelSpec,
} from "./game.ts";

/** Classic is the daily board: 4 slots, 6 colors, repeats — 1,296 codes. */
export const DAILY_LEVEL = 4;
export const DAILY_SALT = "ciphermind-daily-v1";

/** Full minimax while remaining × candidates stays under this. */
export const EXACT_WORK_LIMIT = 1_800_000;
/** Candidate cap when the space is too large for a full pass (Storm, Tempest). */
export const MAX_CANDIDATES = 96;
/** Opponent sample cap for those large spaces. */
export const MAX_OPPONENTS = 480;

export type HistoryItem = { guess: string; exact: number; partial: number };

export const universeSize = (spec: LevelSpec): number => {
  const n = spec.colorCount;
  const k = spec.slots;
  if (spec.allowsDuplicates) return n ** k;
  let p = 1;
  for (let i = 0; i < k; i += 1) p *= n - i;
  return p;
};

const codeCache = new Map<number, string[]>();

/** Every legal code for a level. Cached. Tempest is 262,144 codes. */
export const allCodes = (spec: LevelSpec): string[] => {
  const hit = codeCache.get(spec.number);
  if (hit) return hit;
  const pal = paletteOf(spec).map((c) => c.letter);
  const out: string[] = [];
  const used = pal.map(() => false);
  const walk = (prefix: string) => {
    if (prefix.length === spec.slots) {
      out.push(prefix);
      return;
    }
    for (let i = 0; i < pal.length; i += 1) {
      if (!spec.allowsDuplicates && used[i]) continue;
      used[i] = true;
      walk(prefix + pal[i]);
      used[i] = false;
    }
  };
  walk("");
  codeCache.set(spec.number, out);
  return out;
};

export const sameFeedback = (a: Feedback, b: Feedback): boolean =>
  a.exact === b.exact && a.partial === b.partial;

export const consistentCodes = (
  spec: LevelSpec,
  history: HistoryItem[],
  from?: string[],
): string[] => {
  const pool = from ?? allCodes(spec);
  if (history.length === 0) return pool;
  return pool.filter((code) => {
    const secret = code.split("");
    return history.every((item) =>
      sameFeedback(score(item.guess.split(""), secret), { exact: item.exact, partial: item.partial }),
    );
  });
};

export const remainingCount = (spec: LevelSpec, history: HistoryItem[]): number =>
  consistentCodes(spec, history).length;

const mixSeed = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const sample = (items: string[], count: number, seed: number): string[] => {
  if (items.length <= count) return items.slice();
  const rand = rngFromSeed(seed);
  const pick = items.slice();
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(rand() * (pick.length - i));
    const tmp = pick[i]!;
    pick[i] = pick[j]!;
    pick[j] = tmp;
  }
  return pick.slice(0, count);
};

const fbKey = (fb: Feedback): number => fb.exact * 16 + fb.partial;

const worstAndExpected = (guess: string, opponents: string[]): { worst: number; expected: number; parts: number } => {
  const parts = new Map<number, number>();
  for (const code of opponents) {
    const key = fbKey(score(guess.split(""), code.split("")));
    parts.set(key, (parts.get(key) ?? 0) + 1);
  }
  let worst = 0;
  let sum = 0;
  for (const n of parts.values()) {
    if (n > worst) worst = n;
    sum += n * n;
  }
  return { worst, expected: sum / opponents.length, parts: parts.size };
};

const firstCache = new Map<number, string>();

/** A strong next guess. Uses full minimax on small levels; samples on Storm and Tempest. */
export const pickGuess = (
  spec: LevelSpec,
  remaining: string[],
  history: HistoryItem[] = [],
): { guess: string; sampled: boolean } => {
  if (remaining.length === 0) return { guess: "", sampled: false };
  if (remaining.length === 1) return { guess: remaining[0]!, sampled: false };
  if (remaining.length === 2) return { guess: remaining[0]!, sampled: false };

  const seed = mixSeed(`${spec.number}:${history.map((h) => h.guess + h.exact + h.partial).join(",")}`);
  const work = remaining.length * Math.min(remaining.length, remaining.length);
  let candidates: string[];
  let opponents: string[];
  let sampled = false;
  if (remaining.length * remaining.length <= EXACT_WORK_LIMIT) {
    candidates = remaining;
    opponents = remaining;
  } else {
    sampled = true;
    opponents = sample(remaining, MAX_OPPONENTS, seed);
    candidates = sample(remaining, MAX_CANDIDATES, seed ^ 0x9e3779b9);
    // Always consider a possible (consistent) guess first in the list.
    if (!candidates.includes(remaining[0]!)) candidates[0] = remaining[0]!;
  }
  // Opening book: cache the first move so Classic/Surge stay instant.
  if (history.length === 0 && firstCache.has(spec.number) && remaining.length === allCodes(spec).length) {
    return { guess: firstCache.get(spec.number)!, sampled };
  }

  let best = candidates[0]!;
  let bestWorst = Infinity;
  let bestExpected = Infinity;
  let bestParts = -1;
  let bestPossible = false;
  const remainingSet = sampled ? null : new Set(remaining);
  for (const guess of candidates) {
    const { worst, expected, parts } = worstAndExpected(guess, opponents);
    const possible = remainingSet ? remainingSet.has(guess) : remaining.includes(guess);
    const better =
      worst < bestWorst ||
      (worst === bestWorst && expected < bestExpected) ||
      (worst === bestWorst && expected === bestExpected && parts > bestParts) ||
      (worst === bestWorst && expected === bestExpected && parts === bestParts && possible && !bestPossible);
    if (better) {
      best = guess;
      bestWorst = worst;
      bestExpected = expected;
      bestParts = parts;
      bestPossible = possible;
    }
  }
  if (history.length === 0 && remaining.length === allCodes(spec).length) firstCache.set(spec.number, best);
  void work;
  return { guess: best, sampled };
};

export type OracleStep = {
  letters: string;
  exact: number;
  partial: number;
  remaining: number;
  pegs: { id: string; letter: string; hex: string }[];
  dots: { id: string; filled: boolean }[];
};

export type OracleSolve = {
  guesses: string[];
  remaining: number[];
  steps: OracleStep[];
  sampled: boolean;
};

/** Play the Oracle against a known secret. The secret is never used to pick a guess. */
export const solveSecret = (spec: LevelSpec, secret: string): OracleSolve => {
  let pool = allCodes(spec);
  const history: HistoryItem[] = [];
  const guesses: string[] = [];
  const remaining = [pool.length];
  const steps: OracleStep[] = [];
  let sampled = false;
  const target = secret.split("");
  const cap = Math.max(spec.maxGuesses * 2, 12);
  while (guesses.length < cap) {
    const pick = pickGuess(spec, pool, history);
    sampled = sampled || pick.sampled;
    const guess = pick.guess;
    if (!guess) break;
    const fb = score(guess.split(""), target);
    guesses.push(guess);
    history.push({ guess, exact: fb.exact, partial: fb.partial });
    pool = consistentCodes(spec, history, pool);
    remaining.push(pool.length);
    steps.push({
      letters: guess,
      exact: fb.exact,
      partial: fb.partial,
      remaining: pool.length,
      pegs: guess.split("").map((letter, i) => ({ id: String(i), letter, hex: colorInfo(letter).hex })),
      dots: feedbackDots(fb),
    });
    if (fb.exact === spec.slots) break;
  }
  return { guesses, remaining, steps, sampled };
};

export const efficiencyRating = (
  you: number,
  oracle: number,
  won: boolean,
): { percent: number; headline: string; detail: string } => {
  if (!won || you <= 0 || oracle <= 0) {
    return {
      percent: 0,
      headline: oracle > 0 ? `Oracle: ${oracle} ${oracle === 1 ? "guess" : "guesses"}` : "Oracle",
      detail: oracle > 0
        ? `The Oracle would have cracked this code in ${oracle} ${oracle === 1 ? "guess" : "guesses"}.`
        : "The Oracle could not finish this code.",
    };
  }
  const percent = Math.round((100 * oracle) / you);
  const vs = `Oracle: ${oracle} ${oracle === 1 ? "guess" : "guesses"}, you: ${you}`;
  if (you < oracle) {
    return { percent, headline: `${vs} — You beat the Oracle`, detail: `${vs} — You beat the Oracle.` };
  }
  if (you === oracle) {
    return { percent: 100, headline: `${vs} — You matched the Oracle`, detail: `${vs} — You matched the Oracle.` };
  }
  return { percent, headline: `${vs} — ${percent}%`, detail: `${vs} — ${percent}%.` };
};

export const utcDateKey = (utcMs: number): string => {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const utcDateLabel = (dateKey: string): string => {
  const [ys, ms, ds] = dateKey.split("-");
  const month = MONTHS[Number(ms) - 1] ?? ms;
  return `${Number(ds)} ${month} ${ys}`;
};

export const dailyHash = (dateKey: string): number => mixSeed(`${DAILY_SALT}:${dateKey}`);

export const dailySecret = (dateKey: string): string => {
  const spec = specFor(DAILY_LEVEL);
  return makeSecret(spec, rngFromSeed(dailyHash(dateKey))).join("");
};

export const yesterdayKey = (dateKey: string): string => {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = Date.UTC(y!, m! - 1, d! - 1);
  return utcDateKey(dt);
};

export const nextStreak = (dateKey: string, lastWon: string, streak: number, won: boolean): { streak: number; lastWon: string } => {
  if (!won) return { streak: 0, lastWon };
  if (lastWon === dateKey) return { streak: Math.max(streak, 1), lastWon };
  if (lastWon === yesterdayKey(dateKey)) return { streak: streak + 1, lastWon: dateKey };
  return { streak: 1, lastWon: dateKey };
};

export type DailyDeal = Deal & { dateKey: string; dateLabel: string; universe: number };

export const dailyStamp = (utcMs: number): { dateKey: string; dateLabel: string } => {
  const dateKey = utcDateKey(utcMs);
  return { dateKey, dateLabel: utcDateLabel(dateKey) };
};

export const dailyDeal = (utcMs: number): DailyDeal => {
  const dateKey = utcDateKey(utcMs);
  const spec = specFor(DAILY_LEVEL);
  const secret = dailySecret(dateKey).split("");
  return {
    ...buildDeal(spec, secret),
    dateKey,
    dateLabel: utcDateLabel(dateKey),
    universe: universeSize(spec),
  };
};

export const shareGrid = (opts: {
  dateKey: string;
  rows: { exact: number; partial: number; slots: number }[];
  maxGuesses: number;
  won: boolean;
  streak: number;
  usedOracle: boolean;
}): string => {
  const used = opts.rows.length;
  const scoreLine = opts.won ? `${used}/${opts.maxGuesses}` : `X/${opts.maxGuesses}`;
  const lines = [
    `CIPHERMIND Daily ${opts.dateKey}`,
    `Classic · ${scoreLine}`,
    ...opts.rows.map((row) => {
      const slots = row.slots;
      const exact = "🟪".repeat(row.exact);
      const partial = "⚪".repeat(row.partial);
      const miss = "⬛".repeat(Math.max(0, slots - row.exact - row.partial));
      return `${exact}${partial}${miss}`;
    }),
  ];
  if (opts.usedOracle) lines.push("🔮 Oracle assist");
  if (opts.won && opts.streak > 0) {
    lines.push(opts.streak === 1 ? "🔥 Streak 1" : `🔥 Streak ${opts.streak}`);
  }
  return lines.join("\n");
};

export const commas = (n: number): string => {
  const v = Math.max(0, Math.floor(n));
  return v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};

export const remainingLabel = (n: number): string =>
  n === 1 ? "1 code left" : `${commas(n)} codes left`;

export type PackedGame = {
  snap: string;
};

export const packGame = (fields: {
  secret: string;
  current: string;
  phase: string;
  playLevel: number;
  usedOracle: boolean;
  remaining: number;
  priorLetters: string;
}): string =>
  [
    "v1",
    fields.secret,
    fields.current,
    fields.phase,
    String(fields.playLevel),
    fields.usedOracle ? "1" : "0",
    String(fields.remaining),
    fields.priorLetters,
  ].join("|");

export const unpackGame = (snap: string): {
  secret: string;
  current: string;
  phase: string;
  playLevel: number;
  usedOracle: boolean;
  remaining: number;
  priorLetters: string;
} | null => {
  const parts = String(snap || "").split("|");
  if (parts[0] !== "v1" || parts.length < 8) return null;
  return {
    secret: parts[1] ?? "",
    current: parts[2] ?? "",
    phase: parts[3] ?? "playing",
    playLevel: Number(parts[4]) || 1,
    usedOracle: parts[5] === "1",
    remaining: Number(parts[6]) || 0,
    priorLetters: parts.slice(7).join("|"),
  };
};
