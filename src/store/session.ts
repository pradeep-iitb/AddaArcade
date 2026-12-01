import { create } from 'zustand';
import { RoomHost, type HostSnapshot, type Link } from '../net/host';
import { RoomClient, explain, type ConnStatus } from '../net/client';
import { openHostPeer, PeerError, type Peer } from '../net/peer';
import { randomCode, type LobbyState, type HostMsg } from '../net/protocol';
import { useProfile } from './profile';
import { acquireWakeLock, releaseWakeLock } from '../lib/wakelock';

export type Status = 'idle' | 'starting' | ConnStatus;

export interface Reaction {
  id: string;
  from: string;
  emoji: string;
}

export interface Notice {
  id: number;
  text: string;
  tone?: 'info' | 'error';
}

interface SessionStore {
  role: 'host' | 'client' | null;
  code: string | null;
  status: Status;
  error: string | null;
  hint: string | null;
  me: string | null;
  lobby: LobbyState | null;
  view: unknown;
  viewGameId: string | null;
  viewMatchId: number;
  reactions: Reaction[];
  notices: Notice[];

  createRoom(): Promise<string | null>;
  resumeRoom(snapshot: HostSnapshot): Promise<string | null>;
  joinRoom(code: string): Promise<void>;
  leave(): void;
  move(move: unknown): void;
  react(emoji: string): void;
  notify(text: string, tone?: Notice['tone']): void;
  dismissNotice(id: number): void;
  removeReaction(id: string): void;
  // host controls
  setGame(id: string): void;
  setOption(key: string, value: unknown): void;
  addBot(): void;
  kick(id: string): void;
  start(): void;
  endGame(): void;
  backToLobby(): void;
}

const HOST_KEY = 'adda.host.v1';
const SNAPSHOT_MAX_AGE = 12 * 60 * 60 * 1000;

let host: RoomHost | null = null;
let hostPeer: Peer | null = null;
let client: RoomClient | null = null;
let noticeSeq = 0;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

export function loadHostSnapshot(): HostSnapshot | null {
  try {
    const raw = localStorage.getItem(HOST_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as HostSnapshot;
    if (snap.v !== 1 || Date.now() - snap.savedAt > SNAPSHOT_MAX_AGE) return null;
    const me = useProfile.getState().profile;
    if (!me || snap.hostId !== me.id) return null;
    return snap;
  } catch {
    return null;
  }
}

export function clearHostSnapshot(): void {
  try {
    localStorage.removeItem(HOST_KEY);
  } catch {
    /* ignore */
  }
}

function persist(snapshot: HostSnapshot): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      localStorage.setItem(HOST_KEY, JSON.stringify(snapshot));
    } catch {
      /* storage full or blocked: resume just won't be available */
    }
  }, 250);
}

function teardown(): void {
  host?.destroy();
  host = null;
  hostPeer?.destroy();
  hostPeer = null;
  client?.stop();
  client = null;
  releaseWakeLock();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const useSession = create<SessionStore>()((set, get) => {
  const notify = (text: string, tone: Notice['tone'] = 'info') => {
    const id = ++noticeSeq;
    set((s) => ({ notices: [...s.notices.slice(-3), { id, text, tone }] }));
    setTimeout(() => get().dismissNotice(id), 3800);
  };

  const pushReaction = (from: string, emoji: string, id: number | string) => {
    set((s) => ({ reactions: [...s.reactions.slice(-11), { id: `${id}-${from}`, from, emoji }] }));
  };

  /** Open the host peer for a code, retrying while the broker still holds a stale id (host refresh). */
  async function bootHost(code: string, snapshot?: HostSnapshot): Promise<string | null> {
    const profile = useProfile.getState().profile;
    if (!profile) return null;
    teardown();
    set({ role: 'host', status: 'starting', error: null, hint: null, me: profile.id, lobby: null, view: null, reactions: [] });
    let peer: Peer | null = null;
    let tryCode = code;
    const deadline = Date.now() + (snapshot ? 30_000 : 0);
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        peer = await openHostPeer(tryCode);
        break;
      } catch (e) {
        if (e instanceof PeerError && e.kind === 'unavailable-id') {
          if (snapshot && Date.now() < deadline) {
            await sleep(2500); // the old session is still registered with the broker
            attempt--;
            continue;
          }
          if (!snapshot) {
            tryCode = randomCode(); // collision: pick another code
            continue;
          }
        }
        const { message, hint } = explain(e, tryCode);
        set({ status: 'error', error: message, hint: hint ?? null, role: null });
        return null;
      }
    }
    if (!peer) {
      set({ status: 'error', error: 'Couldn’t open a room right now.', hint: 'Check your internet and try again.', role: null });
      return null;
    }
    hostPeer = peer;
    const finalCode = tryCode;
    host = new RoomHost(
      finalCode,
      profile,
      {
        onLobby: (lobby) => set({ lobby }),
        onView: (view, matchId, gameId) => set({ view, viewMatchId: matchId, viewGameId: gameId }),
        onReaction: (from, emoji, id) => pushReaction(from, emoji, id),
        onPersist: persist,
        onNotice: (text) => notify(text),
      },
      snapshot,
    );
    const h = host;
    peer.on('connection', (conn) => {
      const link: Link = {
        id: conn.connectionId,
        send: (msg: HostMsg) => {
          if (conn.open) conn.send(msg);
        },
        close: () => conn.close(),
      };
      conn.on('open', () => h.attach(link));
      conn.on('data', (d) => h.receive(link.id, d));
      conn.on('close', () => h.detach(link.id));
      conn.on('error', () => h.detach(link.id));
    });
    peer.on('disconnected', () => {
      // lost the broker (not the players): reconnect so new players can still join
      setTimeout(() => {
        if (hostPeer === peer && !peer.destroyed) peer.reconnect();
      }, 1500);
    });
    peer.on('error', (err) => {
      if ((err as { type?: string }).type === 'network') notify('Connection broker unreachable — players already in can keep playing', 'error');
    });
    void acquireWakeLock();
    set({ code: finalCode, status: 'connected' });
    return finalCode;
  }

  return {
    role: null,
    code: null,
    status: 'idle',
    error: null,
    hint: null,
    me: null,
    lobby: null,
    view: null,
    viewGameId: null,
    viewMatchId: 0,
    reactions: [],
    notices: [],

    createRoom: () => bootHost(randomCode()),
    resumeRoom: (snapshot) => bootHost(snapshot.code, snapshot),

    async joinRoom(code) {
      const profile = useProfile.getState().profile;
      if (!profile) return;
      teardown();
      set({ role: 'client', code, status: 'connecting', error: null, hint: null, me: profile.id, lobby: null, view: null, reactions: [] });
      client = new RoomClient(code, profile, {
        onStatus: (status, message, hint) => {
          set({ status, error: message ?? null, hint: hint ?? null });
          if (status === 'kicked' || status === 'closed' || status === 'lost') {
            notify(message ?? 'Disconnected', 'error');
          }
        },
        onMessage: (msg) => {
          switch (msg.t) {
            case 'welcome':
              set({ me: msg.playerId });
              break;
            case 'lobby':
              set({ lobby: msg.lobby });
              break;
            case 'view':
              set({ view: msg.view, viewMatchId: msg.matchId, viewGameId: msg.gameId });
              break;
            case 'moveError':
              notify(msg.message, 'error');
              break;
            case 'react':
              pushReaction(msg.from, msg.emoji, msg.id);
              break;
          }
        },
      });
      await client.connect();
    },

    leave() {
      if (host) {
        clearHostSnapshot();
      }
      client?.leave();
      client = null;
      teardown();
      set({ role: null, code: null, status: 'idle', error: null, hint: null, lobby: null, view: null, reactions: [] });
    },

    move(move) {
      const { role, viewMatchId } = get();
      if (role === 'host' && host) {
        const err = host.localMove(move);
        if (err) notify(err, 'error');
      } else if (client) {
        client.move(viewMatchId, move);
      }
    },

    react(emoji) {
      if (host) host.react(emoji);
      else client?.send({ t: 'react', emoji });
    },

    notify,
    dismissNotice: (id) => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) })),
    removeReaction: (id) => set((s) => ({ reactions: s.reactions.filter((r) => r.id !== id) })),

    setGame: (id) => host?.setGame(id),
    setOption: (key, value) => host?.setOption(key, value),
    addBot: () => {
      const err = host?.addBot();
      if (err) notify(err, 'error');
    },
    kick: (id) => host?.kick(id),
    start: () => {
      const err = host?.start();
      if (err) notify(err, 'error');
    },
    endGame: () => host?.endGame(),
    backToLobby: () => host?.backToLobby(),
  };
});
