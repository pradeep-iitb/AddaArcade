import type { GameModule, PlayerInfo, ScheduledMove } from '../../core/types';
import { illegal } from '../../core/types';
import type { RNG, RngState } from '../../core/rng';
import { withRng } from '../../core/rng';
import { clone, pushEvent, type GameEvent } from '../../core/events';

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export interface LudoOptions {
  /** Seconds per action before auto-play (0 = off). */
  turnTimer: number;
}

export type LudoMove = { type: 'roll' } | { type: 'move'; token: number };

/** Token progress: -1 = in base, 0..50 main track (relative to own start), 51..55 home lane, 56 = home. */
export const BASE = -1;
export const LAST_TRACK = 50;
export const HOME = 56;

export const START_INDEX: Record<LudoColor, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
/** Absolute track squares where nobody can be captured: four start squares + four stars. */
export const SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47];

export interface LudoState {
  opts: LudoOptions;
  players: string[];
  names: Record<string, string>;
  colors: Record<string, LudoColor>;
  tokens: Record<string, number[]>;
  turn: number;
  phase: 'roll' | 'move' | 'over';
  dice: number | null;
  sixes: number;
  step: number;
  winner: string | null;
  lastMove: { player: string; token: number; from: number; to: number; captured: { player: string; token: number }[] } | null;
  events: GameEvent[];
  eventSeq: number;
  rng: RngState;
}

export interface LudoView {
  me: string;
  opts: LudoOptions;
  players: string[];
  colors: Record<string, LudoColor>;
  tokens: Record<string, number[]>;
  turn: string;
  phase: LudoState['phase'];
  dice: number | null;
  step: number;
  /** Token indexes I can move now. */
  movable: number[];
  canRoll: boolean;
  winner: string | null;
  lastMove: LudoState['lastMove'];
  events: GameEvent[];
}

export function colorsFor(count: number): LudoColor[] {
  if (count === 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

/** Absolute track square for a progress value, or null when off the shared track. */
export function absSquare(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > LAST_TRACK) return null;
  return (START_INDEX[color] + progress) % 52;
}

export function canMoveToken(progress: number, dice: number): boolean {
  if (progress === BASE) return dice === 6;
  if (progress >= HOME) return false;
  return progress + dice <= HOME;
}

function movableTokens(s: LudoState, pid: string): number[] {
  if (s.phase !== 'move' || s.dice === null || s.players[s.turn] !== pid) return [];
  return s.tokens[pid].map((p, i) => (canMoveToken(p, s.dice as number) ? i : -1)).filter((i) => i >= 0);
}

/** Moves that lead to different outcomes (all base tokens are equivalent, as are stacked tokens). */
function distinctMoves(s: LudoState, pid: string): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const i of movableTokens(s, pid)) {
    const p = s.tokens[pid][i];
    if (!seen.has(p)) {
      seen.add(p);
      out.push(i);
    }
  }
  return out;
}

function nextTurn(s: LudoState): void {
  s.turn = (s.turn + 1) % s.players.length;
  s.phase = 'roll';
  s.dice = null;
  s.sixes = 0;
}

function roll(s: LudoState, pid: string, rng: RNG): void {
  const d = rng.int(6) + 1;
  s.dice = d;
  pushEvent(s, { kind: 'roll', by: pid, count: d, text: `${s.names[pid]} rolled ${d}` });
  if (d === 6) {
    s.sixes += 1;
    if (s.sixes === 3) {
      pushEvent(s, { kind: 'forfeit', by: pid, text: `Three 6s in a row — ${s.names[pid]} loses the turn` });
      nextTurn(s);
      return;
    }
  }
  if (movableTokens({ ...s, phase: 'move' }, pid).length === 0) {
    if (d === 6) {
      s.phase = 'roll'; // still gets the bonus roll
      s.dice = d;
      return;
    }
    pushEvent(s, { kind: 'nomove', by: pid, text: `${s.names[pid]} can't move` });
    nextTurn(s);
    return;
  }
  s.phase = 'move';
}

function moveToken(s: LudoState, pid: string, token: number): void {
  const dice = s.dice as number;
  const color = s.colors[pid];
  const from = s.tokens[pid][token];
  const to = from === BASE ? 0 : from + dice;
  s.tokens[pid][token] = to;
  const captured: { player: string; token: number }[] = [];
  const sq = absSquare(color, to);
  if (sq !== null && !SAFE_SQUARES.includes(sq)) {
    for (const other of s.players) {
      if (other === pid) continue;
      s.tokens[other].forEach((p, i) => {
        if (absSquare(s.colors[other], p) === sq) {
          s.tokens[other][i] = BASE;
          captured.push({ player: other, token: i });
        }
      });
    }
  }
  s.lastMove = { player: pid, token, from, to, captured };
  if (captured.length) {
    const victims = [...new Set(captured.map((c) => s.names[c.player]))].join(' & ');
    pushEvent(s, { kind: 'capture', by: pid, text: `${s.names[pid]} sent ${victims} home!` });
  } else if (to === HOME) {
    pushEvent(s, { kind: 'home', by: pid, text: `${s.names[pid]} got a token home` });
  } else if (from === BASE) {
    pushEvent(s, { kind: 'enter', by: pid, text: `${s.names[pid]} is out of base` });
  } else {
    pushEvent(s, { kind: 'move', by: pid, text: `${s.names[pid]} moved ${dice}` });
  }
  if (s.tokens[pid].every((p) => p === HOME)) {
    s.winner = pid;
    s.phase = 'over';
    pushEvent(s, { kind: 'win', by: pid, text: `${s.names[pid]} got all four home and wins!` });
    return;
  }
  const bonus = dice === 6 || captured.length > 0 || to === HOME;
  if (bonus) {
    s.phase = 'roll';
    s.dice = null;
    if (dice !== 6) s.sixes = 0;
  } else {
    nextTurn(s);
  }
}

// ---------------------------------------------------------------- bot

function threatened(s: LudoState, pid: string, sq: number): boolean {
  if (SAFE_SQUARES.includes(sq)) return false;
  for (const other of s.players) {
    if (other === pid) continue;
    for (const p of s.tokens[other]) {
      const os = absSquare(s.colors[other], p);
      if (os === null) continue;
      const dist = (sq - os + 52) % 52;
      if (dist >= 1 && dist <= 6) return true;
    }
  }
  return false;
}

export function ludoBot(s: LudoState, pid: string): LudoMove {
  if (s.phase === 'roll') return { type: 'roll' };
  const moves = movableTokens(s, pid);
  const color = s.colors[pid];
  const dice = s.dice as number;
  let best = moves[0];
  let bestScore = -Infinity;
  for (const i of moves) {
    const from = s.tokens[pid][i];
    const to = from === BASE ? 0 : from + dice;
    const sq = absSquare(color, to);
    let score = to / 10;
    if (to === HOME) score += 40;
    if (from === BASE) score += 30;
    if (sq !== null && !SAFE_SQUARES.includes(sq)) {
      for (const other of s.players)
        if (other !== pid && s.tokens[other].some((p) => absSquare(s.colors[other], p) === sq)) score += 60;
    }
    if (sq !== null && SAFE_SQUARES.includes(sq)) score += 12;
    if (to > LAST_TRACK) score += 10;
    const fromSq = absSquare(color, from);
    if (fromSq !== null && threatened(s, pid, fromSq)) score += 15;
    if (sq !== null && threatened(s, pid, sq)) score -= 20;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return { type: 'move', token: best };
}

// ---------------------------------------------------------------- module

export const ludo: GameModule<LudoState, LudoMove, LudoView, LudoOptions> = {
  id: 'ludo',
  name: 'Ludo',
  tagline: 'Roll a six, race home, send them back',
  minPlayers: 2,
  maxPlayers: 4,
  supportsBots: true,
  defaultOptions: { turnTimer: 0 },
  optionSpecs: [
    {
      key: 'turnTimer',
      type: 'select',
      label: 'Turn timer',
      help: 'Auto-plays when time runs out',
      choices: [
        { value: 0, label: 'Off' },
        { value: 15, label: '15 seconds' },
        { value: 30, label: '30 seconds' },
      ],
    },
  ],

  setup(players: PlayerInfo[], options: LudoOptions, rng: RNG): LudoState {
    const cols = colorsFor(players.length);
    const s: LudoState = {
      opts: { ...ludo.defaultOptions, ...options },
      players: players.map((p) => p.id),
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      colors: Object.fromEntries(players.map((p, i) => [p.id, cols[i]])),
      tokens: Object.fromEntries(players.map((p) => [p.id, [BASE, BASE, BASE, BASE]])),
      turn: rng.int(players.length),
      phase: 'roll',
      dice: null,
      sixes: 0,
      step: 0,
      winner: null,
      lastMove: null,
      events: [],
      eventSeq: 0,
      rng: rng.state(),
    };
    pushEvent(s, { kind: 'deal', text: `${s.names[s.players[s.turn]]} rolls first` });
    return s;
  },

  legalMoves(s, pid) {
    if (s.phase === 'over' || s.players[s.turn] !== pid) return [];
    if (s.phase === 'roll') return [{ type: 'roll' }];
    return movableTokens(s, pid).map((token) => ({ type: 'move', token }));
  },

  applyMove(state, pid, move) {
    if (!state.players.includes(pid)) illegal("You're not in this game");
    if (state.phase === 'over') illegal('The game is over');
    if (state.players[state.turn] !== pid) illegal("It's not your turn");
    const s = clone(state);
    s.step += 1;
    if (move.type === 'roll') {
      if (s.phase !== 'roll') illegal('Move a token first');
      withRng(s, (rng) => roll(s, pid, rng));
      return s;
    }
    if (move.type === 'move') {
      if (s.phase !== 'move') illegal('Roll the dice first');
      if (!movableTokens(s, pid).includes(move.token)) {
        const p = s.tokens[pid][move.token];
        if (p === BASE) illegal('You need a 6 to leave base');
        if (p !== undefined && p + (s.dice ?? 0) > HOME) illegal('You need the exact number to get home');
        illegal("That token can't move");
      }
      moveToken(s, pid, move.token);
      return s;
    }
    illegal('Unknown move');
  },

  viewFor(s, pid) {
    return {
      me: pid,
      opts: s.opts,
      players: s.players,
      colors: s.colors,
      tokens: s.tokens,
      turn: s.players[s.turn],
      phase: s.phase,
      dice: s.dice,
      step: s.step,
      movable: movableTokens(s, pid),
      canRoll: s.phase === 'roll' && s.players[s.turn] === pid,
      winner: s.winner,
      lastMove: s.lastMove,
      events: s.events,
    };
  },

  isOver(s) {
    if (!s.winner) return null;
    const scores = Object.fromEntries(s.players.map((p) => [p, s.tokens[p].filter((t) => t === HOME).length]));
    return { winners: [s.winner], scores, summary: `${s.names[s.winner]} got all four tokens home` };
  },

  standings(s) {
    const scores = Object.fromEntries(
      s.players.map((p) => [p, s.tokens[p].reduce((a, t) => a + Math.max(0, t + 1), 0)]),
    );
    const best = Math.max(...Object.values(scores));
    return { winners: s.players.filter((p) => scores[p] === best), scores };
  },

  pendingActors(s) {
    if (s.phase === 'over') return [];
    return [s.players[s.turn]];
  },

  scheduled(s): ScheduledMove<LudoMove> | null {
    if (s.phase === 'over') return null;
    const pid = s.players[s.turn];
    if (s.phase === 'move') {
      const distinct = distinctMoves(s, pid);
      if (distinct.length === 1)
        return { playerId: pid, move: { type: 'move', token: distinct[0] }, delayMs: 650, key: `auto-${s.step}` };
    }
    if (s.opts.turnTimer > 0) {
      return { playerId: pid, move: ludoBot(s, pid), delayMs: s.opts.turnTimer * 1000, key: `timer-${s.step}` };
    }
    return null;
  },

  botMove(s, pid) {
    return ludoBot(s, pid);
  },
};
