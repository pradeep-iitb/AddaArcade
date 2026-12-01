import { describe, expect, it } from 'vitest';
import { ludo, absSquare, SAFE_SQUARES, BASE, HOME, type LudoState } from '../src/games/ludo';
import { restoreRng, seedFromNumber } from '../src/core/rng';
import { players, playOut, rngFor } from './helpers';

function game(n = 2): LudoState {
  const s = ludo.setup(players(n), ludo.defaultOptions, rngFor(11));
  s.turn = 0;
  return s;
}

/** Find an RNG state whose next roll is `d` so tests can force dice. */
function rigDice(s: LudoState, d: number): void {
  for (let seed = 1; seed < 10000; seed++) {
    const st = seedFromNumber(seed);
    if (restoreRng(st).int(6) + 1 === d) {
      s.rng = st;
      return;
    }
  }
  throw new Error('no seed');
}

function rollAs(s: LudoState, d: number): LudoState {
  rigDice(s, d);
  return ludo.applyMove(s, s.players[s.turn], { type: 'roll' });
}

describe('Ludo', () => {
  it('starts with all tokens in base', () => {
    const s = game(4);
    for (const p of s.players) expect(s.tokens[p]).toEqual([BASE, BASE, BASE, BASE]);
    expect(Object.values(s.colors)).toEqual(['red', 'green', 'yellow', 'blue']);
  });

  it('needs a 6 to leave base', () => {
    let s = game();
    s = rollAs(s, 4);
    expect(s.players[s.turn]).toBe('p2'); // no move possible, turn passes
    s.turn = 0;
    s = rollAs(s, 6);
    expect(s.phase).toBe('move');
    expect(() => ludo.applyMove({ ...s, dice: 5 }, 'p1', { type: 'move', token: 0 })).toThrow(/6/);
    s = ludo.applyMove(s, 'p1', { type: 'move', token: 0 });
    expect(s.tokens.p1[0]).toBe(0);
    // a 6 gives another roll
    expect(s.players[s.turn]).toBe('p1');
    expect(s.phase).toBe('roll');
  });

  it('three 6s in a row forfeits the turn', () => {
    let s = game();
    s.tokens.p1 = [10, BASE, BASE, BASE];
    s = rollAs(s, 6);
    s = ludo.applyMove(s, 'p1', { type: 'move', token: 0 });
    s = rollAs(s, 6);
    s = ludo.applyMove(s, 'p1', { type: 'move', token: 0 });
    s = rollAs(s, 6);
    expect(s.players[s.turn]).toBe('p2');
    expect(s.tokens.p1[0]).toBe(22);
  });

  it('landing on an opponent sends them home and grants an extra turn', () => {
    let s = game();
    // p1 is red (start 0), p2 is yellow (start 26)
    s.tokens.p1 = [3, BASE, BASE, BASE];
    // yellow token at absolute square 5 => progress (5 - 26 + 52) % 52 = 31
    s.tokens.p2 = [31, BASE, BASE, BASE];
    expect(absSquare('yellow', 31)).toBe(5);
    s = rollAs(s, 2);
    s = ludo.applyMove(s, 'p1', { type: 'move', token: 0 });
    expect(s.tokens.p2[0]).toBe(BASE);
    expect(s.players[s.turn]).toBe('p1');
    expect(s.lastMove?.captured).toHaveLength(1);
  });

  it('no captures on safe squares (starts and stars)', () => {
    let s = game();
    expect(SAFE_SQUARES).toContain(8);
    s.tokens.p1 = [5, BASE, BASE, BASE];
    s.tokens.p2 = [34, BASE, BASE, BASE]; // yellow progress 34 => abs 8 (a star)
    expect(absSquare('yellow', 34)).toBe(8);
    s = rollAs(s, 3);
    s = ludo.applyMove(s, 'p1', { type: 'move', token: 0 });
    expect(s.tokens.p2[0]).toBe(34);
    expect(s.players[s.turn]).toBe('p2');
  });

  it('needs an exact roll to reach home; reaching home grants an extra turn', () => {
    let s = game();
    s.tokens.p1 = [53, HOME, HOME, HOME - 1];
    s = rollAs(s, 5);
    // 53 + 5 = 58 > 56 not allowed; 55 + 5 > 56 not allowed -> no moves -> turn passes
    expect(s.players[s.turn]).toBe('p2');
    s.turn = 0;
    s = rollAs(s, 3);
    s = ludo.applyMove(s, 'p1', { type: 'move', token: 0 });
    expect(s.tokens.p1[0]).toBe(HOME);
    expect(s.players[s.turn]).toBe('p1');
  });

  it('home lane squares are off the shared track (cannot be captured)', () => {
    expect(absSquare('red', 51)).toBeNull();
    expect(absSquare('red', 50)).toBe(50);
    expect(absSquare('green', 50)).toBe(11);
  });

  it('getting all four home wins', () => {
    let s = game();
    s.tokens.p1 = [HOME, HOME, HOME, 52];
    s = rollAs(s, 4);
    s = ludo.applyMove(s, 'p1', { type: 'move', token: 3 });
    expect(ludo.isOver(s)?.winners).toEqual(['p1']);
  });

  it('auto-moves when only one move is legal, and the turn timer schedules auto-play', () => {
    let s = game();
    s.tokens.p1 = [10, BASE, BASE, BASE];
    s = rollAs(s, 3);
    const sched = ludo.scheduled!(s);
    expect(sched?.move).toEqual({ type: 'move', token: 0 });
    const t = ludo.setup(players(2), { turnTimer: 15 }, rngFor(2));
    const timer = ludo.scheduled!(t);
    expect(timer?.delayMs).toBe(15000);
    expect(timer?.move).toEqual({ type: 'roll' });
  });

  it('bots finish games for 2, 3 and 4 players', () => {
    for (const n of [2, 3, 4]) {
      const s = ludo.setup(players(n), ludo.defaultOptions, rngFor(n * 5));
      const end = playOut(ludo, s, 50000);
      expect(ludo.isOver(end)?.winners).toHaveLength(1);
    }
  });
});
