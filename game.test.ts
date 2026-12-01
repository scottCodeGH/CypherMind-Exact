import { describe, expect, test } from "bun:test";
import {
  DIFFICULTIES,
  getFeedback,
  startGame,
  validateGuess,
  scoreGuess,
} from "./game.ts";

describe("feedback (ported from ciphermind-rust)", () => {
  test("all exact", () => {
    expect(getFeedback("RGBY", "RGBY")).toEqual({ exact: 4, color: 0 });
  });
  test("no matches", () => {
    expect(getFeedback("RGBY", "MMCC")).toEqual({ exact: 0, color: 0 });
  });
  test("color matches only", () => {
    expect(getFeedback("RGBY", "YBGR")).toEqual({ exact: 0, color: 4 });
  });
  test("mixed", () => {
    expect(getFeedback("RGBY", "RBYM")).toEqual({ exact: 1, color: 2 });
  });
  test("easy four slots swapped pair", () => {
    expect(getFeedback("RGBY", "GRBY")).toEqual({ exact: 2, color: 2 });
  });
  test("hard five slots all exact", () => {
    expect(getFeedback("RGBYM", "RGBYM")).toEqual({ exact: 5, color: 0 });
  });
  test("hard five slots mixed", () => {
    expect(getFeedback("RGBYM", "RBGCC")).toEqual({ exact: 1, color: 2 });
  });
});

describe("validation", () => {
  const classic = startGame("classic", 1, 2);
  const easy = startGame("easy", 1, 2);
  const hard = startGame("hard", 1, 2);

  test("classic accepts mixed case of the six colors", () => {
    expect(validateGuess(classic, "RGYB")).toBe("");
    expect(validateGuess(classic, "rgyb")).toBe("");
  });
  test("classic rejects wrong length and unknown colors", () => {
    expect(validateGuess(classic, "RGB")).not.toBe("");
    expect(validateGuess(classic, "RGBYY")).not.toBe("");
    expect(validateGuess(classic, "RGBX")).not.toBe("");
  });
  test("easy rejects magenta and cyan", () => {
    expect(validateGuess(easy, "RGBY")).toBe("");
    expect(validateGuess(easy, "RGBM")).not.toBe("");
    expect(validateGuess(easy, "RGBC")).not.toBe("");
  });
  test("hard requires five slots", () => {
    expect(validateGuess(hard, "RGBY")).not.toBe("");
    expect(validateGuess(hard, "RGBYM")).toBe("");
  });
  test("palettes match the original difficulties", () => {
    expect(easy.colors.map((c) => c.letter).join("")).toBe("RGBY");
    expect(classic.colors.map((c) => c.letter).join("")).toBe("RGBYMC");
    expect(hard.slots).toBe(5);
    expect(DIFFICULTIES.easy.maxAttempts).toBe(12);
    expect(DIFFICULTIES.classic.maxAttempts).toBe(10);
    expect(DIFFICULTIES.hard.maxAttempts).toBe(8);
  });
});

describe("scoreGuess", () => {
  test("a win on the first try", () => {
    const s = scoreGuess("RGBY", "RGBY", 0, 4, 10);
    expect(s.won).toBe(true);
    expect(s.lost).toBe(false);
    expect(s.attempts).toBe(1);
    expect(s.hint).toBe("Incredible! A hole-in-one!");
  });
  test("a loss on the last attempt", () => {
    const s = scoreGuess("RGBY", "CCCC", 9, 4, 10);
    expect(s.won).toBe(false);
    expect(s.lost).toBe(true);
    expect(s.result).toBe("The code was RGBY.");
  });
});

describe("deal is deterministic for a seed", () => {
  test("the same seed and game number deal the same code", () => {
    expect(startGame("classic", 1, 2).secret).toBe(startGame("classic", 1, 2).secret);
    expect(startGame("classic", 1, 2).secret).not.toBe(startGame("classic", 2, 2).secret);
  });
});
