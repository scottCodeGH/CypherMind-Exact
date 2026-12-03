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
import {
  consistentCodes,
  dailyDeal,
  dailyStamp,
  efficiencyRating,
  nextStreak,
  packGame,
  pickGuess,
  remainingCount,
  shareGrid,
  solveSecret,
  unpackGame,
  type HistoryItem,
} from './oracle.ts';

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

const parseHistory = (priorLetters: string, secret: string): HistoryItem[] => {
  const code = String(secret).split("");
  return String(priorLetters || "")
    .split(",")
    .filter((g) => g.length > 0)
    .map((guess) => {
      const fb = score(guess.split(""), code);
      return { guess, exact: fb.exact, partial: fb.partial };
    });
};

const parseHintHistory = (script: string): HistoryItem[] =>
  String(script || "")
    .split(",")
    .filter((part) => part.length > 0)
    .map((part) => {
      const [guess, exact, partial] = part.split(":");
      return { guess: guess ?? "", exact: Number(exact) || 0, partial: Number(partial) || 0 };
    });

const historyRows = (items: HistoryItem[]) =>
  items.map((item, i) => ({
    id: String(i),
    letters: item.guess,
    exact: item.exact,
    partial: item.partial,
    pegs: item.guess.split("").map((letter, j) => ({ id: String(j), letter, hex: colorInfo(letter).hex })),
    dots: feedbackDots({ exact: item.exact, partial: item.partial }),
    nearMiss: item.exact + item.partial === item.guess.length && item.exact !== item.guess.length,
  }));

const sources = {
  startGame: ([level, gameNo, seed]: unknown[]) =>
    startGame(Number(level) || 1, Number(gameNo) || 0, Number(seed) || 0),
  dailyStamp: ([utcMs]: unknown[]) => dailyStamp(Number(utcMs) || Date.now()),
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
    usedOracle,
    mode,
    dailyDate,
    dailyStreak,
    dailyLastWon,
    dateKey,
  ]: unknown[]) => {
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
    const priorSkill = skillFrom(Number(level), Number(progress), Number(weakStreak), Number(gamesPlayed), Number(wins), Number(winStreak));
    const isDaily = String(mode || "ladder") === "daily";
    const assisted = Boolean(usedOracle);
    const countsForSkill = (won || lost) && !isDaily && !assisted;
    const recorded = countsForSkill
      ? recordSkill(priorSkill, {
          won,
          guessesUsed: attempts,
          maxGuesses: cap,
          consistentGuesses: consistentGuessCount(records),
        })
      : { skill: priorSkill, change: "none" as const };
    const next = specFor(recorded.skill.level);
    const spec = specFor(Number(level) || 1);
    const items: HistoryItem[] = records.map((r) => ({
      guess: r.guess.join(""),
      exact: r.feedback.exact,
      partial: r.feedback.partial,
    }));
    const remaining = consistentCodes(spec, items).length;
    let resultDetail = "";
    if (won || lost) {
      if (isDaily) {
        resultDetail = won ? "The daily cipher falls." : "The daily cipher held.";
        if (assisted) resultDetail += " Oracle assist — marked on your share.";
      } else if (assisted) {
        resultDetail = "Oracle assist — skill unchanged.";
      } else if (recorded.change === "up") resultDetail = `Level up: ${next.name} · ${summaryOf(next)}`;
      else if (recorded.change === "down") resultDetail = `Next game: Level ${next.number} · ${summaryOf(next)}`;
      else if (won) resultDetail = `Level progress: ${Math.floor(recorded.skill.progress * 100)}%`;
      else resultDetail = "The level stays the same. Try again.";
    }
    let oracleGuesses = 0;
    let oracleHeadline = "";
    let oracleDetail = "";
    let oracleSampled = false;
    let oracleSteps: ReturnType<typeof solveSecret>["steps"] = [];
    let shareText = "";
    let streak = Number(dailyStreak) || 0;
    let lastWon = String(dailyLastWon || "");
    if (won || lost) {
      const solved = solveSecret(spec, String(secret));
      oracleGuesses = solved.guesses.length;
      oracleSampled = solved.sampled;
      oracleSteps = solved.steps;
      const rating = efficiencyRating(attempts, oracleGuesses, won);
      oracleHeadline = rating.headline;
      oracleDetail = rating.detail;
      if (isDaily) {
        const day = String(dateKey || dailyDate || "");
        const next = nextStreak(day, lastWon, streak, won);
        streak = next.streak;
        lastWon = next.lastWon;
        shareText = shareGrid({
          dateKey: day,
          rows: items.map((item) => ({ exact: item.exact, partial: item.partial, slots: slotCount })),
          maxGuesses: cap,
          won,
          streak,
          usedOracle: assisted,
        });
      }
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
      remaining,
      skillFrozen: (won || lost) && (isDaily || assisted),
      oracleGuesses,
      oracleHeadline,
      oracleDetail,
      oracleSampled,
      oracleSteps,
      shareText,
      dailyStreak: streak,
      dailyLastWon: lastWon,
    };
  },
  cue: ([enabled, script]: unknown[]) => ({ ok: cue(Boolean(enabled), String(script ?? "")) }),
  oracleHint: ([script, level]: unknown[]) => {
    const spec = specFor(Number(level) || 1);
    const history = parseHintHistory(String(script || ""));
    const remaining = consistentCodes(spec, history);
    const pick = pickGuess(spec, remaining, history);
    return { guess: pick.guess, remaining: remaining.length, sampled: pick.sampled };
  },
  switchToDaily: ([
    utcMs,
    savedDate,
    savedGuesses,
    savedPhase,
    savedCurrent,
    savedUsed,
    secret,
    current,
    phase,
    playLevel,
    usedOracle,
    remaining,
    priorLetters,
  ]: unknown[]) => {
    const snap = packGame({
      secret: String(secret || ""),
      current: String(current || ""),
      phase: String(phase || "playing"),
      playLevel: Number(playLevel) || 1,
      usedOracle: Boolean(usedOracle),
      remaining: Number(remaining) || 0,
      priorLetters: String(priorLetters || ""),
    });
    const deal = dailyDeal(Number(utcMs) || Date.now());
    const sameDay = String(savedDate || "") === deal.dateKey && String(savedPhase || "idle") !== "idle" && String(savedPhase || "") !== "";
    const guesses = sameDay ? String(savedGuesses || "") : "";
    const items = sameDay ? parseHistory(guesses, deal.secret) : [];
    const phaseNow = sameDay ? String(savedPhase) : "playing";
    const currentNow = sameDay && String(savedCurrent || "") !== "" ? String(savedCurrent) : deal.emptyCurrent;
    const used = sameDay ? Boolean(savedUsed) : false;
    const left = consistentCodes(specFor(deal.level), items).length;
    return {
      snap,
      ...deal,
      phase: phaseNow,
      current: currentNow,
      usedOracle: used,
      remaining: items.length === 0 ? deal.universe : left,
      history: historyRows(items),
    };
  },
  restoreLadder: ([snap]: unknown[]) => {
    const packed = unpackGame(String(snap || ""));
    if (!packed || packed.secret === "") return { ok: false, ...startGame(1, 0, 1), history: [], usedOracle: false, remaining: 24, phase: "playing", current: "...", playLevel: 0 };
    const spec = specFor(packed.playLevel);
    const items = parseHistory(packed.priorLetters, packed.secret);
    return {
      ok: true,
      ...startGame(packed.playLevel, 0, 1),
      secret: packed.secret,
      current: packed.current,
      phase: packed.phase,
      playLevel: packed.playLevel,
      usedOracle: packed.usedOracle,
      remaining: packed.remaining || remainingCount(spec, items),
      history: historyRows(items),
    };
  },
  copyText: async ([text]: unknown[]) => {
    const value = String(text || "");
    const nav = globalThis as { navigator?: { clipboard?: { writeText?: (s: string) => Promise<void> } } };
    try {
      await nav.navigator?.clipboard?.writeText?.(value);
      return { ok: true, text: value };
    } catch {
      return { ok: false, text: value };
    }
  },
} as unknown as Sources;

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
