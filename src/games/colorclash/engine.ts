import type { GameModule, GameResult, PlayerInfo, ScheduledMove, OptionSpec } from '../../core/types';
import { illegal } from '../../core/types';
import type { RNG, RngState } from '../../core/rng';
import { withRng } from '../../core/rng';
import { clone, pushEvent, type GameEvent } from '../../core/events';
import {
  CC_COLORS,
  COLOR_NAMES,
  cardLabel,
  cardPoints,
  classicDeck,
  drawValue,
  isWild,
  noMercyDeck,
  type CCCard,
  type CCColor,
  type CCKind,
} from './cards';

export type Variant = 'classic' | 'nomercy';

export interface CCOptions {
  /** Classic: stack +2 on +2 and +4 on +2/+4. No Mercy always stacks. */
  stacking: boolean;
  /** 7 = swap hands with a chosen player, 0 = everyone passes hands. */
  sevenZero: boolean;
  /** Classic: keep drawing until you can play. No Mercy always does. */
  drawUntilPlayable: boolean;
  /** Play an identical card out of turn. */
  jumpIn: boolean;
  /** 0 = single round, otherwise play to this many points (classic). */
  target: number;
  /** No Mercy: hand size that eliminates a player (0 = off). */
  mercyLimit: number;
}

export type CCMove =
  | { type: 'play'; cardId: number; color?: CCColor; target?: string }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'declare' }
  | { type: 'catch'; target: string }
  | { type: 'nextRound' };

export interface CCState {
  variant: Variant;
  opts: CCOptions;
  players: string[];
  names: Record<string, string>;
  hands: Record<string, CCCard[]>;
  out: string[];
  draw: CCCard[];
  discard: CCCard[];
  color: CCColor;
  turn: number;
  dir: 1 | -1;
  pending: number;
  pendingMin: number;
  pendingKind: CCKind | null;
  drawn: number | null;
  declared: Record<string, boolean>;
  unsafe: string | null;
  round: number;
  dealer: number;
  points: Record<string, number>;
  roundWinner: string | null;
  winner: string | null;
  events: GameEvent[];
  eventSeq: number;
  rng: RngState;
}

export interface CCPlayerView {
  variant: Variant;
  opts: CCOptions;
  me: string;
  players: { id: string; cards: number; out: boolean; declared: boolean }[];
  hand: CCCard[];
  top: CCCard;
  color: CCColor;
  turn: string;
  dir: 1 | -1;
  pending: number;
  pendingKind: CCKind | null;
  drawPile: number;
  discardCount: number;
  drawn: number | null;
  unsafe: string | null;
  /** Card ids I may play right now (including jump-ins). */
  playable: number[];
  canDraw: boolean;
  canPass: boolean;
  canDeclare: boolean;
  canCatch: boolean;
  round: number;
  points: Record<string, number>;
  roundWinner: string | null;
  winner: string | null;
  events: GameEvent[];
}

export const HAND_SIZE = 7;
export const CATCH_PENALTY = 2;

// ---------------------------------------------------------------- helpers

function top(s: CCState): CCCard {
  return s.discard[s.discard.length - 1];
}

function active(s: CCState): string[] {
  return s.players.filter((p) => !s.out.includes(p));
}

function current(s: CCState): string {
  return s.players[s.turn];
}

/** Index of the player `steps` active seats away from `from` in the play direction. */
function stepFrom(s: CCState, from: number, steps: number): number {
  let i = from;
  const n = s.players.length;
  let moved = 0;
  let guard = 0;
  while (moved < steps && guard++ < n * (steps + 2)) {
    i = (i + s.dir + n) % n;
    if (!s.out.includes(s.players[i])) moved++;
  }
  return i;
}

function advance(s: CCState, steps = 1): void {
  s.turn = stepFrom(s, s.turn, steps);
}

function nextPlayerId(s: CCState): string {
  return s.players[stepFrom(s, s.turn, 1)];
}

/** Draw one card, reshuffling the discard pile (minus its top) when the draw pile is empty. */
function drawOne(s: CCState, rng: RNG): CCCard | null {
  if (s.draw.length === 0) {
    if (s.discard.length <= 1) return null;
    const keep = s.discard.pop() as CCCard;
    s.draw = rng.shuffle(s.discard);
    s.discard = [keep];
    pushEvent(s, { kind: 'reshuffle', text: 'Discard pile shuffled back into the deck' });
  }
  return s.draw.pop() ?? null;
}

function giveCards(s: CCState, pid: string, n: number, rng: RNG): number {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const c = drawOne(s, rng);
    if (!c) break;
    s.hands[pid].push(c);
    got++;
  }
  if (s.hands[pid].length !== 1) s.declared[pid] = false;
  return got;
}

/** Can this card be played on the current pile (ignoring whose turn it is)? */
export function matches(s: CCState, c: CCCard): boolean {
  if (s.pending > 0) {
    const v = drawValue(c.kind);
    if (v === 0) return false;
    if (s.variant === 'nomercy') return v >= s.pendingMin;
    // classic stacking: +2 on +2, +4 on +2 or +4; never +2 on +4
    if (s.pendingKind === 'wd4') return c.kind === 'wd4';
    return c.kind === 'd2' || c.kind === 'wd4';
  }
  if (isWild(c)) return true;
  if (c.color === s.color) return true;
  const t = top(s);
  if (isWild(t)) return false;
  if (c.kind === 'num') return t.kind === 'num' && t.n === c.n;
  return t.kind === c.kind;
}

function isJumpIn(s: CCState, c: CCCard): boolean {
  if (!s.opts.jumpIn || s.pending > 0 || s.drawn !== null) return false;
  const t = top(s);
  if (isWild(c) || isWild(t)) return false;
  return c.color === t.color && c.kind === t.kind && c.n === t.n;
}

function canPlayCard(s: CCState, pid: string, c: CCCard): boolean {
  if (s.roundWinner || s.winner || s.out.includes(pid)) return false;
  if (current(s) !== pid) return isJumpIn(s, c);
  if (s.drawn !== null) return c.id === s.drawn && matches(s, c);
  return matches(s, c) || isJumpIn(s, c);
}

function dealRound(s: CCState, rng: RNG): void {
  const deck = rng.shuffle(s.variant === 'nomercy' ? noMercyDeck() : classicDeck());
  s.hands = {};
  for (const p of s.players) {
    s.hands[p] = deck.splice(0, HAND_SIZE);
    s.declared[p] = false;
  }
  s.out = [];
  // flip until a number card starts the pile
  let first = deck.pop() as CCCard;
  while (first.kind !== 'num') {
    deck.unshift(first);
    first = deck.pop() as CCCard;
  }
  s.discard = [first];
  s.draw = deck;
  s.color = first.color as CCColor;
  s.dir = 1;
  s.pending = 0;
  s.pendingMin = 0;
  s.pendingKind = null;
  s.drawn = null;
  s.unsafe = null;
  s.roundWinner = null;
  s.turn = (s.dealer + 1) % s.players.length;
}

function mercyCheck(s: CCState): void {
  if (s.variant !== 'nomercy' || !s.opts.mercyLimit) return;
  for (const p of active(s)) {
    if (s.hands[p].length >= s.opts.mercyLimit) {
      s.out.push(p);
      // their cards go to the bottom of the draw pile
      s.draw.unshift(...s.hands[p]);
      s.hands[p] = [];
      pushEvent(s, { kind: 'eliminated', by: p, text: `${s.names[p]} hit ${s.opts.mercyLimit} cards and is out` });
      if (s.unsafe === p) s.unsafe = null;
    }
  }
  const left = active(s);
  if (left.length === 1) {
    endRound(s, left[0]);
    return;
  }
  // if the current player was eliminated, move on
  if (s.out.includes(current(s))) {
    advance(s, 1);
    s.drawn = null;
  }
}

function endRound(s: CCState, winner: string): void {
  if (s.roundWinner || s.winner) return;
  s.roundWinner = winner;
  s.drawn = null;
  s.unsafe = null;
  if (s.opts.target > 0 && s.variant === 'classic') {
    let gained = 0;
    for (const p of s.players) if (p !== winner) gained += s.hands[p].reduce((a, c) => a + cardPoints(c), 0);
    s.points[winner] = (s.points[winner] ?? 0) + gained;
    pushEvent(s, { kind: 'round', by: winner, count: gained, text: `${s.names[winner]} wins the round (+${gained})` });
    if (s.points[winner] >= s.opts.target) {
      s.winner = winner;
      pushEvent(s, { kind: 'win', by: winner, text: `${s.names[winner]} reaches ${s.opts.target} and wins` });
    }
  } else {
    s.winner = winner;
    pushEvent(s, { kind: 'win', by: winner, text: `${s.names[winner]} wins!` });
  }
}

function closeCatchWindow(s: CCState, actor: string): void {
  if (s.unsafe && s.unsafe !== actor) s.unsafe = null;
}

// ---------------------------------------------------------------- moves

function applyPlay(s: CCState, pid: string, m: Extract<CCMove, { type: 'play' }>, rng: RNG): void {
  const hand = s.hands[pid];
  const idx = hand.findIndex((c) => c.id === m.cardId);
  if (idx < 0) illegal("That card isn't in your hand");
  const card = hand[idx];
  if (!canPlayCard(s, pid, card)) {
    if (current(s) !== pid) illegal("It's not your turn");
    if (s.drawn !== null && card.id !== s.drawn) illegal('You can only play the card you just drew, or pass');
    if (s.pending > 0) illegal(`Stack a draw card or take the ${s.pending} cards`);
    illegal("That card doesn't match the color or symbol");
  }
  if (isWild(card) && (!m.color || !CC_COLORS.includes(m.color))) illegal('Pick a color for the wild card');
  const needsTarget = s.opts.sevenZero && card.kind === 'num' && card.n === 7;
  if (needsTarget) {
    if (!m.target || m.target === pid || !s.players.includes(m.target) || s.out.includes(m.target))
      illegal('Pick a player to swap hands with');
  }

  const jumped = current(s) !== pid;
  closeCatchWindow(s, pid);
  if (jumped) {
    s.turn = s.players.indexOf(pid);
    pushEvent(s, { kind: 'jumpin', by: pid, text: `${s.names[pid]} jumped in!` });
  }

  hand.splice(idx, 1);
  s.discard.push(card);
  s.color = isWild(card) ? (m.color as CCColor) : (card.color as CCColor);
  s.drawn = null;

  let extra = '';
  if (card.kind === 'discardAll') {
    const same = hand.filter((c) => c.color === card.color);
    if (same.length) {
      s.hands[pid] = hand.filter((c) => c.color !== card.color);
      // tuck them under the top card
      s.discard.splice(s.discard.length - 1, 0, ...same);
      extra = ` and dumped ${same.length} more`;
    }
  }
  const myHand = s.hands[pid];
  pushEvent(s, {
    kind: 'play',
    by: pid,
    text: `${s.names[pid]} played ${cardLabel(card)}${isWild(card) ? ` → ${COLOR_NAMES[s.color]}` : ''}${extra}`,
  });

  // last-card bookkeeping
  if (myHand.length === 1) {
    if (!s.declared[pid]) s.unsafe = pid;
  } else {
    s.declared[pid] = false;
  }

  const n = active(s).length;
  const v = drawValue(card.kind);
  const stacks = s.variant === 'nomercy' || s.opts.stacking;

  // effects
  if (s.opts.sevenZero && card.kind === 'num' && card.n === 0 && myHand.length > 0) {
    const ids = active(s);
    const order = s.dir === 1 ? ids : [...ids].reverse();
    const hands = order.map((p) => s.hands[p]);
    order.forEach((p, i) => {
      s.hands[p] = hands[(i - 1 + order.length) % order.length];
    });
    for (const p of ids) {
      s.declared[p] = false;
    }
    s.unsafe = null;
    pushEvent(s, { kind: 'rotate', by: pid, text: 'Everyone passed their hand along' });
  }
  if (needsTarget && myHand.length > 0) {
    const t = m.target as string;
    const mine = s.hands[pid];
    s.hands[pid] = s.hands[t];
    s.hands[t] = mine;
    s.declared[pid] = false;
    s.declared[t] = false;
    s.unsafe = null;
    pushEvent(s, { kind: 'swap', by: pid, target: t, text: `${s.names[pid]} swapped hands with ${s.names[t]}` });
  }

  if (myHand.length === 0 && s.hands[pid].length === 0) {
    // went out: classic non-stacking draw penalties still land for points
    if (v > 0 && !stacks && s.variant === 'classic') {
      const victim = nextPlayerId(s);
      giveCards(s, victim, v, rng);
    }
    endRound(s, pid);
    return;
  }

  switch (card.kind) {
    case 'skip':
      pushEvent(s, { kind: 'skip', target: nextPlayerId(s), text: `${s.names[nextPlayerId(s)]} is skipped` });
      advance(s, 2);
      break;
    case 'skipAll':
      pushEvent(s, { kind: 'skip', by: pid, text: `${s.names[pid]} skipped everyone and goes again` });
      break; // same player again
    case 'rev':
      if (n === 2) {
        advance(s, 2);
      } else {
        s.dir = s.dir === 1 ? -1 : 1;
        pushEvent(s, { kind: 'reverse', text: 'Direction reversed' });
        advance(s, 1);
      }
      break;
    case 'wrd4':
      s.dir = s.dir === 1 ? -1 : 1;
      pushEvent(s, { kind: 'reverse', text: 'Direction reversed' });
      s.pending += 4;
      s.pendingMin = 4;
      s.pendingKind = card.kind;
      advance(s, 1);
      break;
    case 'roulette': {
      const victim = nextPlayerId(s);
      let revealed = 0;
      for (;;) {
        const c = drawOne(s, rng);
        if (!c) break;
        s.hands[victim].push(c);
        revealed++;
        if (c.color === s.color) break;
      }
      s.declared[victim] = false;
      pushEvent(s, {
        kind: 'draw',
        by: victim,
        count: revealed,
        text: `Roulette! ${s.names[victim]} flipped ${revealed} card${revealed === 1 ? '' : 's'} to find ${COLOR_NAMES[s.color]}`,
      });
      advance(s, 2);
      break;
    }
    default:
      if (v > 0) {
        if (stacks) {
          s.pending += v;
          s.pendingMin = v;
          s.pendingKind = card.kind;
          advance(s, 1);
        } else {
          const victim = nextPlayerId(s);
          const got = giveCards(s, victim, v, rng);
          pushEvent(s, { kind: 'draw', by: victim, count: got, text: `${s.names[victim]} draws ${got} and is skipped` });
          advance(s, 2);
        }
      } else {
        advance(s, 1);
      }
  }
  mercyCheck(s);
}

function applyDraw(s: CCState, pid: string, rng: RNG): void {
  if (current(s) !== pid) illegal("It's not your turn");
  if (s.drawn !== null) illegal('Play the card you drew or pass');
  closeCatchWindow(s, pid);
  if (s.pending > 0) {
    const got = giveCards(s, pid, s.pending, rng);
    pushEvent(s, { kind: 'draw', by: pid, count: got, text: `${s.names[pid]} takes ${got} cards` });
    s.pending = 0;
    s.pendingMin = 0;
    s.pendingKind = null;
    advance(s, 1);
    mercyCheck(s);
    return;
  }
  const untilPlayable = s.variant === 'nomercy' || s.opts.drawUntilPlayable;
  let got = 0;
  let last: CCCard | null = null;
  for (;;) {
    const c = drawOne(s, rng);
    if (!c) break;
    s.hands[pid].push(c);
    got++;
    last = c;
    if (!untilPlayable || matches(s, c)) break;
    if (s.variant === 'nomercy' && s.opts.mercyLimit && s.hands[pid].length >= s.opts.mercyLimit) break;
  }
  if (s.hands[pid].length !== 1) s.declared[pid] = false;
  pushEvent(s, { kind: 'draw', by: pid, count: got, text: `${s.names[pid]} drew ${got === 1 ? 'a card' : `${got} cards`}` });
  const before = s.out.length;
  mercyCheck(s);
  if (s.out.length > before || s.roundWinner) return;
  if (last && matches(s, last)) {
    s.drawn = last.id;
  } else {
    advance(s, 1);
  }
}

// ---------------------------------------------------------------- module factory

export function createShedding(variant: Variant): GameModule<CCState, CCMove, CCPlayerView, CCOptions> {
  const defaults: CCOptions =
    variant === 'classic'
      ? { stacking: false, sevenZero: false, drawUntilPlayable: false, jumpIn: false, target: 0, mercyLimit: 0 }
      : { stacking: true, sevenZero: true, drawUntilPlayable: true, jumpIn: false, target: 0, mercyLimit: 25 };

  const optionSpecs: OptionSpec[] =
    variant === 'classic'
      ? [
          { key: 'stacking', type: 'toggle', label: 'Stack draw cards', help: '+2 on +2, +4 on +2 or +4' },
          { key: 'sevenZero', type: 'toggle', label: '7-0 rule', help: '7 swaps hands, 0 passes everyone’s hand' },
          { key: 'drawUntilPlayable', type: 'toggle', label: 'Draw until playable' },
          { key: 'jumpIn', type: 'toggle', label: 'Jump-in', help: 'Play an identical card out of turn' },
          {
            key: 'target',
            type: 'select',
            label: 'Match length',
            choices: [
              { value: 0, label: 'Single round' },
              { value: 500, label: 'First to 500' },
            ],
          },
        ]
      : [
          { key: 'sevenZero', type: 'toggle', label: '7-0 rule', help: '7 swaps hands, 0 passes everyone’s hand' },
          { key: 'jumpIn', type: 'toggle', label: 'Jump-in', help: 'Play an identical card out of turn' },
          {
            key: 'mercyLimit',
            type: 'select',
            label: 'Mercy rule',
            choices: [
              { value: 25, label: 'Out at 25 cards' },
              { value: 30, label: 'Out at 30 cards' },
              { value: 0, label: 'Off' },
            ],
          },
        ];

  const mod: GameModule<CCState, CCMove, CCPlayerView, CCOptions> = {
    id: variant === 'classic' ? 'colorclash' : 'nomercy',
    name: variant === 'classic' ? 'Color Clash' : 'Color Clash: No Mercy',
    tagline: variant === 'classic' ? 'Match colors, dump your hand' : '168 cards. Stack +10s. 25 cards and you’re out.',
    minPlayers: 2,
    maxPlayers: 10,
    supportsBots: true,
    defaultOptions: defaults,
    optionSpecs,

    setup(players: PlayerInfo[], options: CCOptions, rng: RNG): CCState {
      const opts = { ...defaults, ...options };
      if (variant === 'nomercy') {
        opts.stacking = true;
        opts.drawUntilPlayable = true;
        opts.target = 0;
      } else {
        opts.mercyLimit = 0;
      }
      const s: CCState = {
        variant,
        opts,
        players: players.map((p) => p.id),
        names: Object.fromEntries(players.map((p) => [p.id, p.name])),
        hands: {},
        out: [],
        draw: [],
        discard: [],
        color: 'r',
        turn: 0,
        dir: 1,
        pending: 0,
        pendingMin: 0,
        pendingKind: null,
        drawn: null,
        declared: {},
        unsafe: null,
        round: 1,
        dealer: rng.int(players.length),
        points: Object.fromEntries(players.map((p) => [p.id, 0])),
        roundWinner: null,
        winner: null,
        events: [],
        eventSeq: 0,
        rng: [0, 0, 0, 1],
      };
      dealRound(s, rng);
      s.rng = rng.state();
      pushEvent(s, { kind: 'deal', text: `Dealt ${HAND_SIZE} cards each. ${s.names[current(s)]} starts.` });
      return s;
    },

    legalMoves(s, pid) {
      const moves: CCMove[] = [];
      if (s.winner) return moves;
      if (s.roundWinner) return [{ type: 'nextRound' }];
      if (s.out.includes(pid) || !s.hands[pid]) return moves;
      for (const c of s.hands[pid]) {
        if (!canPlayCard(s, pid, c)) continue;
        const colors: (CCColor | undefined)[] = isWild(c) ? CC_COLORS : [undefined];
        const targets: (string | undefined)[] =
          s.opts.sevenZero && c.kind === 'num' && c.n === 7 ? active(s).filter((p) => p !== pid) : [undefined];
        for (const color of colors)
          for (const target of targets) {
            const m: CCMove = { type: 'play', cardId: c.id };
            if (color) m.color = color;
            if (target) m.target = target;
            moves.push(m);
          }
      }
      if (current(s) === pid) {
        if (s.drawn === null) moves.push({ type: 'draw' });
        else moves.push({ type: 'pass' });
      }
      const h = s.hands[pid].length;
      if ((h === 2 && current(s) === pid && !s.declared[pid]) || (h === 1 && s.unsafe === pid)) moves.push({ type: 'declare' });
      if (s.unsafe && s.unsafe !== pid) moves.push({ type: 'catch', target: s.unsafe });
      return moves;
    },

    applyMove(state, pid, move) {
      if (!state.players.includes(pid)) illegal("You're not in this game");
      const s = clone(state);
      if (s.winner) illegal('The game is over');
      if (move.type === 'nextRound') {
        if (!s.roundWinner) illegal('The round is still going');
        s.round += 1;
        s.dealer = (s.dealer + 1) % s.players.length;
        withRng(s, (rng) => dealRound(s, rng));
        pushEvent(s, { kind: 'deal', text: `Round ${s.round}. ${s.names[current(s)]} starts.` });
        return s;
      }
      if (s.roundWinner) illegal('The round is over');
      if (s.out.includes(pid)) illegal("You're out of this round");
      switch (move.type) {
        case 'play':
          withRng(s, (rng) => applyPlay(s, pid, move, rng));
          break;
        case 'draw':
          withRng(s, (rng) => applyDraw(s, pid, rng));
          break;
        case 'pass':
          if (current(s) !== pid) illegal("It's not your turn");
          if (s.drawn === null) illegal('Draw a card first');
          s.drawn = null;
          closeCatchWindow(s, pid);
          pushEvent(s, { kind: 'pass', by: pid, text: `${s.names[pid]} passed` });
          advance(s, 1);
          break;
        case 'declare': {
          const h = s.hands[pid].length;
          if (h === 2 && current(s) === pid) {
            s.declared[pid] = true;
          } else if (h === 1 && s.unsafe === pid) {
            s.declared[pid] = true;
            s.unsafe = null;
          } else illegal('You can only call last card when you are down to your last card');
          pushEvent(s, { kind: 'declare', by: pid, text: `${s.names[pid]}: LAST CARD!` });
          break;
        }
        case 'catch': {
          if (!s.unsafe || s.unsafe === pid || move.target !== s.unsafe) illegal('Nobody to catch right now');
          const victim = s.unsafe;
          s.unsafe = null;
          withRng(s, (rng) => giveCards(s, victim, CATCH_PENALTY, rng));
          pushEvent(s, {
            kind: 'catch',
            by: pid,
            target: victim,
            count: CATCH_PENALTY,
            text: `${s.names[pid]} caught ${s.names[victim]}! +${CATCH_PENALTY} cards`,
          });
          mercyCheck(s);
          break;
        }
        default:
          illegal('Unknown move');
      }
      return s;
    },

    viewFor(s, pid) {
      const isPlayer = s.players.includes(pid);
      const hand = isPlayer ? s.hands[pid] ?? [] : [];
      const playable = isPlayer ? hand.filter((c) => canPlayCard(s, pid, c)).map((c) => c.id) : [];
      const myTurn = isPlayer && current(s) === pid && !s.roundWinner && !s.winner && !s.out.includes(pid);
      return {
        variant: s.variant,
        opts: s.opts,
        me: pid,
        players: s.players.map((p) => ({
          id: p,
          cards: s.hands[p]?.length ?? 0,
          out: s.out.includes(p),
          declared: !!s.declared[p],
        })),
        hand,
        top: top(s),
        color: s.color,
        turn: current(s),
        dir: s.dir,
        pending: s.pending,
        pendingKind: s.pendingKind,
        drawPile: s.draw.length,
        discardCount: s.discard.length,
        drawn: myTurn ? s.drawn : null,
        unsafe: s.unsafe,
        playable,
        canDraw: myTurn && s.drawn === null,
        canPass: myTurn && s.drawn !== null,
        canDeclare:
          isPlayer &&
          !s.roundWinner &&
          ((hand.length === 2 && myTurn && !s.declared[pid]) || (hand.length === 1 && s.unsafe === pid)),
        canCatch: isPlayer && !!s.unsafe && s.unsafe !== pid && !s.out.includes(pid),
        round: s.round,
        points: s.points,
        roundWinner: s.roundWinner,
        winner: s.winner,
        events: s.events,
      };
    },

    isOver(s): GameResult | null {
      if (!s.winner) return null;
      const scores =
        s.opts.target > 0
          ? { ...s.points }
          : Object.fromEntries(s.players.map((p) => [p, s.out.includes(p) ? -99 : -(s.hands[p]?.length ?? 0)]));
      return { winners: [s.winner], scores, summary: `${s.names[s.winner]} emptied their hand` };
    },

    pendingActors(s) {
      if (s.winner || s.roundWinner) return [];
      return [current(s)];
    },

    scheduled(s): ScheduledMove<CCMove> | null {
      if (s.roundWinner && !s.winner) {
        return { playerId: s.roundWinner, move: { type: 'nextRound' }, delayMs: 6000, key: `next-${s.round}` };
      }
      return null;
    },

    standings(s) {
      const scores =
        s.opts.target > 0 ? { ...s.points } : Object.fromEntries(s.players.map((p) => [p, -(s.hands[p]?.length ?? 0)]));
      const best = Math.max(...Object.values(scores));
      return { winners: s.players.filter((p) => scores[p] === best && !s.out.includes(p)), scores };
    },

    botMove(s, pid) {
      return ccBot(s, pid);
    },
  };
  return mod;
}

// ---------------------------------------------------------------- bot

function favouriteColor(hand: CCCard[]): CCColor {
  const counts: Record<CCColor, number> = { r: 0, y: 0, g: 0, b: 0 };
  for (const c of hand) if (c.color !== 'w') counts[c.color] += 1 + (c.kind === 'num' ? 0 : 0.5);
  return CC_COLORS.reduce((a, b) => (counts[b] > counts[a] ? b : a), 'r' as CCColor);
}

export function ccBot(s: CCState, pid: string): CCMove {
  if (s.roundWinner) return { type: 'nextRound' };
  const hand = s.hands[pid];
  // Catch a forgetful player first
  if (s.unsafe && s.unsafe !== pid) return { type: 'catch', target: s.unsafe };
  // Bots usually remember to call last card (but not always: a little chaos is fun)
  const forgetful = (s.eventSeq * 7 + hand.length * 3 + pid.length) % 6 === 0;
  if (hand.length === 1 && s.unsafe === pid) return { type: 'declare' };
  if (hand.length === 2 && current(s) === pid && !s.declared[pid] && !forgetful) return { type: 'declare' };
  if (current(s) !== pid) {
    // only reachable for jump-ins; bots don't jump in
    return { type: 'pass' };
  }
  const playable = hand.filter((c) => canPlayCard(s, pid, c));
  if (s.drawn !== null) {
    const c = hand.find((x) => x.id === s.drawn);
    if (c && playable.includes(c)) return playMove(s, pid, c, hand);
    return { type: 'pass' };
  }
  if (playable.length === 0) return { type: 'draw' };

  const next = nextPlayerId(s);
  const nextCount = s.hands[next]?.length ?? 7;
  const fav = favouriteColor(hand);
  const scored = playable.map((c) => {
    let score = 0;
    const v = drawValue(c.kind);
    if (s.pending > 0) score = 100 - v; // stack with the smallest card that works
    else {
      if (c.kind === 'num') score = 10 + (c.n ?? 0) * 0.3;
      if (c.color === fav) score += 4;
      if (!isWild(c) && c.kind !== 'num') score += nextCount <= 3 ? 12 : 6;
      if (isWild(c)) score -= hand.length > 3 ? 12 : -2; // save wilds unless nearly out
      if (v > 0) score += nextCount <= 2 ? 15 : v;
      if (c.kind === 'discardAll') score += hand.filter((x) => x.color === c.color).length * 3;
      if (s.opts.sevenZero && c.kind === 'num' && c.n === 7) {
        const smallest = Math.min(...active(s).filter((p) => p !== pid).map((p) => s.hands[p].length));
        score += hand.length - smallest > 1 ? 15 : -10;
      }
    }
    return { c, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return playMove(s, pid, scored[0].c, hand);
}

function playMove(s: CCState, pid: string, c: CCCard, hand: CCCard[]): CCMove {
  const m: CCMove = { type: 'play', cardId: c.id };
  if (isWild(c)) m.color = favouriteColor(hand.filter((x) => x.id !== c.id));
  if (s.opts.sevenZero && c.kind === 'num' && c.n === 7) {
    const others = active(s).filter((p) => p !== pid);
    m.target = others.reduce((a, b) => (s.hands[b].length < s.hands[a].length ? b : a), others[0]);
  }
  return m;
}
