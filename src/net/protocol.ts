import type { GameResult, PlayerInfo } from '../core/types';

export const PROTOCOL_VERSION = 1;
export const PEER_PREFIX = 'adda-arcade-';
export const MAX_SEATS = 10;
export const MAX_MESSAGE_BYTES = 16_000;

export interface Profile {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

export interface Seat extends PlayerInfo {
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  /** A disconnected human whose turns are being played by a bot. */
  botControlled: boolean;
}

export interface ScoreLine {
  wins: number;
  played: number;
}

export interface LobbyState {
  code: string;
  hostId: string;
  seats: Seat[];
  gameId: string;
  options: Record<string, Record<string, unknown>>;
  phase: 'lobby' | 'playing' | 'results';
  matchId: number;
  /** Seat ids taking part in the current/last game, in seat order. */
  gamePlayers: string[];
  scoreboard: Record<string, ScoreLine>;
  lastResult: (GameResult & { gameId: string; endedEarly?: boolean }) | null;
  /** Names of everyone who has ever sat down tonight (for the scoreboard after they leave). */
  names: Record<string, { name: string; avatar: string; color: string }>;
}

export type ClientMsg =
  | { t: 'hello'; v: number; profile: Profile }
  | { t: 'move'; matchId: number; seq: number; move: unknown }
  | { t: 'react'; emoji: string }
  | { t: 'leave' }
  | { t: 'ping'; ts: number };

export type HostMsg =
  | { t: 'welcome'; playerId: string; code: string }
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'view'; matchId: number; gameId: string; view: unknown }
  | { t: 'moveError'; seq: number; message: string }
  | { t: 'react'; from: string; emoji: string; id: number }
  | { t: 'kicked'; reason: string }
  | { t: 'reject'; reason: string }
  | { t: 'closed'; reason: string }
  | { t: 'pong'; ts: number };

export const REACTIONS = ['😂', '🔥', '😭', '😤', '👏', '🫡', '💀', '🙏'] as const;
export const TAUNTS = ['Bhai, seriously?', 'GG', 'Too easy', 'Lucky!', 'Hurry up!', 'Not again…'] as const;

export function codeToPeerId(code: string): string {
  return PEER_PREFIX + code;
}

/** Accepts "ADDA-4821", "adda 4821", "4821" or a full join link. Returns the 4 digits or null. */
export function normalizeCode(input: string): string | null {
  const trimmed = input.trim();
  const fromLink = trimmed.match(/\/join\/(\d{4})/);
  if (fromLink) return fromLink[1];
  const digits = trimmed.replace(/^adda[\s-]*/i, '').replace(/\D/g, '');
  return digits.length === 4 ? digits : null;
}

export function displayCode(code: string): string {
  return `ADDA-${code}`;
}

export function joinLink(code: string, origin = typeof location !== 'undefined' ? location.origin : 'https://adda-arcade.vercel.app'): string {
  return `${origin}/join/${code}`;
}

export function randomCode(): string {
  const a = new Uint16Array(1);
  crypto.getRandomValues(a);
  return String(1000 + (a[0] % 9000));
}

// ------------------------------------------------------------- validation

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function cleanString(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  // strip control characters from names
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!s || s.length > max) return null;
  return s;
}

/** Validate and normalise a message from a client. Returns null for anything malformed. */
export function parseClientMsg(raw: unknown): ClientMsg | null {
  let data = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_MESSAGE_BYTES) return null;
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isObj(data) || typeof data.t !== 'string') return null;
  switch (data.t) {
    case 'hello': {
      if (typeof data.v !== 'number' || !isObj(data.profile)) return null;
      const p = data.profile;
      const id = cleanString(p.id, 64);
      const name = cleanString(p.name, 20);
      const avatar = cleanString(p.avatar, 16);
      const color = typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : null;
      if (!id || !name || !avatar || !color) return null;
      return { t: 'hello', v: data.v, profile: { id, name, avatar, color } };
    }
    case 'move':
      if (typeof data.matchId !== 'number' || typeof data.seq !== 'number' || !isObj(data.move)) return null;
      if (typeof (data.move as Record<string, unknown>).type !== 'string') return null;
      return { t: 'move', matchId: data.matchId, seq: data.seq, move: data.move };
    case 'react': {
      const emoji = cleanString(data.emoji, 24);
      if (!emoji || ![...REACTIONS, ...TAUNTS].includes(emoji as never)) return null;
      return { t: 'react', emoji };
    }
    case 'leave':
      return { t: 'leave' };
    case 'ping':
      return typeof data.ts === 'number' ? { t: 'ping', ts: data.ts } : null;
    default:
      return null;
  }
}
