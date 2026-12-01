/**
 * Every game keeps a short rolling log of what just happened. Clients diff by `seq` to play
 * sounds, haptics and toasts for new events. Text never contains private information.
 */
export interface GameEvent {
  seq: number;
  kind: string;
  text: string;
  by?: string;
  target?: string;
  count?: number;
}

export interface HasEvents {
  events: GameEvent[];
  eventSeq: number;
}

const MAX_EVENTS = 12;

export function pushEvent(state: HasEvents, ev: Omit<GameEvent, 'seq'>): void {
  state.eventSeq += 1;
  state.events.push({ ...ev, seq: state.eventSeq });
  if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
}

export function clone<T>(v: T): T {
  return structuredClone(v);
}
