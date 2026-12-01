import type { Answer, Sources } from './app.contract.d.ts';
import { scoreGuess, startGame } from './game.ts';

export const grants = '';

const sources: Sources = {
  startGame: ([mode, gameNo, seed]) => startGame(String(mode ?? ''), Number(gameNo) || 0, Number(seed) || 0),
  scoreGuess: ([secret, guess, attemptsSoFar, slots, maxAttempts]) =>
    scoreGuess(String(secret), String(guess), Number(attemptsSoFar) || 0, Number(slots) || 0, Number(maxAttempts) || 0),
};

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native);
