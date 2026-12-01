import { describe, expect, it } from 'vitest';
import { poker, bestHand, compareHands, evaluate5, buildPots, uncalledRefund, splitPot, type PKState } from '../src/games/poker';
import { parseCard } from '../src/core/cards';
import { players, playOut, rngFor } from './helpers';

const cards = (s: string) => s.split(' ').map(parseCard);
const best = (s: string) => bestHand(cards(s));

describe('hand evaluator', () => {
  it('names every category', () => {
    expect(best('AS KS QS JS TS 2D 3C').name).toBe('Royal Flush');
    expect(best('9H 8H 7H 6H 5H AD AC').name).toBe('Straight Flush, Nine high');
    expect(best('7S 7H 7D 7C KD 2C 3C').name).toBe('Four of a Kind, Sevens');
    expect(best('KS KH KD 4C 4D 2C 3H').name).toBe('Full House, Kings over Fours');
    expect(best('AH 9H 7H 4H 2H KD QC').name).toBe('Flush, Ace high');
    expect(best('5D 6C 7H 8S 9D KD KC').name).toBe('Straight, Nine high');
    expect(best('AS 2D 3H 4C 5S KD QC').name).toBe('Straight, Five high');
    expect(best('QS QH QD 9C 2D 4H 7C').name).toBe('Three of a Kind, Queens');
    expect(best('JS JH 4D 4C AD 2H 7C').name).toBe('Two Pair, Jacks and Fours');
    expect(best('TS TH 4D 3C AD 2H 7C').name).toBe('Pair of Tens');
    expect(best('AS JH 9D 6C 4D 3H 2C').name).toBe('Ace High');
  });

  it('wheel is the lowest straight', () => {
    expect(compareHands(evaluate5(cards('AS 2D 3H 4C 5S')), evaluate5(cards('2S 3D 4H 5C 6S')))).toBeLessThan(0);
  });

  it('uses kickers to break ties', () => {
    const a = best('AS AH KD 7C 4D 2H 3C');
    const b = best('AD AC QD 7S 4H 2S 3D');
    expect(compareHands(a.value, b.value)).toBeGreaterThan(0);
    const c = best('KS KH 9D 9C AD 2H 3C');
    const d = best('KD KC 9S 9H QD 2S 3D');
    expect(compareHands(c.value, d.value)).toBeGreaterThan(0);
  });

  it('identifies exact ties (board plays)', () => {
    const board = 'AS KS QS JS TS';
    expect(compareHands(best(`${board} 2D 3C`).value, best(`${board} 4H 5H`).value)).toBe(0);
  });

  it('full house beats flush; flush beats straight', () => {
    expect(compareHands(best('2S 2H 2D 3C 3D 9H 8C').value, best('AH KH 9H 4H 2H 3D 5C').value)).toBeGreaterThan(0);
    expect(compareHands(best('AH KH 9H 4H 2H 3D 5C').value, best('5D 6C 7H 8S 9D KD KC').value)).toBeGreaterThan(0);
  });

  it('picks the best five of seven', () => {
    const h = best('2C 3C 4C 5C 9C 6D 6H');
    expect(h.name).toBe('Flush, Nine high');
    expect(h.cards).toHaveLength(5);
  });
});

describe('side pots', () => {
  it('builds main and side pots from all-in amounts', () => {
    // A all-in 100, B all-in 300, C calls 300
    const pots = buildPots({ A: 100, B: 300, C: 300 }, ['A', 'B', 'C']);
    expect(pots).toEqual([
      { amount: 300, eligible: ['A', 'B', 'C'] },
      { amount: 400, eligible: ['B', 'C'] },
    ]);
  });

  it('folded chips stay in the pot but folded players are not eligible', () => {
    const pots = buildPots({ A: 50, B: 200, C: 200, D: 120 }, ['A', 'B', 'C']);
    // D folded after putting in 120
    expect(pots[0]).toEqual({ amount: 200, eligible: ['A', 'B', 'C'] });
    expect(pots[1]).toEqual({ amount: 150 * 2 + 70, eligible: ['B', 'C'] });
    expect(pots.reduce((a, p) => a + p.amount, 0)).toBe(570);
  });

  it('three-way all-in makes three pots', () => {
    const pots = buildPots({ A: 50, B: 150, C: 400, D: 400 }, ['A', 'B', 'C', 'D']);
    expect(pots.map((p) => p.amount)).toEqual([200, 300, 500]);
    expect(pots.map((p) => p.eligible.length)).toEqual([4, 3, 2]);
  });

  it('refunds the uncalled part of the biggest bet', () => {
    expect(uncalledRefund({ A: 500, B: 200 })).toEqual({ player: 'A', amount: 300 });
    expect(uncalledRefund({ A: 200, B: 200 })).toBeNull();
  });

  it('splits odd chips by seat priority', () => {
    expect(splitPot(101, ['X', 'Y'])).toEqual({ X: 51, Y: 50 });
    expect(splitPot(100, ['X', 'Y', 'Z'])).toEqual({ X: 34, Y: 33, Z: 33 });
  });
});

function table(n: number, stacks?: number[]): PKState {
  const s = poker.setup(players(n), { ...poker.defaultOptions, rebuy: false }, rngFor(7));
  if (stacks) {
    // reset to a clean hand with custom stacks
    s.seats.forEach((x, i) => {
      x.stack = stacks[i];
    });
  }
  return s;
}

const total = (s: PKState) => s.seats.reduce((a, x) => a + x.stack + 0, 0);

describe('betting', () => {
  it('posts blinds and acts in order (3+ players)', () => {
    const s = table(4);
    const sb = s.seats[s.sbSeat];
    const bb = s.seats[s.bbSeat];
    expect(sb.bet).toBe(10);
    expect(bb.bet).toBe(20);
    // UTG is left of the big blind
    expect(s.toAct).toBe((s.bbSeat + 1) % 4);
  });

  it('heads-up: button posts the small blind and acts first preflop, last after', () => {
    let s = table(2);
    expect(s.sbSeat).toBe(s.button);
    expect(s.toAct).toBe(s.button);
    s = poker.applyMove(s, s.seats[s.toAct].id, { type: 'call' });
    s = poker.applyMove(s, s.seats[s.toAct].id, { type: 'check' });
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(s.bbSeat);
  });

  it('enforces the minimum raise', () => {
    let s = table(3);
    const p = s.seats[s.toAct].id;
    expect(() => poker.applyMove(s, p, { type: 'raise', to: 30 })).toThrow(/Minimum raise is 40/);
    s = poker.applyMove(s, p, { type: 'raise', to: 60 }); // raise of 40
    const q = s.seats[s.toAct].id;
    expect(() => poker.applyMove(s, q, { type: 'raise', to: 90 })).toThrow(/Minimum raise is 100/);
    s = poker.applyMove(s, q, { type: 'raise', to: 100 });
    expect(s.currentBet).toBe(100);
    expect(s.minRaise).toBe(40);
  });

  it('cannot check facing a bet; cannot act out of turn', () => {
    const s = table(3);
    const p = s.seats[s.toAct].id;
    expect(() => poker.applyMove(s, p, { type: 'check' })).toThrow();
    const other = s.seats[(s.toAct + 1) % 3].id;
    expect(() => poker.applyMove(s, other, { type: 'call' })).toThrow(/turn/);
  });

  it('everyone folding to a bet awards the pot without showdown', () => {
    let s = table(3);
    const startTotal = total(s) + s.seats.reduce((a, x) => a + x.bet, 0);
    const raiser = s.seats[s.toAct].id;
    s = poker.applyMove(s, raiser, { type: 'raise', to: 100 });
    s = poker.applyMove(s, s.seats[s.toAct].id, { type: 'fold' });
    s = poker.applyMove(s, s.seats[s.toAct].id, { type: 'fold' });
    expect(s.phase).toBe('showdown');
    expect(s.result?.pots[0].winners).toEqual([raiser]);
    expect(total(s)).toBe(startTotal);
  });

  it('short all-in does not reopen the betting', () => {
    let s = table(3);
    // seat order: make the BB short so their all-in raise is less than a full raise
    const utg = s.toAct;
    s = poker.applyMove(s, s.seats[utg].id, { type: 'raise', to: 100 }); // full raise of 80
    const next = s.toAct;
    s.seats[next].stack = 120 - s.seats[next].bet; // can go to 120 total: raise of 20 only
    s = poker.applyMove(s, s.seats[next].id, { type: 'allin' });
    expect(s.currentBet).toBe(120);
    // third player still has full options
    const third = s.toAct;
    s = poker.applyMove(s, s.seats[third].id, { type: 'call' });
    // back to the original raiser: may only call or fold
    expect(s.toAct).toBe(utg);
    const legal = poker.legalMoves(s, s.seats[utg].id).map((m) => m.type);
    expect(legal).toContain('call');
    expect(legal).not.toContain('raise');
    expect(() => poker.applyMove(s, s.seats[utg].id, { type: 'raise', to: 300 })).toThrow(/reopened/);
  });

  it('all-ins run out the board and pay side pots; chips are conserved', () => {
    let s = table(3, [100, 300, 600]);
    // fresh hand with custom stacks
    s = { ...s, phase: 'showdown' } as PKState;
    s = poker.applyMove(s, s.seats[0].id, { type: 'nextHand' });
    const chips = s.seats.reduce((a, x) => a + x.stack + x.bet, 0);
    for (let guard = 0; guard < 10 && s.phase === 'betting'; guard++) {
      const id = s.seats[s.toAct].id;
      const legal = poker.legalMoves(s, id).map((m) => m.type);
      s = poker.applyMove(s, id, legal.includes('allin') ? { type: 'allin' } : { type: 'call' });
    }
    expect(s.phase === 'showdown' || s.phase === 'gameOver').toBe(true);
    expect(s.board).toHaveLength(5);
    expect(s.seats.reduce((a, x) => a + x.stack, 0)).toBe(chips);
    expect(s.result!.pots.length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(s.result!.revealed)).toHaveLength(3);
  });

  it('views hide other hole cards until showdown', () => {
    const s = table(4);
    const v = poker.viewFor(s, 'p1');
    expect(v.seats.find((x) => x.id === 'p1')?.cards).toHaveLength(2);
    for (const seat of v.seats.filter((x) => x.id !== 'p1')) expect(seat.cards).toBeNull();
    expect('deck' in v).toBe(false);
  });

  it('bots can play a full freezeout without losing chips', () => {
    for (const n of [2, 5, 9]) {
      const s = poker.setup(players(n), { ...poker.defaultOptions, rebuy: false, blindIncrease: 5 }, rngFor(n * 13));
      const start = n * 1000;
      const end = playOut(poker, s, 200000);
      expect(end.seats.reduce((a, x) => a + x.stack, 0)).toBe(start);
      expect(poker.isOver(end)?.winners).toHaveLength(1);
    }
  });
});
