# CypherMind-Exact

**CipherMind**, rebuilt with [Exact](https://github.com/expo/exact) as a mobile app and a mobile-friendly web app. One source targets the web, iOS, Android, macOS, and Linux.

This is a new project, not a fork of the terminal game. The rules, difficulties, scoring, hints, and win/lose lines are ported from [ciphermind-rust](https://github.com/scottCodeGH/ciphermind-rust).

## The game

CipherMind is a Mastermind-style logic puzzle. The app picks a secret color code; you guess, and each guess comes back with two clues:

- **Exact** — right color, right place
- **Color** — right color, wrong place

Tap colors to fill the slots instead of typing letter codes.

| Mode | Slots | Colors | Guesses |
|------|:-----:|:------:|:-------:|
| Easy | 4 | 4 (Red, Green, Blue, Yellow) | 12 |
| Classic (default) | 4 | 6 (adds Magenta, Cyan) | 10 |
| Hard | 5 | 6 | 8 |

## What Exact is

[Exact](https://github.com/expo/exact) is Expo's all-platform app framework (pre-1.0, changes daily). You write a declarative **Contract** UI plus **TypeScript** or **Rust** for data. Each host draws real platform controls: DOM on the web, UIKit on iOS, AppKit on macOS, and so on. There is no npm package yet — an app uses a git checkout of `expo/exact` by path.

This project was scaffolded with `bun scripts/exact.mjs new` from Exact commit `6210764d` and developed as a Contract + TypeScript app.

## Why the engine is TypeScript

The original game logic lives in Rust (`Game::get_feedback`, difficulties, validation). Exact can also put data sources in Rust (`exact new --rust`) or host a GPU game world (`--game`). We did not use those.

The engine is small and already well specified. Porting it into `game.ts` keeps this a Contract + TypeScript app, which Exact can check and build for the web with a lighter toolchain than an app that embeds its own Rust crate. The two-pass scoring algorithm, palettes, attempt budgets, encouraging hints, and result lines match the original; `game.test.ts` ports the Rust unit tests.

Peg colors are part of the puzzle, so those hues are written in the UI. The rest of the presentation is left unsaid, so bars, type, and dark mode stay each platform's.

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
# logic tests (no Exact toolchain)
bun test game.test.ts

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
| `app.contract` | Screens: difficulty home, the board, win/lose |
| `app.ts` | Exact data sources (`startGame`, `scoreGuess`) |
| `game.ts` | Scoring, difficulties, seeded deals |
| `game.test.ts` | Unit tests ported from the Rust original |
| `app.test.contract` | UI tests for home, scoring, win, Easy/Hard |
| `app.json` | Name, bundle id, platforms |
| `exact.mjs` | App CLI (generated; `bun exact.mjs update` refreshes it) |

## License

MIT. Game design inspired by Mastermind (Mordecai Meirowitz, 1970) and the CipherMind terminal editions.
