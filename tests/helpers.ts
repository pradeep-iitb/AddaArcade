import type { AnyGameModule, PlayerInfo } from '../src/core/types';
import { createRng, seedFromNumber } from '../src/core/rng';

export function players(n: number): PlayerInfo[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, avatar: '🙂', color: '#fff' }));
}

export function rngFor(seed: number) {
  return createRng(seedFromNumber(seed));
}

/**
 * Play a whole game with bots for every seat. Returns the final state. Throws if a bot proposes
 * an illegal move or the game doesn't finish in `maxSteps`.
 */
export function playOut<S>(game: AnyGameModule, state: S, maxSteps = 20000): S {
  let s = state;
  for (let i = 0; i < maxSteps; i++) {
    if (game.isOver(s)) return s;
    const actors = game.pendingActors(s);
    if (actors.length === 0) {
      const sched = game.scheduled?.(s);
      if (!sched) throw new Error('Game stalled: no actors and nothing scheduled');
      s = game.applyMove(s, sched.playerId, sched.move);
      continue;
    }
    const pid = actors[0];
    const mv = game.botMove!(s, pid);
    s = game.applyMove(s, pid, mv);
  }
  throw new Error('Game did not finish');
}
