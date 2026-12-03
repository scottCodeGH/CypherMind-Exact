import { describe, expect, test } from "bun:test";
import { score, specFor } from "./game.ts";
import {
  DAILY_LEVEL,
  allCodes,
  consistentCodes,
  dailyDeal,
  dailySecret,
  efficiencyRating,
  nextStreak,
  packGame,
  pickGuess,
  remainingCount,
  remainingLabel,
  shareGrid,
  solveSecret,
  unpackGame,
  universeSize,
  utcDateKey,
  utcDateLabel,
  yesterdayKey,
} from "./oracle.ts";

describe("oracle universe and consistency", () => {
  test("the ladder sizes match the combinatorics", () => {
    expect(universeSize(specFor(1))).toBe(24);
    expect(universeSize(specFor(2))).toBe(24);
    expect(universeSize(specFor(3))).toBe(120);
    expect(universeSize(specFor(4))).toBe(1296);
    expect(universeSize(specFor(5))).toBe(7776);
    expect(universeSize(specFor(6))).toBe(32768);
    expect(universeSize(specFor(7))).toBe(262144);
    expect(allCodes(specFor(1)).length).toBe(24);
    expect(new Set(allCodes(specFor(1))).size).toBe(24);
    expect(allCodes(specFor(1)).every((c) => c.length === 3 && !/(.).*\1/.test(c))).toBe(true);
    expect(allCodes(specFor(4)).length).toBe(1296);
  });

  test("filtering keeps only codes that agree with every scored guess", () => {
    const spec = specFor(1);
    const history = [{ guess: "RGB", exact: 1, partial: 2 }];
    const left = consistentCodes(spec, history);
    expect(left.includes("RBG")).toBe(true);
    expect(left.includes("RGB")).toBe(false);
    for (const code of left) {
      const fb = score("RGB".split(""), code.split(""));
      expect(fb).toEqual({ exact: 1, partial: 2 });
    }
    expect(left.length).toBe(remainingCount(spec, history));
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(24);
    // A solved row leaves only the secret.
    expect(consistentCodes(spec, [{ guess: "RBG", exact: 3, partial: 0 }])).toEqual(["RBG"]);
  });
});

describe("oracle solver", () => {
  test("a first-try Spark win is the only remaining code", () => {
    const spec = specFor(1);
    const solve = solveSecret(spec, "RBG");
    expect(solve.guesses.at(-1)).toBe("RBG");
    expect(solve.remaining.at(-1)).toBe(1);
    expect(solve.steps.at(-1)?.exact).toBe(3);
  });

  test("the Oracle always cracks Spark and Classic without seeing the secret", () => {
    const spark = specFor(1);
    for (const secret of ["RBG", "YGR", "GBR", "RYB"]) {
      const solve = solveSecret(spark, secret);
      expect(solve.guesses.at(-1)).toBe(secret);
      expect(solve.guesses.length).toBeGreaterThan(0);
      expect(solve.guesses.length).toBeLessThanOrEqual(spark.maxGuesses);
      expect(solve.sampled).toBe(false);
    }
    const classic = solveSecret(specFor(4), "RGMY");
    expect(classic.guesses.at(-1)).toBe("RGMY");
    expect(classic.guesses.length).toBeLessThanOrEqual(specFor(4).maxGuesses);
    expect(classic.sampled).toBe(false);
  });

  test("the next guess is deterministic and legal", () => {
    const spec = specFor(1);
    const remaining = consistentCodes(spec, [{ guess: "RGB", exact: 1, partial: 2 }]);
    const a = pickGuess(spec, remaining, [{ guess: "RGB", exact: 1, partial: 2 }]);
    const b = pickGuess(spec, remaining, [{ guess: "RGB", exact: 1, partial: 2 }]);
    expect(a.guess).toBe(b.guess);
    expect(remaining.includes(a.guess)).toBe(true);
    expect(a.guess.length).toBe(3);
    expect(/(.).*\1/.test(a.guess)).toBe(false);
  });
});

describe("daily cipher", () => {
  test("a UTC date key and secret are deterministic and change the next day", () => {
    const morning = Date.UTC(2026, 11, 3, 8, 30, 0);
    const late = Date.UTC(2026, 11, 3, 23, 59, 59);
    const next = Date.UTC(2026, 11, 4, 0, 0, 0);
    expect(utcDateKey(morning)).toBe("2026-12-03");
    expect(utcDateKey(late)).toBe("2026-12-03");
    expect(utcDateKey(next)).toBe("2026-12-04");
    expect(utcDateLabel("2026-12-03")).toBe("3 Dec 2026");
    expect(yesterdayKey("2026-12-03")).toBe("2026-12-02");
    const a = dailySecret("2026-12-03");
    const b = dailySecret("2026-12-03");
    const c = dailySecret("2026-12-04");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.length).toBe(specFor(DAILY_LEVEL).slots);
    const deal = dailyDeal(morning);
    expect(deal.dateKey).toBe("2026-12-03");
    expect(deal.secret).toBe(a);
    expect(deal.universe).toBe(1296);
    expect(deal.name).toBe("Classic");
    expect(deal.level).toBe(4);
  });

  test("the share grid is spoiler-free and stable", () => {
    const text = shareGrid({
      dateKey: "2026-12-03",
      rows: [
        { exact: 1, partial: 2, slots: 4 },
        { exact: 3, partial: 0, slots: 4 },
        { exact: 4, partial: 0, slots: 4 },
      ],
      maxGuesses: 10,
      won: true,
      streak: 5,
      usedOracle: true,
    });
    expect(text).toBe(
      [
        "CIPHERMIND Daily 2026-12-03",
        "Classic · 3/10",
        "🟪⚪⚪⬛",
        "🟪🟪🟪⬛",
        "🟪🟪🟪🟪",
        "🔮 Oracle assist",
        "🔥 Streak 5",
      ].join("\n"),
    );
    expect(text).not.toMatch(/\b[RGBYMC]{3,}\b/)
    const lost = shareGrid({
      dateKey: "2026-12-03",
      rows: [{ exact: 0, partial: 1, slots: 4 }],
      maxGuesses: 10,
      won: false,
      streak: 0,
      usedOracle: false,
    });
    expect(lost).toContain("Classic · X/10");
    expect(lost.includes("🔥")).toBe(false);
    expect(lost.includes("🔮")).toBe(false);
  });

  test("streaks chain on consecutive days and reset on a loss", () => {
    expect(nextStreak("2026-12-03", "2026-12-02", 4, true)).toEqual({ streak: 5, lastWon: "2026-12-03" });
    expect(nextStreak("2026-12-03", "2026-12-01", 4, true)).toEqual({ streak: 1, lastWon: "2026-12-03" });
    expect(nextStreak("2026-12-03", "2026-12-02", 4, false)).toEqual({ streak: 0, lastWon: "2026-12-02" });
  });
});

describe("rating and snapshots", () => {
  test("efficiency compares your guesses to the Oracle", () => {
    expect(efficiencyRating(6, 4, true)).toEqual({
      percent: 67,
      headline: "Oracle: 4 guesses, you: 6 — 67%",
      detail: "Oracle: 4 guesses, you: 6 — 67%.",
    });
    expect(efficiencyRating(3, 4, true).headline).toContain("You beat the Oracle");
    expect(efficiencyRating(4, 4, true).percent).toBe(100);
    expect(efficiencyRating(8, 3, false).percent).toBe(0);
    expect(efficiencyRating(8, 3, false).detail).toContain("3 guesses");
  });

  test("labels and packed games round-trip", () => {
    expect(remainingLabel(1296)).toBe("1,296 codes left");
    expect(remainingLabel(1)).toBe("1 code left");
    const snap = packGame({
      secret: "RBG",
      current: "R..",
      phase: "playing",
      playLevel: 1,
      usedOracle: true,
      remaining: 7,
      priorLetters: "RGB,YGR",
    });
    expect(unpackGame(snap)).toEqual({
      secret: "RBG",
      current: "R..",
      phase: "playing",
      playLevel: 1,
      usedOracle: true,
      remaining: 7,
      priorLetters: "RGB,YGR",
    });
    expect(unpackGame("nope")).toBeNull();
  });
});
