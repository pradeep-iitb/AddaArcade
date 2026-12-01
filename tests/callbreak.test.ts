import { describe, expect, it } from 'vitest';
import { callbreak, legalCards, roundScore, trickWinner, botBid, type CBState, type TrickPlay } from '../src/games/callbreak';
import { parseCard } from '../src/core/cards';
import { players, playOut, rngFor } from './helpers';

const cards = (...ids: string[]) => ids.map(parseCard);
const trick = (...plays: [string, string][]): TrickPlay[] => plays.map(([player, id]) => ({ player, card: parseCard(id) }));
const ids = (cs: { id: string }[]) => cs.map((c) => c.id).sort();

describe('Callbreak setup', () => {
  it('deals 13 cards to each of 4 players from one 52-card deck', () => {
    const s = callbreak.setup(players(4), callbreak.defaultOptions, rngFor(3));
    const all = s.players.flatMap((p) => s.hands[p].map((c) => c.id));
    expect(all).toHaveLength(52);
    expect(new Set(all).size).toBe(52);
    for (const p of s.players) expect(s.hands[p]).toHaveLength(13);
    expect(s.phase).toBe('bidding');
  });

  it('refuses anything other than 4 players', () => {
    expect(() => callbreak.setup(players(3), callbreak.defaultOptions, rngFor(1))).toThrow();
  });
});

describe('Callbreak follow rules', () => {
  it('must follow suit and beat the highest card if possible', () => {
    const hand = cards('2H', '9H', 'KH', 'AS', '3C');
    const t = trick(['a', '8H'], ['b', 'TH']);
    expect(ids(legalCards(hand, t))).toEqual(['KH']);
  });

  it('must follow suit with any card when unable to beat', () => {
    const hand = cards('2H', '9H', 'AS');
    const t = trick(['a', 'QH'], ['b', 'KH']);
    expect(ids(legalCards(hand, t))).toEqual(['2H', '9H']);
  });

  it('once the trick is trumped, following suit does not need to beat', () => {
    const hand = cards('2H', 'AH', 'KS');
    const t = trick(['a', '8H'], ['b', '3S']);
    expect(ids(legalCards(hand, t))).toEqual(['2H', 'AH']);
  });

  it('void in led suit: must trump', () => {
    const hand = cards('2S', 'QS', '5D', '9C');
    const t = trick(['a', '8H'], ['b', 'TH']);
    expect(ids(legalCards(hand, t))).toEqual(['2S', 'QS']);
  });

  it('void and already trumped: must overtrump if possible', () => {
    const hand = cards('2S', 'QS', '5D');
    const t = trick(['a', '8H'], ['b', '9S']);
    expect(ids(legalCards(hand, t))).toEqual(['QS']);
  });

  it('void, already trumped and unable to overtrump: any card', () => {
    const hand = cards('2S', '5D', '9C');
    const t = trick(['a', '8H'], ['b', 'KS']);
    expect(ids(legalCards(hand, t))).toEqual(['2S', '5D', '9C']);
  });

  it('void with no spades: discard anything', () => {
    const hand = cards('5D', '9C');
    const t = trick(['a', '8H']);
    expect(ids(legalCards(hand, t))).toEqual(['5D', '9C']);
  });

  it('spades led: follow and beat', () => {
    const hand = cards('4S', 'JS', 'AH');
    const t = trick(['a', '9S']);
    expect(ids(legalCards(hand, t))).toEqual(['JS']);
  });

  it('trick winner: highest trump, else highest of led suit', () => {
    expect(trickWinner(trick(['a', '8H'], ['b', 'AH'], ['c', '2S'], ['d', 'KD'])).player).toBe('c');
    expect(trickWinner(trick(['a', '8H'], ['b', 'AD'], ['c', 'TH'], ['d', '3H'])).player).toBe('c');
    expect(trickWinner(trick(['a', '8H'], ['b', '2S'], ['c', 'TS'], ['d', '3S'])).player).toBe('c');
  });
});

describe('Callbreak scoring', () => {
  it('meeting a bid scores bid plus 0.1 per extra trick; missing loses the bid', () => {
    expect(roundScore(3, 3)).toBe(3);
    expect(roundScore(3, 5)).toBe(3.2);
    expect(roundScore(4, 3)).toBe(-4);
    expect(roundScore(1, 0)).toBe(-1);
  });

  it('rejects illegal plays with a reason', () => {
    const s: CBState = callbreak.setup(players(4), callbreak.defaultOptions, rngFor(9));
    let st = s;
    for (let i = 0; i < 4; i++) st = callbreak.applyMove(st, st.players[st.turn], { type: 'bid', bid: 2 });
    expect(st.phase).toBe('playing');
    const leader = st.players[st.turn];
    st.hands[leader] = cards('8H', '2C');
    const next = st.players[(st.turn + 1) % 4];
    st.hands[next] = cards('3H', 'KH', 'AS');
    st = callbreak.applyMove(st, leader, { type: 'play', cardId: '8H' });
    expect(() => callbreak.applyMove(st, next, { type: 'play', cardId: 'AS' })).toThrow(/follow suit/);
    expect(() => callbreak.applyMove(st, next, { type: 'play', cardId: '3H' })).toThrow(/higher/);
  });

  it('bids must be between 1 and the max', () => {
    const s = callbreak.setup(players(4), callbreak.defaultOptions, rngFor(9));
    const p = s.players[s.turn];
    expect(() => callbreak.applyMove(s, p, { type: 'bid', bid: 0 })).toThrow();
    expect(() => callbreak.applyMove(s, p, { type: 'bid', bid: 9 })).toThrow();
  });

  it('a bot game runs the configured rounds with a consistent score table', () => {
    const s = callbreak.setup(players(4), { rounds: 3, maxBid: 8 }, rngFor(21));
    const end = playOut(callbreak, s);
    expect(end.history).toHaveLength(3);
    for (const p of end.players) {
      const sum = Math.round(end.history.reduce((a, r) => a + r[p], 0) * 10) / 10;
      expect(sum).toBe(end.totals[p]);
    }
    expect(callbreak.isOver(end)?.winners.length).toBeGreaterThan(0);
  });

  it('bot bids are sensible', () => {
    expect(botBid(cards('AS', 'KS', 'QS', 'JS', 'TS', 'AH', 'AD', 'AC', 'KH', '2D', '3D', '4C', '5C'), 8)).toBeGreaterThanOrEqual(6);
    expect(botBid(cards('2S', '3H', '4H', '5H', '6D', '7D', '8D', '2C', '3C', '4C', '5C', '6C', '7H'), 8)).toBe(1);
  });

  it('views never show other hands', () => {
    const s = callbreak.setup(players(4), callbreak.defaultOptions, rngFor(5));
    const v = callbreak.viewFor(s, 'p1');
    expect(v.hand).toHaveLength(13);
    expect(v.handCounts.p2).toBe(13);
    expect(JSON.stringify(v)).not.toContain(s.hands.p2[0].id + '"');
  });
});
