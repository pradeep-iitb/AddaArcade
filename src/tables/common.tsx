import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import type { GameEvent } from '../core/events';
import { useSession } from '../store/session';
import { haptic, play, type HapticName, type SoundName } from '../lib/feedback';
import { Avatar } from '../ui/Avatar';

export interface TableProps<V> {
  view: V;
  me: string;
  move: (m: unknown) => void;
}

export function useSeat(id: string) {
  const lobby = useSession((s) => s.lobby);
  const seat = lobby?.seats.find((s) => s.id === id);
  const named = lobby?.names[id];
  return {
    id,
    name: seat?.name ?? named?.name ?? 'Player',
    avatar: seat?.avatar ?? named?.avatar ?? '🙂',
    color: seat?.color ?? named?.color ?? '#888888',
    isBot: !!seat?.isBot,
    offline: !!seat && !seat.isBot && !seat.connected,
    botControlled: !!seat?.botControlled,
  };
}

export type FeedbackMap = (e: GameEvent, me: string) => { sound?: SoundName; rate?: number; volume?: number; haptic?: HapticName } | null;

/** Play sounds/haptics for events that arrived since the last render (never replays history). */
export function useEventFeedback(events: GameEvent[] | undefined, me: string, map: FeedbackMap) {
  const last = useRef<number | null>(null);
  const mapRef = useRef(map);
  mapRef.current = map;
  useEffect(() => {
    if (!events?.length) return;
    const maxSeq = events[events.length - 1].seq;
    if (last.current === null || maxSeq < last.current) {
      last.current = maxSeq;
      return;
    }
    const fresh = events.filter((e) => e.seq > (last.current as number));
    last.current = maxSeq;
    fresh.slice(-3).forEach((e, i) => {
      const fx = mapRef.current(e, me);
      if (!fx) return;
      setTimeout(() => {
        if (fx.sound) play(fx.sound, { rate: fx.rate, volume: fx.volume });
        if (fx.haptic) haptic(fx.haptic);
      }, i * 90);
    });
  }, [events, me]);
}

/** Chime + buzz when it becomes my turn. */
export function useTurnAlert(myTurn: boolean) {
  const prev = useRef(myTurn);
  useEffect(() => {
    if (myTurn && !prev.current) {
      play('turn', { volume: 0.55 });
      haptic('turn');
    }
    prev.current = myTurn;
  }, [myTurn]);
}

/** One line under the opponents saying what just happened. */
export function EventTicker({ events }: { events: GameEvent[] | undefined }) {
  const last = events?.[events.length - 1];
  return (
    <div className="flex h-7 items-center justify-center overflow-hidden px-4" aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        {last && (
          <motion.p
            key={last.seq}
            initial={{ y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -14, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="truncate text-center text-[14px] font-medium text-[#d8e6dd]"
          >
            {last.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Opponent pod: avatar, name and a game-specific line, with a brass ring on their turn. */
export function SeatPod({
  id,
  active,
  line,
  badge,
  dim,
  compact,
}: {
  id: string;
  active?: boolean;
  line?: React.ReactNode;
  badge?: React.ReactNode;
  dim?: boolean;
  compact?: boolean;
}) {
  const s = useSeat(id);
  return (
    <div className={`relative flex shrink-0 flex-col items-center ${compact ? 'w-[64px]' : 'w-[74px]'}`} aria-current={active ? 'true' : undefined}>
      <div className="relative">
        <Avatar avatar={s.avatar} color={s.color} size={compact ? 40 : 46} active={active} dim={dim} bot={s.isBot || s.botControlled} offline={s.offline} />
        {badge !== undefined && badge !== null && (
          <span className="absolute -top-1.5 -right-2.5 min-w-6 rounded-full bg-[#f7f1e3] px-1.5 text-center font-display text-[13px] leading-6 text-[#1f1b17] shadow-[0_2px_6px_rgb(0_0_0/0.45)] tabular">
            {badge}
          </span>
        )}
      </div>
      <span className={`mt-1 w-full truncate text-center text-[12px] font-semibold ${active ? 'text-[#f0d699]' : 'text-[#e9efe9]'}`}>{s.name}</span>
      {line && <span className="w-full truncate text-center text-[11px] text-[#a9c3b5]">{line}</span>}
    </div>
  );
}

/** Horizontal strip of opponents that scrolls for big tables; keeps the active one in view. */
export function OpponentStrip({ ids, render }: { ids: string[]; render: (id: string) => React.ReactNode }) {
  return (
    <div className="flex justify-center overflow-x-auto px-3 pt-1 pb-1 [scrollbar-width:none]">
      <div className="flex gap-1">{ids.map((id) => <div key={id}>{render(id)}</div>)}</div>
    </div>
  );
}

export function TurnBanner({ show, children }: { show: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          className="pointer-events-none mx-auto w-fit rounded-full bg-[#f0d699] px-4 py-1.5 text-[14px] font-bold text-[#2a1e0b] shadow-[0_8px_18px_-8px_rgb(0_0_0/0.8)]"
          role="status"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
