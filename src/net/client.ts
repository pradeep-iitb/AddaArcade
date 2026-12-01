import { connectToRoom, PeerError, type DataConnection, type Peer } from './peer';
import { PROTOCOL_VERSION, type ClientMsg, type HostMsg, type Profile } from './protocol';

export type ConnStatus = 'connecting' | 'connected' | 'reconnecting' | 'lost' | 'error' | 'kicked' | 'closed';

export interface ClientCallbacks {
  onStatus(status: ConnStatus, message?: string, hint?: string): void;
  onMessage(msg: HostMsg): void;
}

export const WIFI_HINT =
  'College Wi-Fi often blocks phone-to-phone connections. Join one person’s mobile hotspot (everyone on the same hotspot) and try again.';

const RECONNECT_WINDOW_MS = 90_000;
const PING_EVERY = 4000;
const PING_TIMEOUT = 12_000;

export function explain(e: unknown, code: string): { message: string; hint?: string } {
  if (e instanceof PeerError) {
    switch (e.kind) {
      case 'peer-unavailable':
        return {
          message: `No open room with code ADDA-${code}.`,
          hint: 'Check the code. The host must keep Adda Arcade open on their screen.',
        };
      case 'timeout':
        return { message: 'Found the room, but couldn’t reach the host’s phone.', hint: WIFI_HINT };
      case 'network':
        return { message: 'Can’t reach the internet to set up the connection.', hint: 'Check mobile data or Wi-Fi, then try again.' };
      case 'browser':
        return { message: e.message, hint: 'Try Chrome or Safari on your phone.' };
      default:
        return { message: e.message, hint: WIFI_HINT };
    }
  }
  return { message: (e as Error)?.message ?? 'Something went wrong', hint: WIFI_HINT };
}

export class RoomClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private seq = 0;
  private stopped = false;
  private everConnected = false;
  private reconnectStarted = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastPong = 0;
  private onVisible = () => {
    if (document.visibilityState === 'visible' && !this.stopped && !this.conn?.open) this.scheduleReconnect(0);
  };

  constructor(
    readonly code: string,
    private profile: Profile,
    private cb: ClientCallbacks,
  ) {
    document.addEventListener('visibilitychange', this.onVisible);
  }

  async connect(): Promise<void> {
    this.cb.onStatus(this.everConnected ? 'reconnecting' : 'connecting');
    try {
      const { peer, conn } = await connectToRoom(this.code);
      if (this.stopped) {
        peer.destroy();
        return;
      }
      this.cleanupConnection();
      this.peer = peer;
      this.conn = conn;
      this.wire(conn);
      this.everConnected = true;
      this.reconnectStarted = 0;
      this.send({ t: 'hello', v: PROTOCOL_VERSION, profile: this.profile });
      this.lastPong = Date.now();
      this.cb.onStatus('connected');
    } catch (e) {
      if (this.stopped) return;
      if (!this.everConnected) {
        const { message, hint } = explain(e, this.code);
        this.cb.onStatus('error', message, hint);
        return;
      }
      this.scheduleReconnect(2000);
    }
  }

  private wire(conn: DataConnection): void {
    conn.on('data', (data) => {
      const msg = data as HostMsg;
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      if (msg.t === 'pong') {
        this.lastPong = Date.now();
        return;
      }
      if (msg.t === 'kicked') {
        this.stop();
        this.cb.onStatus('kicked', msg.reason);
        return;
      }
      if (msg.t === 'closed' || msg.t === 'reject') {
        this.stop();
        this.cb.onStatus(msg.t === 'closed' ? 'closed' : 'error', msg.reason);
        return;
      }
      this.cb.onMessage(msg);
    });
    conn.on('close', () => {
      if (this.conn === conn && !this.stopped) this.scheduleReconnect(500);
    });
    conn.on('error', () => {
      if (this.conn === conn && !this.stopped) this.scheduleReconnect(1000);
    });
    this.pingTimer = setInterval(() => {
      if (!conn.open) return;
      if (Date.now() - this.lastPong > PING_TIMEOUT) {
        this.scheduleReconnect(0);
        return;
      }
      this.send({ t: 'ping', ts: Date.now() });
    }, PING_EVERY);
  }

  private cleanupConnection(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    const conn = this.conn;
    const peer = this.peer;
    this.conn = null;
    this.peer = null;
    try {
      conn?.close();
    } catch {
      /* ignore */
    }
    peer?.destroy();
  }

  private scheduleReconnect(delay: number): void {
    if (this.stopped || this.retryTimer) return;
    this.cleanupConnection();
    if (!this.reconnectStarted) this.reconnectStarted = Date.now();
    if (Date.now() - this.reconnectStarted > RECONNECT_WINDOW_MS) {
      this.stop();
      this.cb.onStatus('lost', 'The host left the room or their phone went offline.', 'Ask the host to open Adda Arcade again, then rejoin with the same code.');
      return;
    }
    this.cb.onStatus('reconnecting');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.connect();
    }, delay);
  }

  send(msg: ClientMsg): void {
    if (this.conn?.open) this.conn.send(msg);
  }

  move(matchId: number, move: unknown): number {
    this.seq += 1;
    this.send({ t: 'move', matchId, seq: this.seq, move });
    return this.seq;
  }

  leave(): void {
    this.send({ t: 'leave' });
    setTimeout(() => this.stop(), 150);
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    this.cleanupConnection();
  }
}
