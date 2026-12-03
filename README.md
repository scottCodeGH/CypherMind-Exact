# CypherMind-Exact

**CipherMind**, rebuilt with [Exact](https://github.com/expo/exact) as a mobile-friendly web app (and a Contract that can also target iOS, Android, macOS, and Linux).

The game on this site is a faithful port of the native iPhone game in [ciphermind-ios](https://github.com/scottCodeGH/ciphermind-ios): the same 7-level ladder, scoring, secret-code rules, and adaptive difficulty. Earlier Exact builds of this repo used Easy / Classic / Hard modes from [ciphermind-rust](https://github.com/scottCodeGH/ciphermind-rust). Those modes are gone.

## How to play

1. Tap colors to fill the slots in the current row. Tap a filled slot, or the delete key, to remove a color.
2. Tap **Crack It** to submit the guess.
3. Read the feedback pegs next to the row:
   - A filled peg means one color is correct and in the correct slot.
   - A hollow peg means one color is correct but in the wrong slot.
4. Find the full code before you run out of guesses.

The game watches how you play and makes the next code easier or harder to match your skill. The bar under the level name shows your progress. A fast win with guesses that agree with all earlier feedback moves you up sooner. Two losses in a row move you down one level. Your level is stored in the browser.

## Levels

| Level | Name    | Slots | Colors | Guesses | Repeated colors |
| ----- | ------- | ----- | ------ | ------- | --------------- |
| 1     | Spark   | 3     | 4      | 8       | No              |
| 2     | Flicker | 4     | 4      | 8       | No              |
| 3     | Current | 4     | 5      | 10      | No              |
| 4     | Classic | 4     | 6      | 10      | Yes             |
| 5     | Surge   | 5     | 6      | 10      | Yes             |
| 6     | Storm   | 5     | 8      | 10      | Yes             |
| 7     | Tempest | 6     | 8      | 9       | Yes             |

## What Exact is

[Exact](https://github.com/expo/exact) is Expo's all-platform app framework (pre-1.0, changes daily). You write a declarative **Contract** UI plus **TypeScript** or **Rust** for data. Each host draws real platform controls: DOM on the web, UIKit on iOS, AppKit on macOS, and so on. There is no npm package yet — an app uses a git checkout of `expo/exact` by path.

This project was scaffolded with `bun scripts/exact.mjs new` from Exact commit `6210764d` and developed as a Contract + TypeScript app.

## Why the engine is TypeScript

The iOS engine lives in Swift (`Engine`, `Skill`, `GameModel`). Exact can also put data sources in Rust (`exact new --rust`) or host a GPU game world (`--game`). We did not use those.

The engine is small and already well specified. Porting it into `game.ts` keeps this a Contract + TypeScript app, which Exact can check and build for the web with a lighter toolchain than an app that embeds its own Rust crate. Two-pass scoring, the 7-level ladder, no-repeat secrets, and the skill formula match the iOS game; `game.test.ts` ports the Swift Testing suite.

The look is a dark neon board, like the iPhone app. Peg colors, accents, and the field color are part of that design.

A 2D canvas overlay draws the iOS particle burst and lightning bolts on a win, with extra bolts and a white flash on a level-up. A loss shakes the board (the iOS glitch). Those effects respect `prefers-reduced-motion`.

Sound is synthesized with the Web Audio API, from the same envelopes as the iPhone `SoundEngine` (place, delete, submit/score, pings, win, level-up, loss). There are no audio files. The mute toggle gates playback and is saved in the browser. The audio context is created or resumed on the first tap, so the browser's autoplay rule is satisfied. On the web, `navigator.vibrate` also runs alongside Exact's `haptic()`.

## The Oracle and the Daily Cipher

The app now has a built-in solver, **the Oracle**, and a shared **Daily Cipher**.

After each guess, a neon counter shows how many codes are still consistent with the feedback, and it ticks down as the field shrinks (1,296 → 112 → 9 → 1). The **Oracle** button fills the row with a strong next guess — minimax on the smaller levels, a fast sampled search on Storm and Tempest, whose 32,768 and 262,144-code spaces are too large for a full pass on a phone. The Oracle never peeks at the secret. An Oracle-assisted ladder game does not change your skill level: no level-up, no level-down. Daily games also leave the ladder alone.

After a win or a loss, the result card shows how the Oracle would have cracked the same secret, step by step, and an efficiency line such as `Oracle: 4 guesses, you: 6 — 67%`. Beat the Oracle and it says so.

**Daily Cipher** is the same Classic code for everyone, one per UTC date (4 slots, 6 colors, 10 guesses). You get one attempt a day, stored in the browser, with a streak and a spoiler-free share grid (🟪 exact, ⚪ color, ⬛ miss). Share or copy it from the result card.

The bottom of the board keeps a 72px safe strip (plus the device safe-area inset) so the Netlify badge on the hosted preview cannot sit on top of Crack It or the Oracle row on an iPhone-sized screen.


## Setup

You need [Bun](https://bun.sh) 1.4.2 or newer. For web builds and tests, run Exact's setup once (it installs a pinned Rust toolchain, wasm-bindgen, Binaryen, and Playwright's Chromium):

```bash
# rustup, once per machine: https://rustup.rs
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

git clone https://github.com/expo/exact.git
cd exact
git checkout 6210764d   # the checkout this app was built against; main also works
bun install --frozen-lockfile
bun scripts/exact.mjs setup --platform web
```

Clone this repo as a **sibling** of that `exact` directory (the app looks for `../exact`):

```bash
git clone https://github.com/scottCodeGH/CypherMind-Exact.git ciphermind-exact
cd ciphermind-exact
```

If Exact is somewhere else, set `EXACT` to that checkout: `EXACT=/path/to/exact bun exact.mjs web`.

## Run

From `ciphermind-exact`:

```bash
# logic, synth, effects, and Oracle tests (no Exact toolchain)
bun test game.test.ts synth.test.ts effects.test.ts oracle.test.ts

# Contract compile, typecheck, and UI tests in a headless browser
bun exact.mjs test web

# interactive web dev loop (prints a local URL, usually http://127.0.0.1:8765/)
bun exact.mjs web

# static export, then serve it
bun exact.mjs web-build --out dist
bun exact.mjs serve dist
```

`npm run build` and `npm start` are aliases for the last two.

### iOS, Android, desktop

The manifest already names iOS, Android, macOS, and Linux (`app.json`). The bundle id is `com.scottcode.ciphermind-exact`.

```bash
bun exact.mjs ios --run      # Mac, with Xcode
bun exact.mjs android --run  # after a device or emulator is set up
bun exact.mjs mac --run
bun exact.mjs linux          # then run the binary it prints
```

Before the first native build, `bun ../exact/scripts/exact.mjs setup --check --platform ios` (or `android`, `macos`, `linux`) lists what the machine still needs. This repository does not include App Store or Play Store submission steps.

## Layout

| File | Role |
|------|------|
| `app.contract` | The board, palette, result card, and skill header |
| `app.ts` | Exact data sources (`startGame`, `submitTurn`, `cue`) and the effects canvas `draw` |
| `game.ts` | Scoring, 7-level ladder, skill tracking, seeded deals |
| `synth.ts` | Pure tone and envelope definitions from the iOS sound engine |
| `sound.ts` | Web Audio playback, mute gating, and `navigator.vibrate` |
| `effects.ts` | Particle burst and lightning geometry, plus the canvas draw |
| `oracle.ts` | The Oracle solver, remaining-code counts, daily seed, and share grid |
| `game.test.ts` | Engine tests ported from ciphermind-ios |
| `synth.test.ts` | Synth sample and cue tests, ported from the iOS SynthTests |
| `effects.test.ts` | Bolt, particle, and haptic-pattern tests |
| `oracle.test.ts` | Solver consistency, daily seed, share-grid, and rating tests |
| `app.test.contract` | UI tests for scoring, a first-try win, a loss, a stored Classic start, the effects layer, the Oracle, and the Daily Cipher |
| `app.json` | Name, bundle id, platforms |
| `exact.mjs` | App CLI (generated; `bun exact.mjs update` refreshes it) |

## License

MIT. Game design inspired by Mastermind (Mordecai Meirowitz, 1970). Rules, adaptive difficulty, and the level ladder follow the CipherMind iPhone game (ciphermind-ios).
