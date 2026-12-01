import { describe, expect, it } from 'vitest';
import { colorClash, noMercy, classicDeck, noMercyDeck, type CCCard, type CCState } from '../src/games/colorclash';
import { players, playOut, rngFor } from './helpers';

let nextId = 1000;
const c = (color: CCCard['color'], kind: CCCard['kind'], n?: number): CCCard => ({ id: nextId++, color, kind, n });

function fresh(n = 3, opts: Partial<CCState['opts']> = {}, variant: 'classic' | 'nomercy' = 'classic'): CCState {
  const game = variant === 'classic' ? colorClash : noMercy;
  const s = game.setup(players(n), { ...game.defaultOptions, ...opts }, rngFor(42));
  s.turn = 0;
  s.dir = 1;
  return s;
}

/** Put a specific top card on the pile and specific hands. */
function arrange(s: CCState, topCard: CCCard, hands: Record<string, CCCard[]>): CCState {
  s.discard = [topCard];
  s.color = topCard.color === 'w' ? 'r' : topCard.color;
  for (const [p, h] of Object.entries(hands)) s.hands[p] = h;
  return s;
}

describe('Color Clash deck', () => {
  it('has 108 cards with the right composition', () => {
    const d = classicDeck();
    expect(d).toHaveLength(108);
    expect(new Set(d.map((x) => x.id)).size).toBe(108);
    for (const color of ['r', 'y', 'g', 'b'] as const) {
      const cc = d.filter((x) => x.color === color);
      expect(cc).toHaveLength(25);
      expect(cc.filter((x) => x.kind === 'num' && x.n === 0)).toHaveLength(1);
      for (let n = 1; n <= 9; n++) expect(cc.filter((x) => x.kind === 'num' && x.n === n)).toHaveLength(2);
      for (const k of ['skip', 'rev', 'd2'] as const) expect(cc.filter((x) => x.kind === k)).toHaveLength(2);
    }
    expect(d.filter((x) => x.kind === 'wild')).toHaveLength(4);
    expect(d.filter((x) => x.kind === 'wd4')).toHaveLength(4);
  });

  it('deals 7 each and starts on a number card', () => {
    const s = colorClash.setup(players(4), colorClash.defaultOptions, rngFor(1));
    for (const p of s.players) expect(s.hands[p]).toHaveLength(7);
    expect(s.discard[0].kind).toBe('num');
    expect(s.draw.length + s.discard.length + 28).toBe(108);
  });
});

describe('Color Clash play', () => {
  it('allows matching color, number or symbol and rejects others', () => {
    const s = arrange(fresh(), c('r', 'num', 5), {
      p1: [c('r', 'num', 9), c('b', 'num', 5), c('g', 'num', 2), c('w', 'wild'), c('g', 'skip')],
    });
    const ids = s.hands.p1.map((x) => x.id);
    const view = colorClash.viewFor(s, 'p1');
    expect(view.playable).toEqual([ids[0], ids[1], ids[3]]);
    expect(() => colorClash.applyMove(s, 'p1', { type: 'play', cardId: ids[2] })).toThrow(/match/);
    expect(() => colorClash.applyMove(s, 'p2', { type: 'play', cardId: ids[0] })).toThrow();
  });

  it('wild requires a color and sets it', () => {
    const w = c('w', 'wild');
    const s = arrange(fresh(), c('r', 'num', 5), { p1: [w, c('y', 'num', 1)] });
    expect(() => colorClash.applyMove(s, 'p1', { type: 'play', cardId: w.id })).toThrow(/color/);
    const s2 = colorClash.applyMove(s, 'p1', { type: 'play', cardId: w.id, color: 'b' });
    expect(s2.color).toBe('b');
    expect(s2.turn).toBe(1);
  });

  it('skip skips the next player; reverse flips direction; reverse acts as skip with 2 players', () => {
    const sk = c('r', 'skip');
    let s = arrange(fresh(3), c('r', 'num', 5), { p1: [sk, c('y', 'num', 1)] });
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: sk.id });
    expect(s.players[s.turn]).toBe('p3');

    const rv = c('r', 'rev');
    s = arrange(fresh(3), c('r', 'num', 5), { p1: [rv, c('y', 'num', 1)] });
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: rv.id });
    expect(s.dir).toBe(-1);
    expect(s.players[s.turn]).toBe('p3');

    const rv2 = c('r', 'rev');
    s = arrange(fresh(2), c('r', 'num', 5), { p1: [rv2, c('y', 'num', 1)] });
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: rv2.id });
    expect(s.players[s.turn]).toBe('p1');
  });

  it('+2 makes the next player draw 2 and lose their turn (no stacking)', () => {
    const d2 = c('r', 'd2');
    let s = arrange(fresh(3), c('r', 'num', 5), { p1: [d2, c('y', 'num', 1)] });
    const before = s.hands.p2.length;
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: d2.id });
    expect(s.hands.p2.length).toBe(before + 2);
    expect(s.players[s.turn]).toBe('p3');
  });

  it('wild +4 makes the next player draw 4', () => {
    const w4 = c('w', 'wd4');
    let s = arrange(fresh(3), c('r', 'num', 5), { p1: [w4, c('y', 'num', 1)] });
    const before = s.hands.p2.length;
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: w4.id, color: 'g' });
    expect(s.hands.p2.length).toBe(before + 4);
    expect(s.color).toBe('g');
    expect(s.players[s.turn]).toBe('p3');
  });

  it('stacking: +2 on +2 accumulates; +2 cannot go on +4; taking the stack draws the total', () => {
    const a = c('r', 'd2');
    const b = c('b', 'd2');
    let s = arrange(fresh(3, { stacking: true }), c('r', 'num', 5), {
      p1: [a, c('y', 'num', 1)],
      p2: [b, c('y', 'num', 2)],
      p3: [c('g', 'd2'), c('y', 'num', 3)],
    });
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: a.id });
    expect(s.pending).toBe(2);
    expect(s.players[s.turn]).toBe('p2');
    s = colorClash.applyMove(s, 'p2', { type: 'play', cardId: b.id });
    expect(s.pending).toBe(4);
    const before = s.hands.p3.length;
    s = colorClash.applyMove(s, 'p3', { type: 'draw' });
    expect(s.hands.p3.length).toBe(before + 4);
    expect(s.pending).toBe(0);
    expect(s.players[s.turn]).toBe('p1');

    const w4 = c('w', 'wd4');
    const d2 = c('r', 'd2');
    let t = arrange(fresh(3, { stacking: true }), c('r', 'num', 5), { p1: [w4, c('y', 'num', 1)], p2: [d2, c('r', 'num', 1)] });
    t = colorClash.applyMove(t, 'p1', { type: 'play', cardId: w4.id, color: 'r' });
    expect(() => colorClash.applyMove(t, 'p2', { type: 'play', cardId: d2.id })).toThrow();
  });

  it('draws one, and the drawn card may be played; otherwise pass', () => {
    let s = arrange(fresh(3), c('r', 'num', 5), { p1: [c('y', 'num', 1)] });
    const playable = c('r', 'num', 8);
    s.draw.push(playable);
    s = colorClash.applyMove(s, 'p1', { type: 'draw' });
    expect(s.drawn).toBe(playable.id);
    expect(s.players[s.turn]).toBe('p1');
    const passed = colorClash.applyMove(s, 'p1', { type: 'pass' });
    expect(passed.players[passed.turn]).toBe('p2');
    const played = colorClash.applyMove(s, 'p1', { type: 'play', cardId: playable.id });
    expect(played.discard.at(-1)?.id).toBe(playable.id);
  });

  it('draw-until-playable keeps drawing', () => {
    let s = arrange(fresh(3, { drawUntilPlayable: true }), c('r', 'num', 5), { p1: [c('y', 'num', 1)] });
    s.draw.push(c('r', 'num', 2), c('g', 'num', 3), c('b', 'num', 4)); // popped from the end
    s = colorClash.applyMove(s, 'p1', { type: 'draw' });
    expect(s.hands.p1).toHaveLength(4);
    expect(s.drawn).not.toBeNull();
  });

  it('reshuffles the discard pile into the draw pile when empty', () => {
    let s = arrange(fresh(3), c('r', 'num', 5), { p1: [c('y', 'num', 1)] });
    s.discard = [c('g', 'num', 1), c('g', 'num', 2), c('b', 'num', 3), c('r', 'num', 5)];
    s.draw = [];
    s = colorClash.applyMove(s, 'p1', { type: 'draw' });
    expect(s.discard).toHaveLength(1);
    expect(s.discard[0].n).toBe(5);
    expect(s.hands.p1.length + s.draw.length).toBe(1 + 3);
  });

  it('last card: forgetting lets others catch you for +2; calling it protects you', () => {
    const a = c('r', 'num', 3);
    let s = arrange(fresh(3), c('r', 'num', 5), { p1: [a, c('y', 'num', 1)] });
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: a.id });
    expect(s.unsafe).toBe('p1');
    expect(colorClash.viewFor(s, 'p2').canCatch).toBe(true);
    const caught = colorClash.applyMove(s, 'p3', { type: 'catch', target: 'p1' });
    expect(caught.hands.p1).toHaveLength(3);
    expect(caught.unsafe).toBeNull();

    const b = c('r', 'num', 3);
    let t = arrange(fresh(3), c('r', 'num', 5), { p1: [b, c('y', 'num', 1)] });
    t = colorClash.applyMove(t, 'p1', { type: 'declare' });
    t = colorClash.applyMove(t, 'p1', { type: 'play', cardId: b.id });
    expect(t.unsafe).toBeNull();
    expect(() => colorClash.applyMove(t, 'p2', { type: 'catch', target: 'p1' })).toThrow();
  });

  it('catch window closes once the next player acts', () => {
    const a = c('r', 'num', 3);
    let s = arrange(fresh(3), c('r', 'num', 5), { p1: [a, c('y', 'num', 1)], p2: [c('r', 'num', 7), c('g', 'num', 1), c('g', 'num', 2)] });
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: a.id });
    s = colorClash.applyMove(s, 'p2', { type: 'play', cardId: s.hands.p2[0].id });
    expect(s.unsafe).toBeNull();
  });

  it('7-0 rule: 7 swaps with a chosen player, 0 rotates hands', () => {
    const seven = c('r', 'num', 7);
    const p3hand = [c('g', 'num', 1)];
    let s = arrange(fresh(3, { sevenZero: true }), c('r', 'num', 5), {
      p1: [seven, c('y', 'num', 1), c('y', 'num', 2)],
      p3: p3hand,
    });
    expect(() => colorClash.applyMove(s, 'p1', { type: 'play', cardId: seven.id })).toThrow(/swap/);
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: seven.id, target: 'p3' });
    expect(s.hands.p1.map((x) => x.id)).toEqual(p3hand.map((x) => x.id));
    expect(s.hands.p3).toHaveLength(2);

    const zero = c('r', 'num', 0);
    const h2 = [c('b', 'num', 1)];
    const h3 = [c('b', 'num', 2), c('b', 'num', 3)];
    let t = arrange(fresh(3, { sevenZero: true }), c('r', 'num', 5), { p1: [zero, c('y', 'num', 9)], p2: h2, p3: h3 });
    t = colorClash.applyMove(t, 'p1', { type: 'play', cardId: zero.id });
    // hands move one seat in the play direction
    expect(t.hands.p2.map((x) => x.n)).toEqual([9]);
    expect(t.hands.p3.map((x) => x.id)).toEqual(h2.map((x) => x.id));
    expect(t.hands.p1.map((x) => x.id)).toEqual(h3.map((x) => x.id));
  });

  it('jump-in lets an identical card be played out of turn', () => {
    const top = c('r', 'num', 5);
    const twin = c('r', 'num', 5);
    let s = arrange(fresh(3, { jumpIn: true }), top, { p3: [twin, c('g', 'num', 1)] });
    expect(colorClash.viewFor(s, 'p3').playable).toContain(twin.id);
    s = colorClash.applyMove(s, 'p3', { type: 'play', cardId: twin.id });
    expect(s.players[s.turn]).toBe('p1'); // turn continues after the jumper
  });

  it('going out wins the round; points mode scores the other hands', () => {
    const last = c('r', 'num', 1);
    let s = arrange(fresh(2, { target: 500 }), c('r', 'num', 5), {
      p1: [last],
      p2: [c('w', 'wild'), c('r', 'skip'), c('g', 'num', 7)],
    });
    s.declared.p1 = true;
    s = colorClash.applyMove(s, 'p1', { type: 'play', cardId: last.id });
    expect(s.roundWinner).toBe('p1');
    expect(s.points.p1).toBe(50 + 20 + 7);
    expect(colorClash.isOver(s)).toBeNull();
    const sched = colorClash.scheduled!(s);
    expect(sched?.move).toEqual({ type: 'nextRound' });
    s = colorClash.applyMove(s, 'p2', { type: 'nextRound' });
    expect(s.round).toBe(2);
    expect(s.hands.p1).toHaveLength(7);
  });

  it('never leaks other hands in a player view', () => {
    const s = fresh(4);
    const v = colorClash.viewFor(s, 'p2');
    expect(v.hand).toEqual(s.hands.p2);
    expect('hands' in v).toBe(false);
    expect('draw' in v).toBe(false);
    expect('rng' in v).toBe(false);
    // other players are exposed only as counts
    for (const p of v.players) expect(Object.keys(p).sort()).toEqual(['cards', 'declared', 'id', 'out']);
    // no card id from another hand appears anywhere in the view
    const seen = new Set<number>();
    JSON.stringify(v, (k, val) => {
      if (k === 'id' && typeof val === 'number') seen.add(val);
      return val;
    });
    for (const card of [...s.hands.p1, ...s.hands.p3, ...s.draw]) expect(seen.has(card.id)).toBe(false);
  });

  it('bots can finish full games for 2–10 players', () => {
    for (const n of [2, 4, 7, 10]) {
      const s = colorClash.setup(players(n), { ...colorClash.defaultOptions, stacking: true, sevenZero: true }, rngFor(n));
      const end = playOut(colorClash, s);
      expect(colorClash.isOver(end)?.winners).toHaveLength(1);
    }
  });
});

describe('No Mercy', () => {
  it('has the 168-card deck', () => {
    const d = noMercyDeck();
    expect(d).toHaveLength(168);
    for (const color of ['r', 'y', 'g', 'b'] as const) {
      const cc = d.filter((x) => x.color === color);
      expect(cc).toHaveLength(36);
      for (let n = 0; n <= 9; n++) expect(cc.filter((x) => x.kind === 'num' && x.n === n)).toHaveLength(2);
      expect(cc.filter((x) => x.kind === 'skip')).toHaveLength(3);
      expect(cc.filter((x) => x.kind === 'skipAll')).toHaveLength(2);
      expect(cc.filter((x) => x.kind === 'discardAll')).toHaveLength(3);
      expect(cc.filter((x) => x.kind === 'd4')).toHaveLength(2);
    }
    expect(d.filter((x) => x.kind === 'wrd4')).toHaveLength(8);
    expect(d.filter((x) => x.kind === 'wd6')).toHaveLength(4);
    expect(d.filter((x) => x.kind === 'wd10')).toHaveLength(4);
    expect(d.filter((x) => x.kind === 'roulette')).toHaveLength(8);
  });

  it('stacks only with equal or higher draw values', () => {
    const d4 = c('r', 'd4');
    const d2 = c('r', 'd2');
    const w6 = c('w', 'wd6');
    let s = arrange(fresh(3, {}, 'nomercy'), c('r', 'num', 5), {
      p1: [d4, c('y', 'num', 1)],
      p2: [d2, w6, c('g', 'num', 1)],
      p3: [c('g', 'num', 3), c('y', 'num', 3)],
    });
    s = noMercy.applyMove(s, 'p1', { type: 'play', cardId: d4.id });
    expect(s.pending).toBe(4);
    expect(() => noMercy.applyMove(s, 'p2', { type: 'play', cardId: d2.id })).toThrow();
    s = noMercy.applyMove(s, 'p2', { type: 'play', cardId: w6.id, color: 'g' });
    expect(s.pending).toBe(10);
    const before = s.hands.p3.length;
    s = noMercy.applyMove(s, 'p3', { type: 'draw' });
    expect(s.hands.p3.length).toBe(before + 10);
  });

  it('skip everyone gives the same player another turn', () => {
    const sa = c('r', 'skipAll');
    let s = arrange(fresh(4, {}, 'nomercy'), c('r', 'num', 5), { p1: [sa, c('y', 'num', 1)] });
    s = noMercy.applyMove(s, 'p1', { type: 'play', cardId: sa.id });
    expect(s.players[s.turn]).toBe('p1');
  });

  it('discard all dumps every card of that color', () => {
    const da = c('b', 'discardAll');
    let s = arrange(fresh(3, {}, 'nomercy'), c('b', 'num', 5), {
      p1: [da, c('b', 'num', 1), c('b', 'skip'), c('y', 'num', 1)],
    });
    s = noMercy.applyMove(s, 'p1', { type: 'play', cardId: da.id });
    expect(s.hands.p1.map((x) => x.color)).toEqual(['y']);
    expect(s.discard.at(-1)?.id).toBe(da.id);
  });

  it('wild reverse +4 reverses then hits the new next player', () => {
    const wr = c('w', 'wrd4');
    let s = arrange(fresh(3, {}, 'nomercy'), c('r', 'num', 5), { p1: [wr, c('y', 'num', 1)] });
    s = noMercy.applyMove(s, 'p1', { type: 'play', cardId: wr.id, color: 'y' });
    expect(s.dir).toBe(-1);
    expect(s.players[s.turn]).toBe('p3');
    expect(s.pending).toBe(4);
  });

  it('color roulette makes the next player flip until the chosen color', () => {
    const ro = c('w', 'roulette');
    let s = arrange(fresh(3, {}, 'nomercy'), c('r', 'num', 5), { p1: [ro, c('y', 'num', 1)], p2: [c('g', 'num', 1)] });
    s.draw.push(c('b', 'num', 9), c('r', 'num', 1), c('y', 'num', 2), c('g', 'num', 3)); // pops g, y, r
    s = noMercy.applyMove(s, 'p1', { type: 'play', cardId: ro.id, color: 'r' });
    expect(s.hands.p2).toHaveLength(4); // 1 + g, y, r
    expect(s.players[s.turn]).toBe('p3');
  });

  it('mercy rule eliminates at 25 cards; last player standing wins', () => {
    const many = Array.from({ length: 24 }, (_, i) => c('g', 'num', i % 9));
    let s = arrange(fresh(2, {}, 'nomercy'), c('r', 'num', 5), { p1: many, p2: [c('y', 'num', 1), c('y', 'num', 2)] });
    s.draw.push(c('b', 'num', 1));
    s = noMercy.applyMove(s, 'p1', { type: 'draw' });
    expect(s.out).toContain('p1');
    expect(noMercy.isOver(s)?.winners).toEqual(['p2']);
  });

  it('draws until playable', () => {
    let s = arrange(fresh(3, {}, 'nomercy'), c('r', 'num', 5), { p1: [c('y', 'num', 1)] });
    s.draw.push(c('r', 'num', 2), c('g', 'num', 3), c('b', 'num', 4));
    s = noMercy.applyMove(s, 'p1', { type: 'draw' });
    expect(s.hands.p1).toHaveLength(4);
    expect(s.drawn).not.toBeNull();
  });

  it('bots finish full games', () => {
    for (const n of [2, 3, 6, 10]) {
      const s = noMercy.setup(players(n), noMercy.defaultOptions, rngFor(100 + n));
      const end = playOut(noMercy, s);
      expect(noMercy.isOver(end)?.winners).toHaveLength(1);
    }
  });
});
