import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomHost, RECONNECT_GRACE_MS, type HostSnapshot, type Link } from '../src/net/host';
import { PROTOCOL_VERSION, normalizeCode, parseClientMsg, type HostMsg, type LobbyState } from '../src/net/protocol';
import type { CCPlayerView } from '../src/games/colorclash';

const hostProfile = { id: 'host-1', name: 'Host', avatar: '😎', color: '#112233' };

class FakeLink implements Link {
  inbox: HostMsg[] = [];
  closed = false;
  constructor(public id: string) {}
  send(msg: HostMsg) {
    this.inbox.push(structuredClone(msg));
  }
  close() {
    this.closed = true;
  }
  last<T extends HostMsg['t']>(t: T): Extract<HostMsg, { t: T }> | undefined {
    return [...this.inbox].reverse().find((m) => m.t === t) as Extract<HostMsg, { t: T }> | undefined;
  }
}

function setup() {
  let lobby: LobbyState | null = null;
  let hostView: unknown = null;
  let snapshot: HostSnapshot | null = null;
  const host = new RoomHost('4821', hostProfile, {
    onLobby: (l) => (lobby = l),
    onView: (v) => (hostView = v),
    onReaction: () => {},
    onPersist: (s) => (snapshot = structuredClone(s)),
  });
  const join = (id: string, name: string, linkId = `link-${id}`) => {
    const link = new FakeLink(linkId);
    host.attach(link);
    host.receive(link.id, { t: 'hello', v: PROTOCOL_VERSION, profile: { id, name, avatar: '🙂', color: '#445566' } });
    return link;
  };
  return {
    host,
    join,
    lobby: () => lobby as LobbyState | null,
    hostView: () => hostView,
    snapshot: () => snapshot,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('room codes', () => {
  it('normalises codes and links', () => {
    expect(normalizeCode('ADDA-4821')).toBe('4821');
    expect(normalizeCode(' adda 4821 ')).toBe('4821');
    expect(normalizeCode('4821')).toBe('4821');
    expect(normalizeCode('https://x.vercel.app/join/4821')).toBe('4821');
    expect(normalizeCode('48')).toBeNull();
  });

  it('rejects malformed client messages', () => {
    expect(parseClientMsg('{oops')).toBeNull();
    expect(parseClientMsg({ t: 'move', matchId: 1, seq: 1, move: 'x' })).toBeNull();
    expect(parseClientMsg({ t: 'hello', v: 1, profile: { id: 'a', name: '', avatar: 'x', color: '#000000' } })).toBeNull();
    expect(parseClientMsg({ t: 'react', emoji: '<script>' })).toBeNull();
    expect(parseClientMsg({ t: 'nope' })).toBeNull();
  });
});

describe('RoomHost', () => {
  it('welcomes players and shares the lobby', async () => {
    const t = setup();
    await Promise.resolve();
    const a = t.join('a', 'Asha');
    expect(a.last('welcome')?.playerId).toBe('a');
    expect(a.last('lobby')?.lobby.seats.map((s) => s.name)).toEqual(['Host', 'Asha']);
    expect(t.lobby()?.seats).toHaveLength(2);
  });

  it('sends each player only their own view', async () => {
    const t = setup();
    await Promise.resolve();
    const a = t.join('a', 'Asha');
    const b = t.join('b', 'Bilal');
    expect(t.host.start()).toBeNull();
    const va = a.last('view')?.view as CCPlayerView;
    const vb = b.last('view')?.view as CCPlayerView;
    expect(va.me).toBe('a');
    expect(vb.me).toBe('b');
    expect(va.hand).toHaveLength(7);
    const bIds = new Set(vb.hand.map((c) => c.id));
    expect(va.hand.some((c) => bIds.has(c.id))).toBe(false);
    expect((t.hostView() as CCPlayerView).me).toBe('host-1');
  });

  it('rejects illegal moves with a reason and ignores duplicates', async () => {
    const t = setup();
    await Promise.resolve();
    const a = t.join('a', 'Asha');
    t.join('b', 'Bilal');
    t.host.start();
    const view = a.last('view')!.view as CCPlayerView;
    const matchId = t.lobby()!.matchId;
    const notMyTurn = view.turn !== 'a';
    t.host.receive(a.id, { t: 'move', matchId, seq: 1, move: { type: 'draw' } });
    if (notMyTurn) expect(a.last('moveError')?.message).toMatch(/turn/);
    const errors = a.inbox.filter((m) => m.t === 'moveError').length;
    t.host.receive(a.id, { t: 'move', matchId, seq: 1, move: { type: 'draw' } }); // duplicate seq
    expect(a.inbox.filter((m) => m.t === 'moveError').length).toBe(errors);
    t.host.receive(a.id, { t: 'move', matchId: matchId + 5, seq: 2, move: { type: 'draw' } });
    expect(a.last('moveError')?.message).toMatch(/ended/);
  });

  it('restores a seat and private view on reconnect', async () => {
    const t = setup();
    await Promise.resolve();
    const a = t.join('a', 'Asha');
    t.join('b', 'Bilal');
    t.host.start();
    const hand = (a.last('view')!.view as CCPlayerView).hand.map((c) => c.id);
    t.host.detach(a.id);
    expect(t.lobby()!.seats.find((s) => s.id === 'a')!.connected).toBe(false);
    const a2 = t.join('a', 'Asha', 'link-a-2');
    expect(t.lobby()!.seats.filter((s) => s.id === 'a')).toHaveLength(1);
    expect((a2.last('view')!.view as CCPlayerView).hand.map((c) => c.id)).toEqual(hand);
  });

  it('hands a dropped player to a bot after the grace period, and back on return', async () => {
    const t = setup();
    await Promise.resolve();
    const a = t.join('a', 'Asha');
    t.join('b', 'Bilal');
    t.host.start();
    t.host.detach(a.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_MS + 10);
    expect(t.lobby()!.seats.find((s) => s.id === 'a')!.botControlled).toBe(true);
    t.join('a', 'Asha', 'link-a-3');
    expect(t.lobby()!.seats.find((s) => s.id === 'a')!.botControlled).toBe(false);
  });

  it('kicks players (lobby) and converts them to bots (in game)', async () => {
    const t = setup();
    await Promise.resolve();
    const a = t.join('a', 'Asha');
    t.host.kick('a');
    expect(a.last('kicked')).toBeTruthy();
    expect(a.closed).toBe(true);
    expect(t.lobby()!.seats.map((s) => s.id)).toEqual(['host-1']);
    // kicked players can't come back
    const again = t.join('a', 'Asha', 'link-a-again');
    expect(again.last('kicked')).toBeTruthy();

    t.join('b', 'Bilal');
    t.join('c', 'Chitra');
    t.host.start();
    t.host.kick('c');
    const c = t.lobby()!.seats.find((s) => s.id === 'c')!;
    expect(c.isBot).toBe(true);
  });

  it('fills Callbreak with bots and lets bots play', async () => {
    const t = setup();
    await Promise.resolve();
    t.join('a', 'Asha');
    t.host.setGame('callbreak');
    expect(t.host.start()).toBeNull();
    expect(t.lobby()!.gamePlayers).toHaveLength(4);
    expect(t.lobby()!.seats.filter((s) => s.isBot)).toHaveLength(2);
    // let bots act for a while; the game must keep progressing without errors
    vi.advanceTimersByTime(30_000);
    expect(t.lobby()!.phase).toBe('playing');
  });

  it('plays a whole bot game and records the scoreboard', async () => {
    const t = setup();
    await Promise.resolve();
    t.host.addBot();
    t.host.addBot();
    t.host.setGame('ludo');
    // make the host seat a bot-controlled seat so the game can run unattended
    expect(t.host.start()).toBeNull();
    t.host.lobby.seats[0].botControlled = true;
    t.host.setOption('turnTimer', 15); // no-op mid-game, just to be sure it doesn't throw
    t.host.react('🔥');
    for (let i = 0; i < 2000 && t.lobby()!.phase === 'playing'; i++) {
      // nudge the loop: a host move is needed when it's the host's turn
      vi.advanceTimersByTime(1000);
      const v = t.hostView() as { canRoll?: boolean; movable?: number[] };
      if (v?.canRoll) t.host.localMove({ type: 'roll' });
      else if (v?.movable?.length) t.host.localMove({ type: 'move', token: v.movable[0] });
    }
    expect(t.lobby()!.phase).toBe('results');
    const sb = t.lobby()!.scoreboard;
    expect(Object.values(sb).reduce((a, l) => a + l.wins, 0)).toBe(1);
  });

  it('resumes from a snapshot after a host refresh', async () => {
    const t = setup();
    await Promise.resolve();
    t.join('a', 'Asha');
    t.join('b', 'Bilal');
    t.host.start();
    const snap = t.snapshot()!;
    t.host.destroy();
    let lobby: LobbyState | null = null;
    const resumed = new RoomHost('4821', hostProfile, { onLobby: (l) => (lobby = l), onView: () => {}, onReaction: () => {} }, snap);
    await Promise.resolve();
    expect(lobby!.phase).toBe('playing');
    expect(lobby!.seats.find((s) => s.id === 'a')!.connected).toBe(false);
    const a = new FakeLink('back-a');
    resumed.attach(a);
    resumed.receive(a.id, { t: 'hello', v: PROTOCOL_VERSION, profile: { id: 'a', name: 'Asha', avatar: '🙂', color: '#445566' } });
    expect((a.last('view')!.view as CCPlayerView).hand.length).toBeGreaterThan(0);
  });

  it('rejects wrong protocol versions and impersonating the host', async () => {
    const t = setup();
    await Promise.resolve();
    const old = new FakeLink('old');
    t.host.attach(old);
    t.host.receive(old.id, { t: 'hello', v: 999, profile: { id: 'z', name: 'Zed', avatar: '🙂', color: '#445566' } });
    expect(old.last('reject')).toBeTruthy();
    const fake = new FakeLink('fake');
    t.host.attach(fake);
    t.host.receive(fake.id, { t: 'hello', v: PROTOCOL_VERSION, profile: { ...hostProfile } });
    expect(fake.last('reject')).toBeTruthy();
  });
});
