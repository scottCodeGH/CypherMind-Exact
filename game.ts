// CipherMind engine, ported from scottCodeGH/ciphermind-ios
// (Ciphermind/Engine/{Engine,Skill,GameModel}.swift). The scoring algorithm,
// 7-level ladder, secret generation, consistency check, and adaptive skill
// tracking follow that source.

export type Letter = "R" | "G" | "B" | "Y" | "M" | "C" | "O" | "W";

export type ColorInfo = {
  id: string;
  letter: Letter;
  name: string;
  hex: string;
};

export const PEGS: ColorInfo[] = [
  { id: "R", letter: "R", name: "Red", hex: "#FF4560" },
  { id: "G", letter: "G", name: "Green", hex: "#38F273" },
  { id: "B", letter: "B", name: "Blue", hex: "#4D85FF" },
  { id: "Y", letter: "Y", name: "Yellow", hex: "#FFE038" },
  { id: "M", letter: "M", name: "Magenta", hex: "#ED54FF" },
  { id: "C", letter: "C", name: "Cyan", hex: "#40EBFF" },
  { id: "O", letter: "O", name: "Orange", hex: "#FF8F29" },
  { id: "W", letter: "W", name: "White", hex: "#EBF0FF" },
];

export const LETTERS: Letter[] = PEGS.map((p) => p.letter);
export const colorInfo = (letter: string): ColorInfo =>
  PEGS.find((p) => p.letter === letter) ?? PEGS[0];

export type LevelSpec = {
  number: number;
  name: string;
  slots: number;
  colorCount: number;
  allowsDuplicates: boolean;
  maxGuesses: number;
};

export const LADDER: LevelSpec[] = [
  { number: 1, name: "Spark", slots: 3, colorCount: 4, allowsDuplicates: false, maxGuesses: 8 },
  { number: 2, name: "Flicker", slots: 4, colorCount: 4, allowsDuplicates: false, maxGuesses: 8 },
  { number: 3, name: "Current", slots: 4, colorCount: 5, allowsDuplicates: false, maxGuesses: 10 },
  { number: 4, name: "Classic", slots: 4, colorCount: 6, allowsDuplicates: true, maxGuesses: 10 },
  { number: 5, name: "Surge", slots: 5, colorCount: 6, allowsDuplicates: true, maxGuesses: 10 },
  { number: 6, name: "Storm", slots: 5, colorCount: 8, allowsDuplicates: true, maxGuesses: 10 },
  { number: 7, name: "Tempest", slots: 6, colorCount: 8, allowsDuplicates: true, maxGuesses: 9 },
];

export const maxLevel = LADDER.length;

export const accentFor = (level: number): string =>
  ["#33F2FF", "#40FF80", "#FFE033", "#947AFF", "#FA52FF", "#FF8C26", "#FF4061"][
    (Math.max(level, 1) - 1) % 7
  ];

export const paletteOf = (spec: LevelSpec): ColorInfo[] => PEGS.slice(0, spec.colorCount);

export const summaryOf = (spec: LevelSpec): string =>
  `${spec.slots} slots · ${spec.colorCount} colors · ${spec.maxGuesses} guesses` +
  (spec.allowsDuplicates ? "" : " · no repeats");

export const specFor = (level: number): LevelSpec =>
  LADDER[Math.min(Math.max(level, 1), LADDER.length) - 1];

export type Feedback = { exact: number; partial: number };

export const score = (guess: string[], secret: string[]): Feedback => {
  let exact = 0;
  const guessLeft = Array(PEGS.length).fill(0);
  const secretLeft = Array(PEGS.length).fill(0);
  const n = Math.min(guess.length, secret.length);
  for (let i = 0; i < n; i++) {
    if (guess[i] === secret[i]) exact += 1;
    else {
      const g = LETTERS.indexOf(guess[i] as Letter);
      const s = LETTERS.indexOf(secret[i] as Letter);
      if (g >= 0) guessLeft[g] += 1;
      if (s >= 0) secretLeft[s] += 1;
    }
  }
  let partial = 0;
  for (let i = 0; i < PEGS.length; i++) partial += Math.min(guessLeft[i], secretLeft[i]);
  return { exact, partial };
};

export type GuessRecord = {
  id: number;
  guess: string[];
  feedback: Feedback;
};

/** Guesses after the first that agree with all earlier feedback. */
export const consistentGuessCount = (records: GuessRecord[]): number => {
  let count = 0;
  for (let i = 1; i < records.length; i++) {
    const candidate = records[i].guess;
    const agrees = records.slice(0, i).every(
      (r) => {
        const fb = score(r.guess, candidate);
        return fb.exact === r.feedback.exact && fb.partial === r.feedback.partial;
      },
    );
    if (agrees) count += 1;
  }
  return count;
};

export type Rng = () => number;

/** Mulberry32. Same seed and call count produce the same draws. */
export const rngFromSeed = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const stream = (seed: number, ...keys: number[]): Rng =>
  rngFromSeed(keys.reduce((a, k) => Math.imul(a ^ (k + 1), 0x9e3779b1) >>> 0, seed >>> 0));

const pick = <T,>(items: T[], rand: Rng): T => items[Math.floor(rand() * items.length)];

const shuffled = <T,>(items: T[], rand: Rng): T[] => {
  const xs = items.slice();
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = xs[i];
    xs[i] = xs[j];
    xs[j] = tmp;
  }
  return xs;
};

export const makeSecret = (spec: LevelSpec, rand: Rng): string[] => {
  const pal = paletteOf(spec).map((c) => c.letter);
  if (spec.allowsDuplicates) {
    return Array.from({ length: spec.slots }, () => pick(pal, rand));
  }
  return shuffled(pal, rand).slice(0, spec.slots);
};

export type SkillState = {
  level: number;
  progress: number;
  weakStreak: number;
  gamesPlayed: number;
  wins: number;
  winStreak: number;
};

export const defaultSkill = (): SkillState => ({
  level: 1,
  progress: 0,
  weakStreak: 0,
  gamesPlayed: 0,
  wins: 0,
  winStreak: 0,
});

export type GameSummary = {
  won: boolean;
  guessesUsed: number;
  maxGuesses: number;
  consistentGuesses: number;
};

export type LevelChange = "up" | "down" | "none";

/** A score from 0 (loss) to 1 (fast win with logical guesses). From Skill.swift. */
export const performance = (game: GameSummary): number => {
  if (!game.won) return 0;
  const spare = game.maxGuesses - game.guessesUsed;
  const efficiency = Math.min(Math.max(spare / (game.maxGuesses * 0.5), 0), 1);
  const quality =
    game.guessesUsed <= 1 ? 1 : game.consistentGuesses / (game.guessesUsed - 1);
  return 0.4 + 0.35 * efficiency + 0.25 * quality;
};

export const recordSkill = (skill: SkillState, game: GameSummary): { skill: SkillState; change: LevelChange } => {
  const next: SkillState = { ...skill, gamesPlayed: skill.gamesPlayed + 1 };
  if (game.won) {
    next.wins += 1;
    next.winStreak += 1;
    next.weakStreak = 0;
    next.progress += performance(game) * 1.25;
    if (next.progress >= 1 && next.level < maxLevel) {
      next.level += 1;
      next.progress = 0;
      return { skill: next, change: "up" };
    }
    next.progress = Math.min(next.progress, 1);
    return { skill: next, change: "none" };
  }
  next.winStreak = 0;
  next.weakStreak += 1;
  next.progress = Math.max(0, next.progress - 0.5);
  if (next.weakStreak >= 2 && next.level > 1) {
    next.level -= 1;
    next.weakStreak = 0;
    next.progress = 0;
    return { skill: next, change: "down" };
  }
  return { skill: next, change: "none" };
};

export const emptyCurrent = (slots: number): string => ".".repeat(slots);

export const currentLetters = (current: string): string[] => current.split("");

export const isAvailable = (spec: LevelSpec, current: string, letter: string): boolean =>
  spec.allowsDuplicates || !current.includes(letter);

export const nextEmptySlot = (current: string): number => current.indexOf(".");

export const placeLetter = (spec: LevelSpec, current: string, letter: string, phase: string): string => {
  if (phase !== "playing" || !isAvailable(spec, current, letter)) return current;
  const slot = nextEmptySlot(current);
  if (slot < 0) return current;
  return current.slice(0, slot) + letter + current.slice(slot + 1);
};

export const clearSlot = (current: string, slot: number, phase: string): string => {
  if (phase !== "playing" || slot < 0 || slot >= current.length || current[slot] === ".") return current;
  return current.slice(0, slot) + "." + current.slice(slot + 1);
};

export const deleteLast = (current: string, phase: string): string => {
  let last = -1;
  for (let i = current.length - 1; i >= 0; i--) {
    if (current[i] !== ".") {
      last = i;
      break;
    }
  }
  return last < 0 ? current : clearSlot(current, last, phase);
};

export type FeedbackDot = { id: string; filled: boolean };

export const feedbackDots = (fb: Feedback): FeedbackDot[] => {
  const dots: FeedbackDot[] = [];
  for (let i = 0; i < fb.exact; i++) dots.push({ id: `e${i}`, filled: true });
  for (let i = 0; i < fb.partial; i++) dots.push({ id: `p${i}`, filled: false });
  return dots;
};

export type Deal = {
  level: number;
  name: string;
  slots: number;
  colorCount: number;
  allowsDuplicates: boolean;
  maxGuesses: number;
  summary: string;
  accent: string;
  secret: string;
  emptyCurrent: string;
  colors: ColorInfo[];
  slotIds: string[];
  rowIds: string[];
  feedbackColumns: number;
  universe: number;
};

export const buildDeal = (spec: LevelSpec, secret: string[]): Deal => ({
  level: spec.number,
  name: spec.name,
  slots: spec.slots,
  colorCount: spec.colorCount,
  allowsDuplicates: spec.allowsDuplicates,
  maxGuesses: spec.maxGuesses,
  summary: summaryOf(spec),
  accent: accentFor(spec.number),
  secret: secret.join(""),
  emptyCurrent: emptyCurrent(spec.slots),
  colors: paletteOf(spec),
  slotIds: Array.from({ length: spec.slots }, (_, i) => String(i)),
  rowIds: Array.from({ length: spec.maxGuesses }, (_, i) => String(i)),
  feedbackColumns: spec.slots <= 4 ? 2 : 3,
  universe: ((): number => {
    const n = spec.colorCount;
    const k = spec.slots;
    if (spec.allowsDuplicates) return n ** k;
    let p = 1;
    for (let i = 0; i < k; i++) p *= n - i;
    return p;
  })(),
});

export const startGame = (level: number, gameNo: number, seed: number): Deal => {
  const spec = specFor(level);
  const secret = makeSecret(spec, stream(seed, gameNo, level));
  return buildDeal(spec, secret);
};

export type Phase = "playing" | "won" | "lost";

export class GameModel {
  skill: SkillState;
  spec: LevelSpec;
  secret: string[];
  records: GuessRecord[] = [];
  current: string;
  phase: Phase = "playing";
  levelChange: LevelChange = "none";
  gameID = 0;
  private rand: Rng;

  constructor(opts?: { skill?: SkillState; rand?: Rng; secret?: string[] }) {
    this.skill = opts?.skill ? { ...opts.skill } : defaultSkill();
    this.spec = specFor(this.skill.level);
    this.rand = opts?.rand ?? (() => Math.random());
    this.secret = opts?.secret ?? makeSecret(this.spec, this.rand);
    this.current = emptyCurrent(this.spec.slots);
  }

  get canSubmit(): boolean {
    return this.phase === "playing" && !this.current.includes(".");
  }

  get nextSpec(): LevelSpec {
    return specFor(this.skill.level);
  }

  isAvailable(letter: string): boolean {
    return isAvailable(this.spec, this.current, letter);
  }

  place(letter: string) {
    this.current = placeLetter(this.spec, this.current, letter, this.phase);
  }

  clear(slot: number) {
    this.current = clearSlot(this.current, slot, this.phase);
  }

  deleteLast() {
    this.current = deleteLast(this.current, this.phase);
  }

  submit() {
    if (!this.canSubmit) return;
    const letters = currentLetters(this.current);
    const feedback = score(letters, this.secret);
    this.records.push({ id: this.records.length, guess: letters, feedback });
    this.current = emptyCurrent(this.spec.slots);
    if (feedback.exact === this.spec.slots) this.finish(true);
    else if (this.records.length >= this.spec.maxGuesses) this.finish(false);
  }

  newGame() {
    this.spec = specFor(this.skill.level);
    this.secret = makeSecret(this.spec, this.rand);
    this.records = [];
    this.current = emptyCurrent(this.spec.slots);
    this.phase = "playing";
    this.levelChange = "none";
    this.gameID += 1;
  }

  private finish(won: boolean) {
    this.phase = won ? "won" : "lost";
    const summary: GameSummary = {
      won,
      guessesUsed: this.records.length,
      maxGuesses: this.spec.maxGuesses,
      consistentGuesses: consistentGuessCount(this.records),
    };
    const result = recordSkill(this.skill, summary);
    this.skill = result.skill;
    this.levelChange = result.change;
  }
}
