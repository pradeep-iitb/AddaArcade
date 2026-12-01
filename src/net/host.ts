import { createRng } from '../core/rng';
import type { AnyGameModule, PlayerInfo } from '../core/types';
import { getGame, seatCheck, GAMES } from '../games/registry';
import {
  MAX_SEATS,
  PROTOCOL_VERSION,
  parseClientMsg,
  type HostMsg,
  type LobbyState,
  type Profile,
  type Seat,
} from './protocol';

/** A connection to one client, abstracted so the host logic can be tested without WebRTC. */
export interface Link {
  id: string;
  send(msg: HostMsg): void;
  close(): void;
}

export interface HostCallbacks {
  onLobby(lobby: LobbyState): void;
  onView(view: unknown, matchId: number, gameId: string): void;
  onReaction(from: string, emoji: string, id: number): void;
  onPersist?(snapshot: HostSnapshot): void;
  onNotice?(text: string): void;
}

export interface HostSnapshot {
  v: 1;
  code: string;
  hostId: string;
  lobby: LobbyState;
  state: unknown;
  savedAt: number;
}

interface LinkInfo {
  link: Link;
  playerId: string | null;
  lastSeq: number;
  recent: number[];
  invalid: number;
}

export const RECONNECT_GRACE_MS = 20_000;

const BOT_NAMES = ['Chotu', 'Pappu', 'Guddu', 'Bunty', 'Pinky', 'Tinku', 'Golu', 'Munna', 'Dolly', 'Rinku'];
const BOT_AVATARS = ['🤖', '👾', '🦾', '🛸', '🧠', '🎲', '🃏', '🪅', '🦉', '🐯'];
const BOT_COLORS = ['#7dd3c0', '#f0b45b', '#e58fa8', '#8fb6f0', '#c2d68a', '#f09a7a', '#b5a1e0', '#9ad7e8', '#e8c27a', '#a3e0a8'];

const BOT_DELAY: Record<string, number> = { colorclash: 950, nomercy: 950, callbreak: 850, poker: 1200, ludo: 750 };

function defaultOptions(): Record<string, Record<string, unknown>> {
  return Object.fromEntries(GAMES.map((g) => [g.id, { ...(g.defaultOptions as Record<string, unknown>) }]));
}

export class RoomHost {
  lobby: LobbyState;
  state: unknown = null;
  private links = new Map<string, LinkInfo>();
  private playerLink = new Map<string, string>();
  private sentViews = new Map<string, string>();
  private sentLobby = '';
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private schedTimer: ReturnType<typeof setTimeout> | null = null;
  private schedKey = '';
  private graceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastReact = new Map<string, number>();
  private reactSeq = 0;
  private banned = new Set<string>();
  private destroyed = false;
  private localSeq = 0;

  constructor(
    code: string,
    private host: Profile,
    private cb: HostCallbacks,
    saved?: HostSnapshot,
  ) {
    if (saved && saved.code === code && saved.hostId === host.id) {
      this.lobby = saved.lobby;
      this.state = saved.state;
      for (const seat of this.lobby.seats) {
        if (seat.isBot || seat.isHost) continue;
        seat.connected = false;
        this.startGrace(seat.id);
      }
      const me = this.seat(host.id);
      if (me) me.connected = true;
    } else {
      this.lobby = {
        code,
        hostId: host.id,
        seats: [{ ...host, isHost: true, isBot: false, connected: true, botControlled: false }],
        gameId: 'colorclash',
        options: defaultOptions(),
        phase: 'lobby',
        matchId: 0,
        gamePlayers: [],
        scoreboard: {},
        lastResult: null,
        names: { [host.id]: { name: host.name, avatar: host.avatar, color: host.color } },
      };
    }
    // make sure options exist for every game (older snapshots)
    const defs = defaultOptions();
    for (const id of Object.keys(defs)) this.lobby.options[id] = { ...defs[id], ...(this.lobby.options[id] ?? {}) };
    queueMicrotask(() => this.afterChange());
  }

  // ------------------------------------------------------------- helpers

  get game(): AnyGameModule {
    return getGame(this.lobby.gameId);
  }

  private seat(id: string): Seat | undefined {
    return this.lobby.seats.find((s) => s.id === id);
  }

  private sendTo(playerId: string, msg: HostMsg): void {
    const linkId = this.playerLink.get(playerId);
    if (!linkId) return;
    this.links.get(linkId)?.link.send(msg);
  }

  private broadcast(msg: HostMsg): void {
    for (const info of this.links.values()) if (info.playerId) info.link.send(msg);
  }

  private isAuto(id: string): boolean {
    const s = this.seat(id);
    return !!s && (s.isBot || s.botControlled);
  }

  // ------------------------------------------------------------- connections

  attach(link: Link): void {
    if (this.destroyed) return link.close();
    this.links.set(link.id, { link, playerId: null, lastSeq: -1, recent: [], invalid: 0 });
  }

  detach(linkId: string): void {
    const info = this.links.get(linkId);
    this.links.delete(linkId);
    if (!info?.playerId) return;
    const pid = info.playerId;
    if (this.playerLink.get(pid) !== linkId) return; // an older link for someone who already reconnected
    this.playerLink.delete(pid);
    this.sentViews.delete(pid);
    const seat = this.seat(pid);
    if (!seat) return;
    seat.connected = false;
    this.cb.onNotice?.(`${seat.name} disconnected`);
    this.startGrace(pid);
    this.afterChange();
  }

  private startGrace(pid: string): void {
    clearTimeout(this.graceTimers.get(pid));
    this.graceTimers.set(
      pid,
      setTimeout(() => {
        const seat = this.seat(pid);
        if (!seat || seat.connected) return;
        if (this.lobby.phase === 'playing' && this.lobby.gamePlayers.includes(pid)) {
          seat.botControlled = true;
          this.cb.onNotice?.(`A bot is playing for ${seat.name} until they’re back`);
          this.afterChange();
        }
      }, RECONNECT_GRACE_MS),
    );
  }

  receive(linkId: string, raw: unknown): void {
    const info = this.links.get(linkId);
    if (!info || this.destroyed) return;
    const now = Date.now();
    info.recent = info.recent.filter((t) => now - t < 2000);
    info.recent.push(now);
    if (info.recent.length > 40) return; // flood: drop silently
    const msg = parseClientMsg(raw);
    if (!msg) {
      if (++info.invalid > 20) info.link.close();
      return;
    }
    if (msg.t === 'ping') return info.link.send({ t: 'pong', ts: msg.ts });
    if (msg.t === 'hello') return this.hello(info, msg.v, msg.profile);
    const pid = info.playerId;
    if (!pid) return;
    switch (msg.t) {
      case 'move': {
        if (msg.seq <= info.lastSeq) return; // duplicate or replay
        info.lastSeq = msg.seq;
        const err = this.applyPlayerMove(pid, msg.matchId, msg.move);
        if (err) info.link.send({ t: 'moveError', seq: msg.seq, message: err });
        return;
      }
      case 'react':
        return this.relayReaction(pid, msg.emoji);
      case 'leave':
        return this.playerLeft(pid, linkId);
    }
  }

  private hello(info: LinkInfo, v: number, profile: Profile): void {
    if (v !== PROTOCOL_VERSION) {
      info.link.send({ t: 'reject', reason: 'The host is on a different version of Adda Arcade. Refresh both phones.' });
      return info.link.close();
    }
    if (profile.id === this.host.id) {
      info.link.send({ t: 'reject', reason: 'This phone is already the host of this room.' });
      return info.link.close();
    }
    if (this.banned.has(profile.id)) {
      info.link.send({ t: 'kicked', reason: 'The host removed you from this room.' });
      return info.link.close();
    }
    let seat = this.seat(profile.id);
    if (!seat) {
      if (this.lobby.seats.length >= MAX_SEATS) {
        info.link.send({ t: 'reject', reason: `This room is full (${MAX_SEATS} seats).` });
        return info.link.close();
      }
      seat = { ...profile, isHost: false, isBot: false, connected: true, botControlled: false };
      this.lobby.seats.push(seat);
      this.cb.onNotice?.(`${profile.name} joined`);
    } else {
      if (seat.isBot) {
        info.link.send({ t: 'reject', reason: 'That seat belongs to a bot now.' });
        return info.link.close();
      }
      if (this.lobby.phase !== 'playing') {
        seat.name = profile.name;
        seat.avatar = profile.avatar;
        seat.color = profile.color;
      }
      if (!seat.connected) this.cb.onNotice?.(`${seat.name} is back`);
      seat.connected = true;
      seat.botControlled = false;
      clearTimeout(this.graceTimers.get(seat.id));
    }
    this.lobby.names[seat.id] = { name: seat.name, avatar: seat.avatar, color: seat.color };
    // newest connection wins
    const old = this.playerLink.get(seat.id);
    if (old && old !== info.link.id) {
      const oldInfo = this.links.get(old);
      this.links.delete(old);
      oldInfo?.link.close();
    }
    info.playerId = seat.id;
    info.lastSeq = -1;
    this.playerLink.set(seat.id, info.link.id);
    this.sentViews.delete(seat.id);
    info.link.send({ t: 'welcome', playerId: seat.id, code: this.lobby.code });
    this.sentLobby = ''; // force a lobby push to everyone (new seat or connection state)
    this.afterChange();
  }

  private playerLeft(pid: string, linkId: string): void {
    const seat = this.seat(pid);
    if (!seat) return;
    if (this.lobby.phase === 'playing' && this.lobby.gamePlayers.includes(pid)) {
      seat.connected = false;
      seat.botControlled = true;
      this.cb.onNotice?.(`${seat.name} left — a bot takes their seat`);
    } else {
      this.lobby.seats = this.lobby.seats.filter((s) => s.id !== pid);
      this.cb.onNotice?.(`${seat.name} left`);
    }
    this.playerLink.delete(pid);
    const info = this.links.get(linkId);
    this.links.delete(linkId);
    info?.link.close();
    this.afterChange();
  }

  private relayReaction(from: string, emoji: string): void {
    const now = Date.now();
    if (now - (this.lastReact.get(from) ?? 0) < 600) return;
    this.lastReact.set(from, now);
    const id = ++this.reactSeq;
    this.broadcast({ t: 'react', from, emoji, id });
    this.cb.onReaction(from, emoji, id);
  }

  // ------------------------------------------------------------- host-only actions

  react(emoji: string): void {
    this.relayReaction(this.host.id, emoji);
  }

  setGame(gameId: string): void {
    if (this.lobby.phase === 'playing') return;
    getGame(gameId);
    this.lobby.gameId = gameId;
    this.afterChange();
  }

  setOption(key: string, value: unknown): void {
    if (this.lobby.phase === 'playing') return;
    const spec = this.game.optionSpecs.find((s) => s.key === key);
    if (!spec) return;
    if (spec.type === 'toggle' && typeof value !== 'boolean') return;
    if (spec.type === 'select' && !spec.choices.some((c) => c.value === value)) return;
    const opts = { ...this.lobby.options[this.lobby.gameId], [key]: value };
    if (this.lobby.gameId === 'poker' && key === 'bigBlind') opts.smallBlind = Math.floor(Number(value) / 2);
    this.lobby.options[this.lobby.gameId] = opts;
    this.afterChange();
  }

  addBot(): string | null {
    if (this.lobby.phase === 'playing') return 'Wait for the game to end';
    if (this.lobby.seats.length >= MAX_SEATS) return 'The room is full';
    const used = new Set(this.lobby.seats.map((s) => s.name));
    const i = BOT_NAMES.findIndex((n) => !used.has(`${n} Bot`));
    const k = i < 0 ? this.lobby.seats.length : i;
    const id = `bot-${Date.now().toString(36)}-${k}`;
    const seat: Seat = {
      id,
      name: `${BOT_NAMES[k % BOT_NAMES.length]} Bot`,
      avatar: BOT_AVATARS[k % BOT_AVATARS.length],
      color: BOT_COLORS[k % BOT_COLORS.length],
      isBot: true,
      isHost: false,
      connected: true,
      botControlled: false,
    };
    this.lobby.seats.push(seat);
    this.lobby.names[id] = { name: seat.name, avatar: seat.avatar, color: seat.color };
    this.afterChange();
    return null;
  }

  kick(id: string): void {
    const seat = this.seat(id);
    if (!seat || seat.isHost) return;
    if (!seat.isBot) {
      this.banned.add(id);
      this.sendTo(id, { t: 'kicked', reason: 'The host removed you from this room.' });
      const linkId = this.playerLink.get(id);
      if (linkId) {
        this.links.get(linkId)?.link.close();
        this.links.delete(linkId);
      }
      this.playerLink.delete(id);
    }
    if (this.lobby.phase === 'playing' && this.lobby.gamePlayers.includes(id)) {
      // keep the game going: the seat is taken over by a bot
      seat.isBot = true;
      seat.connected = true;
      seat.botControlled = false;
      seat.name = `${seat.name} (bot)`;
    } else {
      this.lobby.seats = this.lobby.seats.filter((s) => s.id !== id);
    }
    this.afterChange();
  }

  /** Returns an error message, or null when the game started. */
  start(): string | null {
    if (this.lobby.phase === 'playing') return 'A game is already running';
    const game = this.game;
    let seats = this.lobby.seats.filter((s) => s.isBot || s.connected);
    const humans = seats.filter((s) => !s.isBot).length;
    const bots = seats.length - humans;
    const problem = seatCheck(game.id, humans, bots);
    if (problem) return problem;
    if (game.fillWithBots) {
      while (seats.length < game.fillWithBots) {
        const err = this.addBot();
        if (err) return err;
        seats = this.lobby.seats.filter((s) => s.isBot || s.connected);
      }
      seats = seats.slice(0, game.fillWithBots);
    }
    const players: PlayerInfo[] = seats.map((s) => ({ id: s.id, name: s.name, avatar: s.avatar, color: s.color, isBot: s.isBot }));
    try {
      this.state = game.setup(players, this.lobby.options[game.id], createRng());
    } catch (e) {
      return (e as Error).message;
    }
    for (const s of this.lobby.seats) s.botControlled = false;
    this.lobby.matchId += 1;
    this.lobby.phase = 'playing';
    this.lobby.gamePlayers = players.map((p) => p.id);
    this.lobby.lastResult = null;
    this.sentViews.clear();
    this.afterChange();
    return null;
  }

  endGame(): void {
    if (this.lobby.phase !== 'playing' || !this.state) return;
    const game = this.game;
    const res = game.standings?.(this.state) ?? { winners: [] };
    this.recordResult({ ...res, gameId: game.id, endedEarly: true, summary: res.summary ?? 'Ended by the host' });
    this.afterChange();
  }

  backToLobby(): void {
    if (this.lobby.phase === 'playing') return;
    this.lobby.phase = 'lobby';
    this.state = null;
    // drop humans who never came back
    this.lobby.seats = this.lobby.seats.filter((s) => s.isBot || s.connected || s.isHost);
    this.afterChange();
  }

  /** The host's own move. Returns an error message for illegal moves. */
  localMove(move: unknown): string | null {
    return this.applyPlayerMove(this.host.id, this.lobby.matchId, move);
  }

  destroy(reason = 'The host closed the room.'): void {
    this.destroyed = true;
    this.broadcast({ t: 'closed', reason });
    for (const info of this.links.values()) info.link.close();
    this.links.clear();
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.schedTimer) clearTimeout(this.schedTimer);
    for (const t of this.graceTimers.values()) clearTimeout(t);
  }

  // ------------------------------------------------------------- game loop

  private applyPlayerMove(pid: string, matchId: number, move: unknown): string | null {
    if (this.lobby.phase !== 'playing' || !this.state) return 'No game is running';
    if (matchId !== this.lobby.matchId) return 'That game has ended';
    if (!this.lobby.gamePlayers.includes(pid)) return 'You’re watching this game';
    try {
      this.state = this.game.applyMove(this.state, pid, move);
    } catch (e) {
      return (e as Error).message || 'Illegal move';
    }
    this.localSeq++;
    this.afterChange();
    return null;
  }

  private recordResult(res: NonNullable<LobbyState['lastResult']>): void {
    this.lobby.phase = 'results';
    this.lobby.lastResult = res;
    for (const p of this.lobby.gamePlayers) {
      const line = (this.lobby.scoreboard[p] ??= { wins: 0, played: 0 });
      line.played += 1;
      if (res.winners.includes(p)) line.wins += 1;
    }
  }

  private afterChange(): void {
    if (this.destroyed) return;
    const game = this.game;
    if (this.lobby.phase === 'playing' && this.state) {
      const over = game.isOver(this.state);
      if (over) this.recordResult({ ...over, gameId: game.id });
    }
    // lobby
    const lobbyJson = JSON.stringify(this.lobby);
    if (lobbyJson !== this.sentLobby) {
      this.sentLobby = lobbyJson;
      this.broadcast({ t: 'lobby', lobby: this.lobby });
      this.cb.onLobby(structuredClone(this.lobby));
    }
    // views
    if (this.state && this.lobby.phase !== 'lobby') {
      const recipients = new Set<string>([this.host.id, ...this.playerLink.keys()]);
      for (const pid of recipients) {
        const view = game.viewFor(this.state, pid);
        const json = JSON.stringify(view);
        if (this.sentViews.get(pid) === json) continue;
        this.sentViews.set(pid, json);
        if (pid === this.host.id) this.cb.onView(view, this.lobby.matchId, game.id);
        else this.sendTo(pid, { t: 'view', matchId: this.lobby.matchId, gameId: game.id, view });
      }
    }
    this.scheduleAutomation();
    this.cb.onPersist?.({
      v: 1,
      code: this.lobby.code,
      hostId: this.host.id,
      lobby: this.lobby,
      state: this.state,
      savedAt: Date.now(),
    });
  }

  private scheduleAutomation(): void {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.lobby.phase !== 'playing' || !this.state) {
      if (this.schedTimer) clearTimeout(this.schedTimer);
      this.schedTimer = null;
      this.schedKey = '';
      return;
    }
    const game = this.game;
    const state = this.state;
    const matchId = this.lobby.matchId;
    const actor = game.pendingActors(state).find((p) => this.isAuto(p));
    if (actor && game.botMove) {
      const delay = game.botDelayMs?.(state) ?? BOT_DELAY[game.id] ?? 900;
      this.botTimer = setTimeout(() => {
        if (this.state !== state || this.lobby.matchId !== matchId) return;
        try {
          this.state = game.applyMove(state, actor, game.botMove!(state, actor));
        } catch (e) {
          console.error('Bot move failed', e);
          return;
        }
        this.afterChange();
      }, delay);
    }
    const sched = game.scheduled?.(state) ?? null;
    const key = sched ? `${matchId}:${sched.key}` : '';
    if (key !== this.schedKey) {
      if (this.schedTimer) clearTimeout(this.schedTimer);
      this.schedTimer = null;
      this.schedKey = key;
      if (sched) {
        this.schedTimer = setTimeout(() => {
          this.schedKey = '';
          if (this.lobby.matchId !== matchId || !this.state) return;
          try {
            this.state = game.applyMove(this.state, sched.playerId, sched.move);
          } catch {
            return; // state moved on; the next afterChange will reschedule
          }
          this.afterChange();
        }, sched.delayMs);
      }
    }
  }
}
