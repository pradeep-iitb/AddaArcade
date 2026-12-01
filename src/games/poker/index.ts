import type { GameModule, PlayerInfo, ScheduledMove } from '../../core/types';
import { illegal } from '../../core/types';
import type { RNG, RngState } from '../../core/rng';
import { withRng } from '../../core/rng';
import { clone, pushEvent, type GameEvent } from '../../core/events';
import { standardDeck, type PlayingCard } from '../../core/cards';
import { bestHand, compareHands, HAND_CATEGORY } from './evaluator';
import { buildPots, splitPot, uncalledRefund } from './pots';

export interface PKOptions {
  startStack: number;
  smallBlind: number;
  bigBlind: number;
  /** Double the blinds every N hands (0 = never). */
  blindIncrease: number;
  rebuy: boolean;
}

export type Street = 'preflop' | 'flop' | 'turn' | 'river';

export type PKMove =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'raise'; to: number }
  | { type: 'allin' }
  | { type: 'nextHand' }
  | { type: 'rebuy' };

export interface PKSeat {
  id: string;
  stack: number;
  hole: PlayingCard[];
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  /** Chips put in on the current street. */
  bet: number;
  /** Chips put in this hand (all streets, including the current bet). */
  contributed: number;
  acted: boolean;
  /** The table bet level right after this player last acted (for the reopen rule). */
  actedAt: number;
  lastAction: string | null;
}

export interface PKResult {
  pots: { amount: number; winners: string[]; hand: string | null }[];
  revealed: Record<string, PlayingCard[]>;
  handNames: Record<string, string>;
  winningCards: string[];
}

export interface PKState {
  opts: PKOptions;
  seats: PKSeat[];
  names: Record<string, string>;
  button: number;
  sbSeat: number;
  bbSeat: number;
  handNo: number;
  sb: number;
  bb: number;
  phase: 'betting' | 'showdown' | 'waiting' | 'gameOver';
  street: Street;
  deck: PlayingCard[];
  board: PlayingCard[];
  toAct: number;
  currentBet: number;
  /** Size of the last full raise (minimum raise increment). */
  minRaise: number;
  result: PKResult | null;
  rebuys: Record<string, number>;
  events: GameEvent[];
  eventSeq: number;
  rng: RngState;
}

export interface PKView {
  me: string;
  opts: PKOptions;
  seats: {
    id: string;
    stack: number;
    bet: number;
    inHand: boolean;
    folded: boolean;
    allIn: boolean;
    lastAction: string | null;
    cards: PlayingCard[] | null;
    hasCards: boolean;
  }[];
  button: string;
  sbSeat: string | null;
  bbSeat: string | null;
  board: PlayingCard[];
  pot: number;
  street: Street;
  phase: PKState['phase'];
  toAct: string | null;
  currentBet: number;
  handNo: number;
  sb: number;
  bb: number;
  my: null | {
    toCall: number;
    canCheck: boolean;
    canCall: boolean;
    canRaise: boolean;
    minRaiseTo: number;
    maxRaiseTo: number;
    stack: number;
    bet: number;
  };
  result: PKResult | null;
  canRebuy: boolean;
  canNextHand: boolean;
  events: GameEvent[];
}

// ---------------------------------------------------------------- helpers

const seatOf = (s: PKState, id: string) => s.seats.findIndex((x) => x.id === id);

function nextIdx(s: PKState, from: number, pred: (x: PKSeat) => boolean): number {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (pred(s.seats[i])) return i;
  }
  return -1;
}

const canAct = (x: PKSeat) => x.inHand && !x.folded && !x.allIn;
const live = (x: PKSeat) => x.inHand && !x.folded;

function put(_s: PKState, seat: PKSeat, amount: number): number {
  const a = Math.min(amount, seat.stack);
  seat.stack -= a;
  seat.bet += a;
  seat.contributed += a;
  if (seat.stack === 0) seat.allIn = true;
  return a;
}

function canRaise(s: PKState, seat: PKSeat): boolean {
  if (seat.stack + seat.bet <= s.currentBet) return false; // can only call (all-in)
  if (!seat.acted) return true;
  return s.currentBet - seat.actedAt >= s.minRaise;
}

function minRaiseTo(s: PKState, seat: PKSeat): number {
  const full = s.currentBet === 0 ? s.bb : s.currentBet + s.minRaise;
  return Math.min(full, seat.stack + seat.bet);
}

function startHand(s: PKState, rng: RNG): void {
  for (const x of s.seats) {
    x.hole = [];
    x.bet = 0;
    x.contributed = 0;
    x.folded = false;
    x.allIn = false;
    x.acted = false;
    x.actedAt = 0;
    x.lastAction = null;
    x.inHand = x.stack > 0;
  }
  const players = s.seats.filter((x) => x.inHand);
  if (players.length < 2) {
    s.phase = s.opts.rebuy ? 'waiting' : 'gameOver';
    return;
  }
  s.handNo += 1;
  if (s.opts.blindIncrease > 0 && s.handNo > 1 && (s.handNo - 1) % s.opts.blindIncrease === 0) {
    s.sb *= 2;
    s.bb *= 2;
    pushEvent(s, { kind: 'blinds', text: `Blinds up: ${s.sb}/${s.bb}` });
  }
  s.button = s.handNo === 1 && s.button < 0 ? rngSeat(s, rng) : nextIdx(s, s.button, (x) => x.inHand);
  const headsUp = players.length === 2;
  s.sbSeat = headsUp ? s.button : nextIdx(s, s.button, (x) => x.inHand);
  s.bbSeat = nextIdx(s, s.sbSeat, (x) => x.inHand);
  const sbS = s.seats[s.sbSeat];
  const bbS = s.seats[s.bbSeat];
  put(s, sbS, s.sb);
  put(s, bbS, s.bb);
  sbS.lastAction = `SB ${sbS.bet}`;
  bbS.lastAction = `BB ${bbS.bet}`;
  s.deck = rng.shuffle(standardDeck());
  for (let r = 0; r < 2; r++) for (const x of s.seats) if (x.inHand) x.hole.push(s.deck.pop() as PlayingCard);
  s.board = [];
  s.street = 'preflop';
  s.currentBet = s.bb;
  s.minRaise = s.bb;
  s.result = null;
  s.phase = 'betting';
  // heads-up: button (small blind) acts first preflop
  s.toAct = headsUp ? s.sbSeat : nextIdx(s, s.bbSeat, (x) => x.inHand);
  if (!canAct(s.seats[s.toAct])) s.toAct = nextIdx(s, s.toAct, canAct);
  pushEvent(s, { kind: 'deal', text: `Hand #${s.handNo} — blinds ${s.sb}/${s.bb}` });
  settleIfNoAction(s, rng);
}

function rngSeat(s: PKState, rng: RNG): number {
  const idx = s.seats.map((x, i) => (x.inHand ? i : -1)).filter((i) => i >= 0);
  return rng.pick(idx);
}

function roundComplete(s: PKState): boolean {
  const actors = s.seats.filter(canAct);
  return actors.every((x) => x.acted && x.bet === s.currentBet);
}

/** After a betting action: move to next player, next street, or showdown. */
function progress(s: PKState, rng: RNG): void {
  if (s.seats.filter(live).length === 1) {
    finishHand(s);
    return;
  }
  if (!roundComplete(s)) {
    const nxt = nextIdx(s, s.toAct, (x) => canAct(x) && (!x.acted || x.bet < s.currentBet));
    if (nxt >= 0) {
      s.toAct = nxt;
      return;
    }
  }
  nextStreet(s, rng);
}

function nextStreet(s: PKState, rng: RNG): void {
  for (const x of s.seats) {
    x.bet = 0;
    x.acted = false;
    x.actedAt = 0;
    if (x.inHand && !x.folded && !x.allIn) x.lastAction = null;
  }
  s.currentBet = 0;
  s.minRaise = s.bb;
  if (s.street === 'river') {
    finishHand(s);
    return;
  }
  s.deck.pop(); // burn
  if (s.street === 'preflop') {
    s.board.push(s.deck.pop() as PlayingCard, s.deck.pop() as PlayingCard, s.deck.pop() as PlayingCard);
    s.street = 'flop';
  } else if (s.street === 'flop') {
    s.board.push(s.deck.pop() as PlayingCard);
    s.street = 'turn';
  } else {
    s.board.push(s.deck.pop() as PlayingCard);
    s.street = 'river';
  }
  pushEvent(s, { kind: 'street', text: s.street[0].toUpperCase() + s.street.slice(1) });
  s.toAct = nextIdx(s, s.button, canAct);
  settleIfNoAction(s, rng);
}

/** If fewer than two players can still bet, deal out the board without more action. */
function settleIfNoAction(s: PKState, rng: RNG): void {
  if (s.phase !== 'betting') return;
  const actors = s.seats.filter(canAct);
  const needToCall = actors.filter((x) => x.bet < s.currentBet);
  if (actors.length === 0 || (actors.length === 1 && needToCall.length === 0)) {
    nextStreet(s, rng);
  }
}

function finishHand(s: PKState): void {
  // refund uncalled chips
  const contrib: Record<string, number> = {};
  for (const x of s.seats) if (x.contributed > 0) contrib[x.id] = x.contributed;
  const refund = uncalledRefund(contrib);
  if (refund) {
    const seat = s.seats[seatOf(s, refund.player)];
    seat.stack += refund.amount;
    seat.contributed -= refund.amount;
    contrib[refund.player] -= refund.amount;
    if (seat.stack > 0) seat.allIn = false;
  }
  const liveIds = s.seats.filter(live).map((x) => x.id);
  const pots = buildPots(contrib, liveIds);
  const result: PKResult = { pots: [], revealed: {}, handNames: {}, winningCards: [] };
  // winner priority for odd chips: first seat left of the button
  const order: string[] = [];
  for (let k = 1; k <= s.seats.length; k++) order.push(s.seats[(s.button + k) % s.seats.length].id);

  if (liveIds.length === 1) {
    const w = liveIds[0];
    const total = pots.reduce((a, p) => a + p.amount, 0);
    s.seats[seatOf(s, w)].stack += total;
    result.pots.push({ amount: total, winners: [w], hand: null });
    pushEvent(s, { kind: 'win', by: w, count: total, text: `${s.names[w]} wins ${total}` });
  } else {
    const best: Record<string, ReturnType<typeof bestHand>> = {};
    for (const id of liveIds) {
      const seat = s.seats[seatOf(s, id)];
      best[id] = bestHand([...seat.hole, ...s.board]);
      result.revealed[id] = seat.hole;
      result.handNames[id] = best[id].name;
    }
    for (const pot of pots) {
      let winners: string[] = [];
      for (const id of pot.eligible) {
        if (!winners.length) winners = [id];
        else {
          const c = compareHands(best[id].value, best[winners[0]].value);
          if (c > 0) winners = [id];
          else if (c === 0) winners.push(id);
        }
      }
      const ordered = order.filter((id) => winners.includes(id));
      const shares = splitPot(pot.amount, ordered);
      for (const [id, amt] of Object.entries(shares)) s.seats[seatOf(s, id)].stack += amt;
      result.pots.push({ amount: pot.amount, winners: ordered, hand: best[ordered[0]].name });
      for (const w of ordered) for (const c of best[w].cards) if (!result.winningCards.includes(c.id)) result.winningCards.push(c.id);
    }
    const main = result.pots[0];
    pushEvent(s, {
      kind: 'win',
      by: main.winners[0],
      count: main.amount,
      text:
        main.winners.length > 1
          ? `Split pot: ${main.winners.map((w) => s.names[w]).join(' & ')} — ${main.hand}`
          : `${s.names[main.winners[0]]} wins ${main.amount} with ${main.hand}`,
    });
  }
  s.result = result;
  s.phase = 'showdown';
  for (const x of s.seats) {
    x.bet = 0;
    if (x.stack > 0) x.allIn = false;
  }
  const withChips = s.seats.filter((x) => x.stack > 0);
  if (withChips.length <= 1 && !s.opts.rebuy) s.phase = 'gameOver';
}

// ---------------------------------------------------------------- bot

function preflopStrength(hole: PlayingCard[]): number {
  const [a, b] = [...hole].sort((x, y) => y.rank - x.rank);
  let score: number;
  if (a.rank === b.rank) score = 0.5 + (a.rank / 14) * 0.5;
  else {
    score = (a.rank + b.rank) / 28 - 0.25;
    if (a.suit === b.suit) score += 0.08;
    const gap = a.rank - b.rank;
    if (gap === 1) score += 0.06;
    else if (gap === 2) score += 0.03;
    if (a.rank === 14) score += 0.1;
  }
  return Math.max(0, Math.min(1, score));
}

function postflopStrength(hole: PlayingCard[], board: PlayingCard[]): number {
  const v = bestHand([...hole, ...board]).value;
  const boardOnly = board.length >= 5 ? bestHand(board).value : null;
  if (boardOnly && compareHands(v, boardOnly) === 0) return 0.25; // playing the board
  const base = [0.15, 0.45, 0.65, 0.75, 0.82, 0.86, 0.92, 0.97, 0.99][v[0]];
  let bonus = 0;
  if (v[0] === HAND_CATEGORY.PAIR) {
    const topBoard = Math.max(...board.map((c) => c.rank));
    if (v[1] >= topBoard) bonus = 0.12;
    if (!hole.some((c) => c.rank === v[1])) bonus = -0.25; // pair is on the board
  }
  if (v[0] === HAND_CATEGORY.HIGH_CARD) bonus = (Math.max(...hole.map((c) => c.rank)) - 10) * 0.02;
  return Math.max(0, Math.min(1, base + bonus));
}

export function pokerBot(s: PKState, pid: string): PKMove {
  if (s.phase === 'showdown') return { type: 'nextHand' };
  const seat = s.seats[seatOf(s, pid)];
  if (s.phase === 'waiting' || !seat.inHand) return s.opts.rebuy && seat.stack === 0 ? { type: 'rebuy' } : { type: 'nextHand' };
  const toCall = s.currentBet - seat.bet;
  const pot = s.seats.reduce((a, x) => a + x.contributed, 0);
  const strength = s.street === 'preflop' ? preflopStrength(seat.hole) : postflopStrength(seat.hole, s.board);
  // tiny deterministic wobble so bots aren't perfectly predictable
  const wobble = (((s.eventSeq * 31 + seat.stack + s.handNo * 7) % 21) - 10) / 100;
  const st = strength + wobble;
  const raiseOk = canRaise(s, seat);
  const potOdds = toCall / Math.max(1, pot + toCall);

  if (st > 0.82 && raiseOk) {
    const target = s.currentBet + Math.max(s.minRaise, Math.round(pot * 0.75));
    const to = Math.min(seat.stack + seat.bet, Math.max(minRaiseTo(s, seat), target));
    return to >= seat.stack + seat.bet ? { type: 'allin' } : { type: 'raise', to };
  }
  if (toCall === 0) {
    if (st > 0.6 && raiseOk) {
      const to = Math.min(seat.stack + seat.bet, Math.max(minRaiseTo(s, seat), Math.round(pot / 2)));
      return to >= seat.stack + seat.bet ? { type: 'allin' } : { type: 'raise', to };
    }
    return { type: 'check' };
  }
  if (st > 0.5 || st > potOdds + 0.15 || (toCall <= s.bb && st > 0.3)) return { type: 'call' };
  return { type: 'fold' };
}

// ---------------------------------------------------------------- module

function act(s: PKState, idx: number, move: PKMove, rng: RNG): void {
  const seat = s.seats[idx];
  const name = s.names[seat.id];
  const toCall = s.currentBet - seat.bet;
  switch (move.type) {
    case 'fold':
      seat.folded = true;
      seat.lastAction = 'Fold';
      pushEvent(s, { kind: 'fold', by: seat.id, text: `${name} folds` });
      break;
    case 'check':
      if (toCall > 0) illegal(`You need to call ${toCall} or fold`);
      seat.lastAction = 'Check';
      pushEvent(s, { kind: 'check', by: seat.id, text: `${name} checks` });
      break;
    case 'call': {
      if (toCall <= 0) illegal('Nothing to call — check instead');
      const paid = put(s, seat, toCall);
      seat.lastAction = seat.allIn ? 'All-in' : `Call ${paid}`;
      pushEvent(s, { kind: 'call', by: seat.id, count: paid, text: `${name} ${seat.allIn ? 'calls all-in' : 'calls'} ${paid}` });
      break;
    }
    case 'allin':
    case 'raise': {
      const max = seat.stack + seat.bet;
      const to = move.type === 'allin' ? max : Math.floor(move.to);
      if (!Number.isFinite(to)) illegal('Bad amount');
      if (to <= s.currentBet) {
        if (move.type === 'allin') {
          // all-in for less than (or exactly) a call
          const paid = put(s, seat, toCall);
          seat.lastAction = 'All-in';
          pushEvent(s, { kind: 'call', by: seat.id, count: paid, text: `${name} calls all-in ${paid}` });
          break;
        }
        illegal(`Raise to more than ${s.currentBet}`);
      }
      if (!canRaise(s, seat)) illegal('Betting isn’t reopened to you — call or fold');
      if (to > max) illegal(`You only have ${max}`);
      const minTo = s.currentBet === 0 ? s.bb : s.currentBet + s.minRaise;
      if (to < minTo && to !== max) illegal(`Minimum ${s.currentBet === 0 ? 'bet' : 'raise'} is ${minTo}`);
      const increment = to - s.currentBet;
      const wasBet = s.currentBet === 0;
      put(s, seat, to - seat.bet);
      if (increment >= s.minRaise) s.minRaise = increment;
      s.currentBet = to;
      seat.lastAction = seat.allIn ? 'All-in' : wasBet ? `Bet ${to}` : `Raise ${to}`;
      pushEvent(s, {
        kind: seat.allIn ? 'allin' : 'raise',
        by: seat.id,
        count: to,
        text: seat.allIn ? `${name} is ALL-IN for ${to}` : `${name} ${wasBet ? 'bets' : 'raises to'} ${to}`,
      });
      break;
    }
    default:
      illegal('Unknown move');
  }
  seat.acted = true;
  seat.actedAt = s.currentBet;
  progress(s, rng);
}

export const poker: GameModule<PKState, PKMove, PKView, PKOptions> = {
  id: 'poker',
  name: 'Poker',
  tagline: "No-Limit Texas Hold'em with virtual chips",
  minPlayers: 2,
  maxPlayers: 9,
  supportsBots: true,
  defaultOptions: { startStack: 1000, smallBlind: 10, bigBlind: 20, blindIncrease: 0, rebuy: true },
  optionSpecs: [
    {
      key: 'startStack',
      type: 'select',
      label: 'Starting chips',
      choices: [500, 1000, 2000, 5000].map((n) => ({ value: n, label: n.toLocaleString('en-IN') })),
    },
    {
      key: 'bigBlind',
      type: 'select',
      label: 'Blinds',
      choices: [
        { value: 10, label: '5 / 10' },
        { value: 20, label: '10 / 20' },
        { value: 50, label: '25 / 50' },
      ],
    },
    {
      key: 'blindIncrease',
      type: 'select',
      label: 'Blinds go up',
      choices: [
        { value: 0, label: 'Never' },
        { value: 10, label: 'Every 10 hands' },
        { value: 5, label: 'Every 5 hands' },
      ],
    },
    { key: 'rebuy', type: 'toggle', label: 'Rebuys', help: 'Busted players can buy back in' },
  ],

  setup(players: PlayerInfo[], options: PKOptions, rng: RNG): PKState {
    const opts = { ...poker.defaultOptions, ...options };
    opts.smallBlind = Math.max(1, Math.floor(opts.bigBlind / 2));
    const s: PKState = {
      opts,
      seats: players.map((p) => ({
        id: p.id,
        stack: opts.startStack,
        hole: [],
        inHand: true,
        folded: false,
        allIn: false,
        bet: 0,
        contributed: 0,
        acted: false,
        actedAt: 0,
        lastAction: null,
      })),
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      button: -1,
      sbSeat: 0,
      bbSeat: 0,
      handNo: 0,
      sb: opts.smallBlind,
      bb: opts.bigBlind,
      phase: 'betting',
      street: 'preflop',
      deck: [],
      board: [],
      toAct: 0,
      currentBet: 0,
      minRaise: opts.bigBlind,
      result: null,
      rebuys: Object.fromEntries(players.map((p) => [p.id, 0])),
      events: [],
      eventSeq: 0,
      rng: [0, 0, 0, 1],
    };
    startHand(s, rng);
    s.rng = rng.state();
    return s;
  },

  legalMoves(s, pid) {
    const idx = seatOf(s, pid);
    if (idx < 0) return [];
    const seat = s.seats[idx];
    const out: PKMove[] = [];
    if (s.phase !== 'betting' && s.phase !== 'gameOver') {
      if (s.opts.rebuy && seat.stack === 0) out.push({ type: 'rebuy' });
      if (s.phase === 'showdown' || s.seats.filter((x) => x.stack > 0).length >= 2) out.push({ type: 'nextHand' });
      return out;
    }
    if (s.phase !== 'betting' || s.toAct !== idx) {
      if (s.opts.rebuy && seat.stack === 0 && !seat.inHand) out.push({ type: 'rebuy' });
      return out;
    }
    const toCall = s.currentBet - seat.bet;
    out.push({ type: 'fold' });
    if (toCall === 0) out.push({ type: 'check' });
    else out.push({ type: 'call' });
    if (canRaise(s, seat)) {
      const minTo = minRaiseTo(s, seat);
      const max = seat.stack + seat.bet;
      if (minTo < max) out.push({ type: 'raise', to: minTo });
      out.push({ type: 'allin' });
    } else if (seat.stack > 0 && toCall >= seat.stack) {
      out.push({ type: 'allin' });
    }
    return out;
  },

  applyMove(state, pid, move) {
    const idx = seatOf(state, pid);
    if (idx < 0) illegal("You're not at this table");
    const s = clone(state);
    if (move.type === 'rebuy') {
      const seat = s.seats[idx];
      if (!s.opts.rebuy) illegal('Rebuys are off');
      if (seat.stack > 0) illegal('You still have chips');
      if (seat.inHand && s.phase === 'betting') illegal('Wait for the hand to end');
      seat.stack = s.opts.startStack;
      s.rebuys[pid] = (s.rebuys[pid] ?? 0) + 1;
      pushEvent(s, { kind: 'rebuy', by: pid, text: `${s.names[pid]} rebuys for ${s.opts.startStack}` });
      if (s.phase === 'waiting' && s.seats.filter((x) => x.stack > 0).length >= 2) {
        withRng(s, (rng) => startHand(s, rng));
      }
      return s;
    }
    if (move.type === 'nextHand') {
      if (s.phase === 'betting') illegal('The hand is still going');
      if (s.phase === 'gameOver') illegal('The game is over');
      if (s.seats.filter((x) => x.stack > 0).length < 2) illegal('Waiting for someone to rebuy');
      withRng(s, (rng) => startHand(s, rng));
      return s;
    }
    if (s.phase !== 'betting') illegal('Wait for the next hand');
    if (s.toAct !== idx) illegal("It's not your turn");
    withRng(s, (rng) => act(s, idx, move, rng));
    return s;
  },

  viewFor(s, pid) {
    const idx = seatOf(s, pid);
    const seat = idx >= 0 ? s.seats[idx] : null;
    const showdown = s.phase === 'showdown' || s.phase === 'gameOver' || s.phase === 'waiting';
    const myTurn = !!seat && s.phase === 'betting' && s.toAct === idx;
    return {
      me: pid,
      opts: s.opts,
      seats: s.seats.map((x) => ({
        id: x.id,
        stack: x.stack,
        bet: x.bet,
        inHand: x.inHand,
        folded: x.folded,
        allIn: x.allIn,
        lastAction: x.lastAction,
        cards: x.id === pid ? x.hole : showdown && s.result?.revealed[x.id] ? s.result.revealed[x.id] : null,
        hasCards: x.inHand && !x.folded && x.hole.length > 0,
      })),
      button: s.seats[Math.max(0, s.button)].id,
      sbSeat: s.seats[s.sbSeat]?.id ?? null,
      bbSeat: s.seats[s.bbSeat]?.id ?? null,
      board: s.board,
      pot: s.seats.reduce((a, x) => a + x.contributed, 0),
      street: s.street,
      phase: s.phase,
      toAct: s.phase === 'betting' ? s.seats[s.toAct].id : null,
      currentBet: s.currentBet,
      handNo: s.handNo,
      sb: s.sb,
      bb: s.bb,
      my:
        seat && myTurn
          ? {
              toCall: Math.min(s.currentBet - seat.bet, seat.stack),
              canCheck: s.currentBet - seat.bet === 0,
              canCall: s.currentBet - seat.bet > 0,
              canRaise: canRaise(s, seat),
              minRaiseTo: minRaiseTo(s, seat),
              maxRaiseTo: seat.stack + seat.bet,
              stack: seat.stack,
              bet: seat.bet,
            }
          : null,
      result: s.result,
      canRebuy: !!seat && s.opts.rebuy && seat.stack === 0 && !(seat.inHand && s.phase === 'betting'),
      canNextHand: s.phase === 'showdown' || (s.phase === 'waiting' && s.seats.filter((x) => x.stack > 0).length >= 2),
      events: s.events,
    };
  },

  isOver(s) {
    if (s.phase !== 'gameOver') return null;
    return poker.standings!(s);
  },

  standings(s) {
    // net result counts rebuys against you
    const scores = Object.fromEntries(
      s.seats.map((x) => [x.id, x.stack - s.opts.startStack * (1 + (s.rebuys[x.id] ?? 0))]),
    );
    const best = Math.max(...s.seats.map((x) => x.stack));
    return {
      winners: s.seats.filter((x) => x.stack === best).map((x) => x.id),
      scores,
      summary: `Chip leader: ${best.toLocaleString('en-IN')}`,
    };
  },

  pendingActors(s) {
    if (s.phase === 'betting') return [s.seats[s.toAct].id];
    return [];
  },

  scheduled(s): ScheduledMove<PKMove> | null {
    if (s.phase === 'showdown' && s.seats.filter((x) => x.stack > 0).length >= 2) {
      const anyone = s.seats.find((x) => x.stack > 0)?.id ?? s.seats[0].id;
      return { playerId: anyone, move: { type: 'nextHand' }, delayMs: 7000, key: `pk-next-${s.handNo}` };
    }
    return null;
  },

  botMove(s, pid) {
    return pokerBot(s, pid);
  },
};

export * from './evaluator';
export * from './pots';
