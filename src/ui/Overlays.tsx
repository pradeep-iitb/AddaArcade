import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Info } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useSession } from '../store/session';
import { play, haptic } from '../lib/feedback';
import { REACTIONS, TAUNTS } from '../net/protocol';

export function Notices() {
  const notices = useSession((s) => s.notices);
  const dismiss = useSession((s) => s.dismissNotice);
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4"
      style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {notices.map((n) => (
          <motion.button
            key={n.id}
            layout
            type="button"
            onClick={() => dismiss(n.id)}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className={`pointer-events-auto flex max-w-[420px] items-center gap-2.5 rounded-2xl px-4 py-2.5 text-left text-[14px] font-semibold shadow-[0_12px_28px_-12px_rgb(0_0_0/0.8)] ring-1 ${
              n.tone === 'error'
                ? 'bg-[#3a1714] text-[#ffd9d3] ring-[#ef6a5d]/50'
                : 'bg-[#10291f] text-[#f3eddf] ring-[#d6b06a]/35'
            }`}
          >
            {n.tone === 'error' ? <AlertCircle size={18} className="shrink-0 text-[#ef6a5d]" /> : <Info size={18} className="shrink-0 text-[#d6b06a]" />}
            {n.text}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Emoji and taunts floating up over the table. */
export function ReactionLayer() {
  const reactions = useSession((s) => s.reactions);
  const remove = useSession((s) => s.removeReaction);
  const lobby = useSession((s) => s.lobby);
  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-live="polite">
      {reactions.map((r) => (
        <Floating key={r.id} id={r.id} emoji={r.emoji} name={lobby?.names[r.from]?.name ?? ''} onDone={remove} />
      ))}
    </div>
  );
}

function Floating({ id, emoji, name, onDone }: { id: string; emoji: string; name: string; onDone: (id: string) => void }) {
  const { left, drift } = useMemo(() => {
    let h = 0;
    for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return { left: 18 + (h % 64), drift: ((h >> 8) % 80) - 40 };
  }, [id]);
  useEffect(() => {
    play('pop', { volume: 0.5, rate: 0.9 + (left % 20) / 50 });
    const t = setTimeout(() => onDone(id), 2600);
    return () => clearTimeout(t);
  }, [id, left, onDone]);
  const isText = !REACTIONS.includes(emoji as never);
  return (
    <div
      className="absolute bottom-[22%] flex flex-col items-center"
      style={{ left: `${left}%`, animation: 'float-up 2.6s cubic-bezier(0.16,1,0.3,1) forwards', ['--drift' as string]: `${drift}px` }}
    >
      {isText ? (
        <span className="rounded-2xl bg-[#f7f1e3] px-3 py-1.5 font-display text-[18px] whitespace-nowrap text-[#1f1b17] shadow-[0_8px_18px_-8px_rgb(0_0_0/0.7)]">
          {emoji}
        </span>
      ) : (
        <span className="text-[44px] leading-none drop-shadow-[0_6px_8px_rgb(0_0_0/0.45)]">{emoji}</span>
      )}
      {name && <span className="mt-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">{name}</span>}
    </div>
  );
}

export function ReactionPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-2">
        {REACTIONS.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => {
              haptic('light');
              onPick(e);
            }}
            className="flex h-16 items-center justify-center rounded-2xl bg-panel-2 text-[34px] ring-1 ring-line transition-transform duration-150 active:scale-90"
            aria-label={`React ${e}`}
          >
            {e}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {TAUNTS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              haptic('light');
              onPick(t);
            }}
            className="min-h-11 rounded-full bg-panel-2 px-4 font-display text-[16px] ring-1 ring-line transition-transform duration-150 active:scale-95"
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}
