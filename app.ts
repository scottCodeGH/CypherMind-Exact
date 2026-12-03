import type { Answer, Draw, Sources } from './app.contract.d.ts';
import {
  colorInfo,
  consistentGuessCount,
  feedbackDots,
  recordSkill,
  score,
  specFor,
  startGame,
  summaryOf,
  type GuessRecord,
  type SkillState,
} from './game.ts';
import { cuesForTurn } from './synth.ts';
import { cue } from './sound.ts';
import { drawFx, parseColors } from './effects.ts';

export const grants = '';

const skillFrom = (
  level: number,
  progress: number,
  weakStreak: number,
  gamesPlayed: number,
  wins: number,
  winStreak: number,
): SkillState => ({
  level: Number(level) || 1,
  progress: Number(progress) || 0,
  weakStreak: Number(weakStreak) || 0,
  gamesPlayed: Number(gamesPlayed) || 0,
  wins: Number(wins) || 0,
  winStreak: Number(winStreak) || 0,
});

const sources: Sources = {
  startGame: ([level, gameNo, seed]) =>
    startGame(Number(level) || 1, Number(gameNo) || 0, Number(seed) || 0),
  submitTurn: ([
    secret,
    current,
    priorLetters,
    slots,
    maxGuesses,
    level,
    progress,
    weakStreak,
    gamesPlayed,
    wins,
    winStreak,
  ]) => {
    const letters = String(current).split("");
    const code = String(secret).split("");
    const feedback = score(letters, code);
    const priors = String(priorLetters || "").split(",").filter((g) => g.length > 0);
    const records: GuessRecord[] = [
      ...priors.map((g, i) => ({ id: i, guess: g.split(""), feedback: score(g.split(""), code) })),
      { id: priors.length, guess: letters, feedback },
    ];
    const attempts = records.length;
    const slotCount = Number(slots) || letters.length;
    const cap = Number(maxGuesses) || slotCount;
    const won = feedback.exact === slotCount;
    const lost = !won && attempts >= cap;
    const priorSkill = skillFrom(level, progress, weakStreak, gamesPlayed, wins, winStreak);
    const recorded = won || lost
      ? recordSkill(priorSkill, {
          won,
          guessesUsed: attempts,
          maxGuesses: cap,
          consistentGuesses: consistentGuessCount(records),
        })
      : { skill: priorSkill, change: "none" as const };
    const next = specFor(recorded.skill.level);
    let resultDetail = "";
    if (won || lost) {
      if (recorded.change === "up") resultDetail = `Level up: ${next.name} · ${summaryOf(next)}`;
      else if (recorded.change === "down") resultDetail = `Next game: Level ${next.number} · ${summaryOf(next)}`;
      else if (won) resultDetail = `Level progress: ${Math.floor(recorded.skill.progress * 100)}%`;
      else resultDetail = "The level stays the same. Try again.";
    }
    return {
      letters: letters.join(""),
      exact: feedback.exact,
      partial: feedback.partial,
      dots: feedbackDots(feedback),
      pegs: letters.map((letter, i) => ({
        id: String(i),
        letter,
        hex: colorInfo(letter).hex,
      })),
      won,
      lost,
      change: recorded.change,
      skillLevel: recorded.skill.level,
      skillProgress: recorded.skill.progress,
      weakStreak: recorded.skill.weakStreak,
      gamesPlayed: recorded.skill.gamesPlayed,
      wins: recorded.skill.wins,
      winStreak: recorded.skill.winStreak,
      resultTitle: won
        ? `You cracked the code in ${attempts} ${attempts === 1 ? "guess" : "guesses"}!`
        : lost
          ? "The code held."
          : "",
      resultDetail,
      nearMiss: feedback.exact + feedback.partial === slotCount && !won,
      cues: cuesForTurn({
        exact: feedback.exact,
        partial: feedback.partial,
        nearMiss: feedback.exact + feedback.partial === slotCount && !won,
        won,
        lost,
        levelUp: recorded.change === "up",
      }),
    };
  },
  cue: ([enabled, script]) => ({ ok: cue(Boolean(enabled), String(script ?? "")) }),
};

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native);

const fxStarted = new Map<number, number>();

export const surfaces = { fx: 6 };

export const draw: Draw = (surface, args, ctx, frame) => {
  if (surface !== "fx") return false;
  const pack = args as unknown as [string, number, number, string, string, string];
  const mode = String(pack[0] ?? "");
  const tick = Number(pack[1]) || 0;
  const seed = Number(pack[2]) || 1;
  const accent = String(pack[3] ?? "#33F2FF");
  const nextAccent = String(pack[4] ?? accent);
  const colors = parseColors(String(pack[5] ?? ""));
  if (!fxStarted.has(tick)) fxStarted.set(tick, frame.time);
  const t = (frame.time - (fxStarted.get(tick) ?? frame.time)) / 1000;
  return drawFx(ctx, frame.width, frame.height, t, mode, seed, accent, nextAccent, colors);
};
