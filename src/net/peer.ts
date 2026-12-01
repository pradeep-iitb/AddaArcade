import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { codeToPeerId } from './protocol';

/**
 * PeerJS is used only for the WebRTC handshake. By default it uses the free public PeerJS cloud
 * broker; set VITE_PEER_HOST (and friends) to point at your own `peer` server instead.
 */
function peerOptions(): PeerOptions {
  const env = import.meta.env;
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  if (env.VITE_TURN_URL) {
    iceServers.push({
      urls: String(env.VITE_TURN_URL).split(','),
      username: env.VITE_TURN_USERNAME,
      credential: env.VITE_TURN_CREDENTIAL,
    });
  }
  const opts: PeerOptions = { config: { iceServers }, debug: 1 };
  if (env.VITE_PEER_HOST) {
    opts.host = env.VITE_PEER_HOST;
    opts.port = Number(env.VITE_PEER_PORT || 443);
    opts.path = env.VITE_PEER_PATH || '/';
    opts.secure = env.VITE_PEER_SECURE ? env.VITE_PEER_SECURE === 'true' : opts.port === 443;
  }
  return opts;
}

export type PeerErrorKind = 'unavailable-id' | 'peer-unavailable' | 'network' | 'browser' | 'timeout' | 'other';

export class PeerError extends Error {
  kind: PeerErrorKind;
  constructor(kind: PeerErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

function classify(err: unknown): PeerError {
  const type = (err as { type?: string })?.type ?? '';
  const msg = (err as Error)?.message ?? String(err);
  if (type === 'unavailable-id') return new PeerError('unavailable-id', 'That room code is taken');
  if (type === 'peer-unavailable') return new PeerError('peer-unavailable', 'No room with that code is open');
  if (type === 'browser-incompatible') return new PeerError('browser', 'This browser can’t do peer-to-peer connections');
  if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed')
    return new PeerError('network', 'Can’t reach the connection broker. Check your internet.');
  return new PeerError('other', msg);
}

/** Open a Peer with the host id for this room code. Rejects with kind 'unavailable-id' if taken. */
export function openHostPeer(code: string, timeoutMs = 15000): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(codeToPeerId(code), peerOptions());
    const timer = setTimeout(() => {
      peer.destroy();
      reject(new PeerError('timeout', 'The connection broker didn’t answer in time'));
    }, timeoutMs);
    peer.once('open', () => {
      clearTimeout(timer);
      resolve(peer);
    });
    peer.once('error', (err) => {
      clearTimeout(timer);
      peer.destroy();
      reject(classify(err));
    });
  });
}

/** Open an anonymous Peer and connect it to the room's host. */
export function connectToRoom(code: string, timeoutMs = 15000): Promise<{ peer: Peer; conn: DataConnection }> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerOptions());
    let settled = false;
    const fail = (e: PeerError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      peer.destroy();
      reject(e);
    };
    const timer = setTimeout(
      () => fail(new PeerError('timeout', 'Found the room but couldn’t connect to the host’s phone')),
      timeoutMs,
    );
    peer.on('error', (err) => fail(classify(err)));
    peer.once('open', () => {
      const conn = peer.connect(codeToPeerId(code), { reliable: true, serialization: 'json' });
      conn.once('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ peer, conn });
      });
      conn.once('error', (err) => fail(classify(err)));
    });
  });
}

export type { Peer, DataConnection };
