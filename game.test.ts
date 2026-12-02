import { describe, expect, test } from "bun:test";
import {
  GameModel,
  LADDER,
  consistentGuessCount,
  defaultSkill,
  makeSecret,
  maxLevel,
  performance,
  recordSkill,
  rngFromSeed,
  score,
  specFor,
  startGame,
  type GameSummary,
  type GuessRecord,
  type SkillState,
} from "./game.ts";

describe("scoring (from EngineTests ScoringTests)", () => {
  const secret = ["M", "Y", "G", "C"];
  test("no match", () => {
    expect(score(["R", "R", "R", "R"], secret)).toEqual({ exact: 0, partial: 0 });
  });
  test("partial only", () => {
    expect(score(["R", "G", "B", "Y"], secret)).toEqual({ exact: 0, partial: 2 });
  });
  test("exact and partial", () => {
    expect(score(["R", "G", "M", "C"], secret)).toEqual({ exact: 1, partial: 2 });
  });
  test("solved", () => {
    expect(score(secret, secret)).toEqual({ exact: 4, partial: 0 });
  });
  test("duplicates are not counted twice", () => {
    const code = ["R", "R", "G", "B"];
    expect(score(["R", "R", "R", "R"], code)).toEqual({ exact: 2, partial: 0 });
    expect(score(["G", "R", "R", "B"], code)).toEqual({ exact: 2, partial: 2 });
    expect(score(["G", "G", "R", "R"], code)).toEqual({ exact: 0, partial: 3 });
  });
});

describe("secrets and ladder (from SecretTests)", () => {
  test("every level makes a valid secret", () => {
    const rand = rngFromSeed(12345);
    for (const spec of LADDER) {
      for (let i = 0; i < 200; i++) {
        const secret = makeSecret(spec, rand);
        expect(secret.length).toBe(spec.slots);
        expect(secret.every((c) => spec.colorCount > 0 && "RGBYMCOW".slice(0, spec.colorCount).includes(c))).toBe(true);
        if (!spec.allowsDuplicates) {
          expect(new Set(secret).size).toBe(spec.slots);
        }
      }
    }
  });
  test("ladder starts low and clamps", () => {
    expect(specFor(1).slots).toBe(3);
    expect(specFor(0).number).toBe(1);
    expect(specFor(99).number).toBe(maxLevel);
  });
  test("consistent guess count", () => {
    const secret = ["R", "G", "B"];
    const record = (id: number, guess: string[]): GuessRecord => ({
      id,
      guess,
      feedback: score(guess, secret),
    });
    const records = [
      record(0, ["G", "R", "Y"]),
      record(1, ["G", "R", "Y"]),
      record(2, secret),
    ];
    expect(consistentGuessCount(records)).toBe(1);
  });
  test("the named ladder matches the iOS table", () => {
    const rows = LADDER.map((s) => [s.number, s.name, s.slots, s.colorCount, s.maxGuesses, s.allowsDuplicates]);
    expect(rows).toEqual([
      [1, "Spark", 3, 4, 8, false],
      [2, "Flicker", 4, 4, 8, false],
      [3, "Current", 4, 5, 10, false],
      [4, "Classic", 4, 6, 10, true],
      [5, "Surge", 5, 6, 10, true],
      [6, "Storm", 5, 8, 10, true],
      [7, "Tempest", 6, 8, 9, true],
    ]);
  });
});

describe("skill (from SkillTests)", () => {
  test("starts at level one", () => {
    expect(defaultSkill().level).toBe(1);
  });
  test("strong win levels up immediately", () => {
    const { skill, change } = recordSkill(
      defaultSkill(),
      { won: true, guessesUsed: 3, maxGuesses: 8, consistentGuesses: 2 },
    );
    expect(change).toBe("up");
    expect(skill.level).toBe(2);
    expect(skill.progress).toBe(0);
  });
  test("slow wins need two games", () => {
    const slow: GameSummary = { won: true, guessesUsed: 8, maxGuesses: 8, consistentGuesses: 0 };
    const first = recordSkill(defaultSkill(), slow);
    expect(first.change).toBe("none");
    expect(first.skill.level).toBe(1);
    const second = recordSkill(first.skill, slow);
    expect(second.change).toBe("up");
  });
  test("two losses level down", () => {
    const loss: GameSummary = { won: false, guessesUsed: 10, maxGuesses: 10, consistentGuesses: 0 };
    const first = recordSkill({ ...defaultSkill(), level: 3 }, loss);
    expect(first.change).toBe("none");
    const second = recordSkill(first.skill, loss);
    expect(second.change).toBe("down");
    expect(second.skill.level).toBe(2);
  });
  test("level stays in range", () => {
    const loss: GameSummary = { won: false, guessesUsed: 8, maxGuesses: 8, consistentGuesses: 0 };
    let low: SkillState = defaultSkill();
    for (let i = 0; i < 5; i++) low = recordSkill(low, loss).skill;
    expect(low.level).toBe(1);

    const win: GameSummary = { won: true, guessesUsed: 2, maxGuesses: 9, consistentGuesses: 1 };
    let high: SkillState = { ...defaultSkill(), level: maxLevel };
    for (let i = 0; i < 5; i++) {
      const r = recordSkill(high, win);
      expect(r.change).toBe("none");
      high = r.skill;
    }
    expect(high.level).toBe(maxLevel);
    expect(high.progress).toBe(1);
  });
  test("performance matches Skill.swift for a first-try win", () => {
    // spare=7, efficiency=1, quality=1 => 0.4+0.35+0.25=1; *1.25 levels up
    expect(performance({ won: true, guessesUsed: 1, maxGuesses: 8, consistentGuesses: 0 })).toBe(1);
  });
});

describe("game model (from GameModelTests)", () => {
  test("win flow raises the level", () => {
    const model = new GameModel();
    expect(model.spec.number).toBe(1);
    expect(model.canSubmit).toBe(false);
    for (const color of model.secret) model.place(color);
    expect(model.canSubmit).toBe(true);
    model.submit();
    expect(model.phase).toBe("won");
    expect(model.levelChange).toBe("up");
    model.newGame();
    expect(model.spec.number).toBe(2);
    expect(model.phase).toBe("playing");
    expect(model.records).toEqual([]);
  });
  test("no-repeats rule blocks a second peg of the same color", () => {
    const model = new GameModel();
    model.place("R");
    model.place("R");
    expect(model.current.replace(/\./g, "")).toBe("R");
    model.deleteLast();
    expect(model.current.split("").every((c) => c === ".")).toBe(true);
  });
  test("loss after the last guess", () => {
    const model = new GameModel();
    const wrong = model.secret.slice(1).concat(model.secret[0]);
    for (let i = 0; i < model.spec.maxGuesses; i++) {
      for (const color of wrong) model.place(color);
      model.submit();
    }
    expect(model.phase).toBe("lost");
    expect(model.records.length).toBe(model.spec.maxGuesses);
    model.place("R");
    expect(model.current.split("").every((c) => c === ".")).toBe(true);
  });
  test("clearing a middle slot leaves a hole that place fills first", () => {
    const model = new GameModel();
    model.place("R");
    model.place("G");
    model.clear(0);
    expect(model.current[0]).toBe(".");
    expect(model.current[1]).toBe("G");
    model.place("B");
    expect(model.current[0]).toBe("B");
    expect(model.current[1]).toBe("G");
  });
});

describe("seeded deals are deterministic", () => {
  test("the same seed and game number deal the same code", () => {
    expect(startGame(1, 1, 2).secret).toBe(startGame(1, 1, 2).secret);
    expect(startGame(1, 1, 2).secret).not.toBe(startGame(1, 2, 2).secret);
  });
});
