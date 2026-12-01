// Core CipherMind logic, ported from scottCodeGH/ciphermind-rust (src/game.rs).
// Feedback is the same two-pass Mastermind algorithm. Codes are dealt from a
// seed so tests stay deterministic (Exact's "randomness and a shuffle" recipe).

export const COLORS = ["R", "G", "B", "Y", "M", "C"] as const;
export type Letter = (typeof COLORS)[number];

export type ColorInfo = {
  id: string;
  letter: string;
  name: string;
  hex: string;
};

export const COLOR_INFO: Record<Letter, ColorInfo> = {
  R: { id: "R", letter: "R", name: "Red", hex: "#E53935" },
  G: { id: "G", letter: "G", name: "Green", hex: "#43A047" },
  B: { id: "B", letter: "B", name: "Blue", hex: "#1E88E5" },
  Y: { id: "Y", letter: "Y", name: "Yellow", hex: "#F5C518" },
  M: { id: "M", letter: "M", name: "Magenta", hex: "#8E24AA" },
  C: { id: "C", letter: "C", name: "Cyan", hex: "#00ACC1" },
};

export type DifficultyName = "Easy" | "Classic" | "Hard";
export type Mode = "easy" | "classic" | "hard";

export type Difficulty = {
  mode: Mode;
  name: DifficultyName;
  slots: number;
  numColors: number;
  maxAttempts: number;
};

export const DIFFICULTIES: Record<Mode, Difficulty> = {
  easy: { mode: "easy", name: "Easy", slots: 4, numColors: 4, maxAttempts: 12 },
  classic: { mode: "classic", name: "Classic", slots: 4, numColors: 6, maxAttempts: 10 },
  hard: { mode: "hard", name: "Hard", slots: 5, numColors: 6, maxAttempts: 8 },
};

export const palette = (d: Difficulty): ColorInfo[] =>
  COLORS.slice(0, d.numColors).map((letter) => COLOR_INFO[letter]);

export type Peg = { id: string; letter: string; hex: string };

export type Deal = {
  mode: string;
  name: string;
  slots: number;
  maxAttempts: number;
  secret: string;
  colors: ColorInfo[];
  slotIds: string[];
};

export const emptyDeal = (): Deal => ({
  mode: "",
  name: "",
  slots: 0,
  maxAttempts: 0,
  secret: "",
  colors: [],
  slotIds: [],
});

// Mulberry32-style stream from Exact's random-and-shuffle recipe (Math.imul, not *).
const generator = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const stream = (seed: number, ...keys: number[]) =>
  generator(keys.reduce((a, k) => Math.imul(a ^ (k + 1), 0x9e3779b1) >>> 0, seed >>> 0));

export const startGame = (mode: string, gameNo: number, seed: number): Deal => {
  const difficulty = DIFFICULTIES[mode as Mode];
  if (!difficulty) return emptyDeal();
  const colors = palette(difficulty);
  const next = stream(seed, gameNo);
  let secret = "";
  for (let i = 0; i < difficulty.slots; i++) {
    secret += colors[Math.floor(next() * colors.length)].letter;
  }
  return {
    mode: difficulty.mode,
    name: difficulty.name,
    slots: difficulty.slots,
    maxAttempts: difficulty.maxAttempts,
    secret,
    colors,
    slotIds: Array.from({ length: difficulty.slots }, (_, i) => String(i)),
  };
};

export type Feedback = { exact: number; color: number };

/** Two-pass scoring from ciphermind-rust Game::get_feedback. */
export const getFeedback = (secret: string, guess: string): Feedback => {
  let exact = 0;
  const secretRemaining: string[] = [];
  const guessRemaining: string[] = [];
  const n = secret.length;
  for (let i = 0; i < n; i++) {
    if (guess[i] === secret[i]) exact += 1;
    else {
      secretRemaining.push(secret[i]);
      guessRemaining.push(guess[i]);
    }
  }
  let color = 0;
  for (const ch of guessRemaining) {
    const pos = secretRemaining.indexOf(ch);
    if (pos >= 0) {
      color += 1;
      secretRemaining.splice(pos, 1);
    }
  }
  return { exact, color };
};

export const validateGuess = (deal: Deal, guess: string): string => {
  const upper = guess.trim().toUpperCase();
  if (upper.length !== deal.slots) {
    return `Enter exactly ${deal.slots} colors.`;
  }
  const allowed = new Set(deal.colors.map((c) => c.letter));
  for (const ch of upper) {
    if (!allowed.has(ch)) {
      return `Invalid color '${ch}'. Use only: ${deal.colors.map((c) => c.letter).join("")}`;
    }
  }
  return "";
};

export const hintFor = (exact: number, color: number, attempts: number, maxAttempts: number): string => {
  let message =
    exact === 0 && color === 0 ? "Hmm, try completely different colors!"
    : exact === 0 ? "You have the right colors, just wrong positions!"
    : exact === 1 ? "Getting warmer! One's in the right spot!"
    : exact === 2 ? "Nice! Two are perfectly placed!"
    : exact === 3 ? "So close! Just one more to go!"
    : "Keep analyzing the patterns...";
  if (attempts >= maxAttempts - 2) message += " Running out of guesses!";
  return message;
};

export const winMessage = (attempts: number): string => {
  if (attempts === 1) return "Incredible! A hole-in-one!";
  if (attempts <= 3) return "Amazing! You're a master codebreaker!";
  if (attempts <= 6) return "Excellent! Great logical thinking!";
  return "Well done!";
};

export type Score = {
  exact: number;
  color: number;
  won: boolean;
  lost: boolean;
  hint: string;
  result: string;
  attempts: number;
  letters: string;
  pegs: Peg[];
};

export const scoreGuess = (
  secret: string,
  guess: string,
  attemptsSoFar: number,
  slots: number,
  maxAttempts: number,
): Score => {
  const letters = guess.toUpperCase();
  const { exact, color } = getFeedback(secret, letters);
  const attempts = attemptsSoFar + 1;
  const won = exact === slots;
  const lost = !won && attempts >= maxAttempts;
  const pegs = [...letters].map((letter, i) => ({
    id: String(i),
    letter,
    hex: COLOR_INFO[letter as Letter]?.hex ?? "#888888",
  }));
  let hint = hintFor(exact, color, attempts, maxAttempts);
  let result = "";
  if (won) {
    hint = winMessage(attempts);
    result = attempts === 1
      ? "You cracked the code in 1 guess!"
      : `You cracked the code in ${attempts} guesses!`;
  } else if (lost) {
    hint = "Better luck next time! Each game is a new puzzle.";
    result = `The code was ${secret}.`;
  }
  return { exact, color, won, lost, hint, result, attempts, letters, pegs };
};
