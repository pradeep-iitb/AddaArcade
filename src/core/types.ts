import type { RNG } from './rng';

/** Public info about a seat at the table. */
export interface PlayerInfo {
  id: string;
  name: string;
  avatar: string; // emoji
  color: string; // hex
  isBot?: boolean;
}

export interface GameResult {
  winners: string[];
  scores?: Record<string, number>;
  /** Optional one-line summary shown on the results screen, e.g. "Asha went out first". */
  summary?: string;
}

/** A move the host should apply on its own after a delay (auto-advance, turn timers). */
export interface ScheduledMove<Move> {
  playerId: string;
  move: Move;
  delayMs: number;
  /** Stable key so the host doesn't reschedule the same timer on every state broadcast. */
  key: string;
}

/** Describes one house-rule option for the lobby UI. */
export type OptionSpec =
  | { key: string; label: string; help?: string; type: 'toggle' }
  | { key: string; label: string; help?: string; type: 'select'; choices: { value: number | string; label: string }[] };

/**
 * Every game is a pure module behind this interface. The host runs it; clients only ever see
 * the result of viewFor(). applyMove must not mutate its input.
 */
export interface GameModule<State, Move, PlayerView, Options> {
  id: string;
  name: string;
  tagline: string;
  minPlayers: number;
  maxPlayers: number;
  /** Bots can be added in the lobby. */
  supportsBots: boolean;
  /** If true, empty seats up to minPlayers/maxPlayers are filled with bots at start. */
  fillWithBots?: number;
  defaultOptions: Options;
  optionSpecs: OptionSpec[];
  setup(players: PlayerInfo[], options: Options, rng: RNG): State;
  legalMoves(state: State, playerId: string): Move[];
  /** Throws an Error with a human-readable message on an illegal move. */
  applyMove(state: State, playerId: string, move: Move): State;
  viewFor(state: State, playerId: string): PlayerView;
  isOver(state: State): null | GameResult;
  botMove?(state: State, playerId: string): Move;
  /** Players the game is currently waiting on (used to drive bots and disconnected seats). */
  pendingActors(state: State): string[];
  /** Optional auto-advance (next round, turn timer, forced single moves). */
  scheduled?(state: State): ScheduledMove<Move> | null;
  /** How long a bot waits before acting in this state (default per game). */
  botDelayMs?(state: State): number;
  /** Standings if the host ends the game early (e.g. poker chip leader). */
  standings?(state: State): GameResult;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameModule = GameModule<any, any, any, any>;

export class IllegalMoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalMoveError';
  }
}

export function illegal(message: string): never {
  throw new IllegalMoveError(message);
}
