import type { GameModule, PlayerInfo, ScheduledMove } from '../../core/types';
import { illegal } from '../../core/types';
import type { RNG, RngState } from '../../core/rng';
import { withRng } from '../../core/rng';
import { clone, pushEvent, type GameEvent } from '../../core/events';
import { standardDeck, sortHand, rankLabel, type PlayingCard, type Suit } from '../../core/cards';

export const TRUMP: Suit = 'S';

export interface CBOptions {
  rounds: number;
  maxBid: number;
}

export type CBMove = { type: 'bid'; bid: number } | { type: 'play'; cardId: string } | { type: 'nextRound' };

export interface TrickPlay {
  player: string;
  card: PlayingCard;
}

export interface CBState {
  opts: CBOptions;
  players: string[]; // exactly 4, seat order (clockwise)
  names: Record<string, string>;
  hands: Record<string, PlayingCard[]>;
  phase: 'bidding' | 'playing' | 'roundOver' | 'gameOver';
  round: number;
  dealer: number;
  turn: number;
  bids: Record<string, number | null>;
  tricksWon: Record<string, number>;
  trick: TrickPlay[];
  lastTrick: { plays: TrickPlay[]; winner: string } | null;
  leader: number;
  /** Cards already played this round (for bots and the UI). */
  played: string[];
  /** Score per round per player. */
  history: Record<string, number>[];
  totals: Record<string, number>;
  events: GameEvent[];
  eventSeq: number;
  rng: RngState;
}

export interface CBView {
  opts: CBOptions;
  me: string;
  players: string[];
  phase: CBState['phase'];
  round: number;
  dealer: string;
  turn: string | null;
  hand: PlayingCard[];
  handCounts: Record<string, number>;
  bids: Record<string, number | null>;
  tricksWon: Record<string, number>;
  trick: TrickPlay[];
  lastTrick: CBState['lastTrick'];
  legalCards: string[];
  canBid: boolean;
  history: Record<string, number>[];
  totals: Record<string, number>;
  events: GameEvent[];
}

// ---------------------------------------------------------------- rules

/** Current winning play of a (possibly partial) trick. */
export function trickWinner(trick: TrickPlay[]): TrickPlay {
  const led = trick[0].card.suit;
  let best = trick[0];
  for (const p of trick.slice(1)) {
    const b = best.card;
    const c = p.card;
    if (c.suit === b.suit) {
      if (c.rank > b.rank) best = p;
    } else if (c.suit === TRUMP && b.suit !== TRUMP) {
      best = p;
    } else if (c.suit === led && b.suit !== TRUMP && b.suit !== led) {
      best = p;
    }
  }
  return best;
}

/**
 * Callbreak follow rules:
 *  - follow the led suit if you can, and beat the highest card of that suit if you can
 *    (unless the trick is already trumped, then any card of the led suit);
 *  - if void, trump if you can, overtrumping an existing trump when possible; if you can't
 *    overtrump an existing trump, any card;
 *  - otherwise, any card.
 */
export function legalCards(hand: PlayingCard[], trick: TrickPlay[]): PlayingCard[] {
  if (trick.length === 0) return hand;
  const led = trick[0].card.suit;
  const winning = trickWinner(trick).card;
  const follow = hand.filter((c) => c.suit === led);
  if (follow.length) {
    if (winning.suit === led || led === TRUMP) {
      const higher = follow.filter((c) => c.rank > winning.rank);
      if (higher.length) return higher;
    }
    return follow;
  }
  const trumps = hand.filter((c) => c.suit === TRUMP);
  if (trumps.length) {
    if (winning.suit === TRUMP) {
      const over = trumps.filter((c) => c.rank > winning.rank);
      if (over.length) return over;
      return hand;
    }
    return trumps;
  }
  return hand;
}

export function roundScore(bid: number, won: number): number {
  if (won >= bid) return Math.round((bid + (won - bid) * 0.1) * 10) / 10;
  return -bid;
}

function deal(s: CBState, rng: RNG): void {
  const deck = rng.shuffle(standardDeck());
  s.hands = {};
  s.players.forEach((p, i) => {
    s.hands[p] = sortHand(deck.slice(i * 13, i * 13 + 13));
  });
  s.bids = Object.fromEntries(s.players.map((p) => [p, null]));
  s.tricksWon = Object.fromEntries(s.players.map((p) => [p, 0]));
  s.trick = [];
  s.lastTrick = null;
  s.played = [];
  s.phase = 'bidding';
  s.turn = (s.dealer + 1) % 4;
  s.leader = s.turn;
}

// ---------------------------------------------------------------- bots

function knownBoss(s: CBState, card: PlayingCard, hand: PlayingCard[]): boolean {
  // is every higher card of this suit already played or in my hand?
  for (let r = card.rank + 1; r <= 14; r++) {
    const id = '23456789TJQKA'[r - 2] + card.suit;
    if (!s.played.includes(id) && !hand.some((c) => c.id === id)) return false;
  }
  return true;
}

export function botBid(hand: PlayingCard[], maxBid: number): number {
  let est = 0;
  const bySuit: Record<Suit, PlayingCard[]> = { S: [], H: [], D: [], C: [] };
  for (const c of hand) bySuit[c.suit].push(c);
  const spades = bySuit.S;
  for (const c of spades) {
    if (c.rank === 14) est += 1;
    else if (c.rank === 13) est += spades.length >= 2 ? 0.9 : 0.5;
    else if (c.rank === 12) est += spades.length >= 3 ? 0.7 : 0.3;
    else if (c.rank === 11) est += spades.length >= 4 ? 0.5 : 0.1;
  }
  if (spades.length >= 4) est += (spades.length - 3) * 0.7;
  for (const suit of ['H', 'D', 'C'] as Suit[]) {
    const cards = bySuit[suit];
    const has = (r: number) => cards.some((c) => c.rank === r);
    if (has(14)) est += cards.length <= 5 ? 1 : 0.7;
    if (has(13)) est += cards.length >= 2 && cards.length <= 4 ? (has(14) ? 0.8 : 0.5) : 0.2;
    // short suits + spare spades = ruffs
    if (cards.length <= 1 && spades.length >= 3) est += cards.length === 0 ? 0.8 : 0.4;
  }
  return Math.max(1, Math.min(maxBid, Math.round(est)));
}

export function botPlay(s: CBState, pid: string): PlayingCard {
  const hand = s.hands[pid];
  const legal = legalCards(hand, s.trick);
  const asc = [...legal].sort((a, b) => (a.suit === TRUMP ? 100 : 0) + a.rank - ((b.suit === TRUMP ? 100 : 0) + b.rank));
  const need = (s.bids[pid] ?? 0) - s.tricksWon[pid];

  if (s.trick.length === 0) {
    // lead: cash a boss card when we still need tricks, else lead low from a long side suit
    if (need > 0) {
      const boss = legal.filter((c) => knownBoss(s, c, hand)).sort((a, b) => b.rank - a.rank);
      const sideBoss = boss.find((c) => c.suit !== TRUMP);
      if (sideBoss) return sideBoss;
      if (boss.length) return boss[0];
    }
    const side = legal.filter((c) => c.suit !== TRUMP);
    const pool = side.length ? side : legal;
    return [...pool].sort((a, b) => a.rank - b.rank)[0];
  }

  // following
  const winners = legal.filter((c) => trickWinner([...s.trick, { player: pid, card: c }]).player === pid);
  const lastToPlay = s.trick.length === 3;
  if (winners.length && need > 0) {
    const cheapest = [...winners].sort(
      (a, b) => (a.suit === TRUMP ? 100 : 0) + a.rank - ((b.suit === TRUMP ? 100 : 0) + b.rank),
    );
    if (lastToPlay) return cheapest[0];
    // only commit a card that is likely to hold
    const safe = cheapest.find((c) => knownBoss(s, c, hand) || c.suit === TRUMP);
    return safe ?? cheapest[cheapest.length - 1];
  }
  // can't (or don't want to) win: throw the lowest card, avoid wasting spades
  return asc[0];
}

// ---------------------------------------------------------------- module

export const callbreak: GameModule<CBState, CBMove, CBView, CBOptions> = {
  id: 'callbreak',
  name: 'Callbreak',
  tagline: 'Call your tricks. Spades always trump.',
  minPlayers: 1,
  maxPlayers: 4,
  supportsBots: true,
  fillWithBots: 4,
  defaultOptions: { rounds: 5, maxBid: 8 },
  optionSpecs: [
    {
      key: 'rounds',
      type: 'select',
      label: 'Rounds',
      choices: [3, 5, 7, 10].map((n) => ({ value: n, label: `${n} rounds` })),
    },
    {
      key: 'maxBid',
      type: 'select',
      label: 'Highest call',
      choices: [8, 10, 13].map((n) => ({ value: n, label: `Up to ${n}` })),
    },
  ],

  setup(players: PlayerInfo[], options: CBOptions, rng: RNG): CBState {
    if (players.length !== 4) throw new Error('Callbreak needs exactly 4 players');
    const s: CBState = {
      opts: { ...callbreak.defaultOptions, ...options },
      players: players.map((p) => p.id),
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      hands: {},
      phase: 'bidding',
      round: 1,
      dealer: rng.int(4),
      turn: 0,
      bids: {},
      tricksWon: {},
      trick: [],
      lastTrick: null,
      leader: 0,
      played: [],
      history: [],
      totals: Object.fromEntries(players.map((p) => [p.id, 0])),
      events: [],
      eventSeq: 0,
      rng: [0, 0, 0, 1],
    };
    deal(s, rng);
    s.rng = rng.state();
    pushEvent(s, { kind: 'deal', text: `Round 1. ${s.names[s.players[s.turn]]} calls first.` });
    return s;
  },

  legalMoves(s, pid) {
    if (s.phase === 'roundOver') return [{ type: 'nextRound' }];
    if (s.players[s.turn] !== pid) return [];
    if (s.phase === 'bidding') {
      const out: CBMove[] = [];
      for (let b = 1; b <= s.opts.maxBid; b++) out.push({ type: 'bid', bid: b });
      return out;
    }
    if (s.phase === 'playing') return legalCards(s.hands[pid], s.trick).map((c) => ({ type: 'play', cardId: c.id }));
    return [];
  },

  applyMove(state, pid, move) {
    if (!state.players.includes(pid)) illegal("You're not in this game");
    const s = clone(state);
    if (move.type === 'nextRound') {
      if (s.phase !== 'roundOver') illegal('The round is still going');
      s.round += 1;
      s.dealer = (s.dealer + 1) % 4;
      withRng(s, (rng) => deal(s, rng));
      pushEvent(s, { kind: 'deal', text: `Round ${s.round}. ${s.names[s.players[s.turn]]} calls first.` });
      return s;
    }
    if (s.players[s.turn] !== pid) illegal("It's not your turn");
    if (move.type === 'bid') {
      if (s.phase !== 'bidding') illegal('Bidding is over');
      if (!Number.isInteger(move.bid) || move.bid < 1 || move.bid > s.opts.maxBid)
        illegal(`Call between 1 and ${s.opts.maxBid}`);
      s.bids[pid] = move.bid;
      pushEvent(s, { kind: 'bid', by: pid, count: move.bid, text: `${s.names[pid]} calls ${move.bid}` });
      s.turn = (s.turn + 1) % 4;
      if (s.players.every((p) => s.bids[p] !== null)) {
        s.phase = 'playing';
        s.turn = (s.dealer + 1) % 4;
        s.leader = s.turn;
        pushEvent(s, { kind: 'phase', text: `${s.names[s.players[s.turn]]} leads the first trick` });
      }
      return s;
    }
    if (move.type === 'play') {
      if (s.phase !== 'playing') illegal('Wait for everyone to call');
      const hand = s.hands[pid];
      const card = hand.find((c) => c.id === move.cardId);
      if (!card) illegal("That card isn't in your hand");
      const legal = legalCards(hand, s.trick);
      if (!legal.some((c) => c.id === card.id)) {
        const led = s.trick[0]?.card.suit;
        if (led && hand.some((c) => c.suit === led)) {
          illegal(card.suit === led ? 'You must play a higher card of the led suit' : 'You must follow suit');
        }
        illegal(legal.every((c) => c.suit === TRUMP) ? 'You must play a spade (and beat the table if you can)' : 'Illegal card');
      }
      s.hands[pid] = hand.filter((c) => c.id !== card.id);
      s.trick.push({ player: pid, card });
      s.played.push(card.id);
      pushEvent(s, { kind: 'play', by: pid, text: `${s.names[pid]} played ${rankLabel(card.rank)}${card.suit}` });
      if (s.trick.length < 4) {
        s.turn = (s.turn + 1) % 4;
        return s;
      }
      const win = trickWinner(s.trick);
      s.tricksWon[win.player] += 1;
      s.lastTrick = { plays: s.trick, winner: win.player };
      s.trick = [];
      s.turn = s.players.indexOf(win.player);
      s.leader = s.turn;
      pushEvent(s, { kind: 'trick', by: win.player, text: `${s.names[win.player]} takes the trick` });
      if (s.players.every((p) => s.hands[p].length === 0)) {
        const scores: Record<string, number> = {};
        for (const p of s.players) {
          scores[p] = roundScore(s.bids[p] ?? 0, s.tricksWon[p]);
          s.totals[p] = Math.round((s.totals[p] + scores[p]) * 10) / 10;
        }
        s.history.push(scores);
        s.phase = s.round >= s.opts.rounds ? 'gameOver' : 'roundOver';
        pushEvent(s, { kind: 'round', text: `Round ${s.round} scored` });
      }
      return s;
    }
    illegal('Unknown move');
  },

  viewFor(s, pid) {
    const isPlayer = s.players.includes(pid);
    const myTurn = isPlayer && s.players[s.turn] === pid;
    return {
      opts: s.opts,
      me: pid,
      players: s.players,
      phase: s.phase,
      round: s.round,
      dealer: s.players[s.dealer],
      turn: s.phase === 'bidding' || s.phase === 'playing' ? s.players[s.turn] : null,
      hand: isPlayer ? s.hands[pid] : [],
      handCounts: Object.fromEntries(s.players.map((p) => [p, s.hands[p].length])),
      bids: s.bids,
      tricksWon: s.tricksWon,
      trick: s.trick,
      lastTrick: s.lastTrick,
      legalCards: myTurn && s.phase === 'playing' ? legalCards(s.hands[pid], s.trick).map((c) => c.id) : [],
      canBid: myTurn && s.phase === 'bidding',
      history: s.history,
      totals: s.totals,
      events: s.events,
    };
  },

  isOver(s) {
    if (s.phase !== 'gameOver') return null;
    const best = Math.max(...s.players.map((p) => s.totals[p]));
    return {
      winners: s.players.filter((p) => s.totals[p] === best),
      scores: { ...s.totals },
      summary: `Top score ${best.toFixed(1)} after ${s.round} rounds`,
    };
  },

  pendingActors(s) {
    if (s.phase === 'bidding' || s.phase === 'playing') return [s.players[s.turn]];
    return [];
  },

  scheduled(s): ScheduledMove<CBMove> | null {
    if (s.phase === 'roundOver')
      return { playerId: s.players[0], move: { type: 'nextRound' }, delayMs: 8000, key: `cb-next-${s.round}` };
    return null;
  },

  standings(s) {
    const best = Math.max(...s.players.map((p) => s.totals[p]));
    return { winners: s.players.filter((p) => s.totals[p] === best), scores: { ...s.totals } };
  },

  botDelayMs(s) {
    // give everyone a moment to see who took the last trick before the next lead
    if (s.phase === 'playing' && s.trick.length === 0 && s.lastTrick) return 1700;
    return s.phase === 'bidding' ? 900 : 800;
  },

  botMove(s, pid) {
    if (s.phase === 'roundOver') return { type: 'nextRound' };
    if (s.phase === 'bidding') return { type: 'bid', bid: botBid(s.hands[pid], s.opts.maxBid) };
    return { type: 'play', cardId: botPlay(s, pid).id };
  },
};
