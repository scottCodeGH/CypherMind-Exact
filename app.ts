import type { Answer, Sources } from './app.contract.d.ts';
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
    };
  },
};

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native);
