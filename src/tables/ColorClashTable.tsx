import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { Hand, RotateCw, Siren } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CCPlayerView, CCMove } from '../games/colorclash/engine';
import { CC_COLORS, COLOR_NAMES, isWild, type CCCard, type CCColor } from '../games/colorclash/cards';
import { CCCardFace, CardBack, CC_HEX, ColorShape } from '../ui/cards';
import { Sheet } from '../ui/Sheet';
import { Avatar } from '../ui/Avatar';
import { play, haptic } from '../lib/feedback';
import { EventTicker, OpponentStrip, SeatPod, TurnBanner, useEventFeedback, useSeat, useTurnAlert, type FeedbackMap, type TableProps } from './common';

const feedback: FeedbackMap = (e, me) => {
  switch (e.kind) {
    case 'play':
      return { sound: 'card' };
    case 'jumpin':
      return { sound: 'catch' };
    case 'draw':
      if ((e.count ?? 0) >= 4) return { sound: 'alert', haptic: e.by === me ? 'heavy' : undefined };
      return { sound: 'draw', volume: 0.6 };
    case 'catch':
      return { sound: 'catch', haptic: e.target === me ? 'error' : 'light' };
    case 'declare':
      return { sound: 'chip' };
    case 'eliminated':
      return { sound: 'alert', haptic: e.by === me ? 'error' : 'medium' };
    case 'swap':
    case 'rotate':
    case 'reshuffle':
    case 'deal':
      return { sound: 'shuffle', volume: 0.6 };
    case 'skip':
      return { sound: 'card', rate: 0.8, haptic: e.target === me ? 'medium' : undefined };
    case 'reverse':
      return { sound: 'card', rate: 1.2 };
    case 'round':
      return { sound: 'win', volume: 0.5 };
    default:
      return null;
  }
};

const COLOR_ORDER: Record<string, number> = { r: 0, y: 1, g: 2, b: 3, w: 4 };

function sortHand(hand: CCCard[]): CCCard[] {
  return [...hand].sort((a, b) => COLOR_ORDER[a.color] - COLOR_ORDER[b.color] || (a.kind === 'num' ? a.n ?? 0 : 20) - (b.kind === 'num' ? b.n ?? 0 : 20) || a.id - b.id);
}

export default function ColorClashTable({ view, me, move }: TableProps<CCPlayerView>) {
  const reduce = useReducedMotion();
  const [pendingWild, setPendingWild] = useState<CCCard | null>(null);
  const [pendingSeven, setPendingSeven] = useState<CCCard | null>(null);
  const myTurn = view.turn === me && !view.roundWinner && !view.winner;
  const meOut = view.players.find((p) => p.id === me)?.out;
  const inGame = view.players.some((p) => p.id === me);
  useTurnAlert(myTurn);
  useEventFeedback(view.events, me, feedback);

  const hand = useMemo(() => sortHand(view.hand), [view.hand]);
  const playable = new Set(view.playable);
  const others = useMemo(() => {
    const idx = view.players.findIndex((p) => p.id === me);
    const seats = view.players.map((p) => p.id);
    return idx < 0 ? seats : [...seats.slice(idx + 1), ...seats.slice(0, idx)];
  }, [view.players, me]);
  const send = (m: CCMove) => move(m);

  const tryPlay = (c: CCCard) => {
    if (!playable.has(c.id)) {
      play('error', { volume: 0.4 });
      haptic('error');
      return;
    }
    haptic('light');
    if (isWild(c)) return setPendingWild(c);
    if (view.opts.sevenZero && c.kind === 'num' && c.n === 7) return setPendingSeven(c);
    send({ type: 'play', cardId: c.id });
  };

  const unsafeName = useSeat(view.unsafe ?? '').name;
  const top = view.top;

  // hand geometry
  const maxW = Math.min(typeof window !== 'undefined' ? window.innerWidth : 400, 480) - 24;
  const cardW = hand.length > 14 ? 64 : Math.min(86, Math.round(maxW / 4.4));
  const step = hand.length > 1 ? Math.max(30, Math.min(cardW * 0.82, (maxW - cardW) / (hand.length - 1))) : 0;
  const handWidth = cardW + step * Math.max(0, hand.length - 1);

  return (
    <LayoutGroup>
      <div className="flex min-h-0 flex-1 flex-col">
        <OpponentStrip
          ids={others}
          render={(id) => {
            const p = view.players.find((x) => x.id === id)!;
            return (
              <SeatPod
                id={id}
                compact={others.length > 5}
                active={view.turn === id && !view.roundWinner}
                dim={p.out}
                badge={p.out ? '–' : p.cards}
                line={p.out ? 'Out' : p.cards === 1 ? (p.declared || view.unsafe !== id ? 'Last card!' : 'Forgot to call!') : view.opts.target ? `${view.points[id] ?? 0} pts` : undefined}
              />
            );
          }}
        />
        <EventTicker events={view.events} />

        {/* the table centre */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center">
          {/* direction ring */}
          <motion.div
            aria-label={view.dir === 1 ? 'Play goes clockwise' : 'Play goes counter-clockwise'}
            role="img"
            className="pointer-events-none absolute h-[250px] w-[250px] rounded-full"
            style={{
              border: `2px dashed color-mix(in srgb, ${CC_HEX[view.color]} 70%, transparent)`,
              boxShadow: `0 0 60px -10px ${CC_HEX[view.color]}`,
            }}
            animate={reduce ? undefined : { rotate: view.dir === 1 ? 360 : -360 }}
            transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
          >
            <RotateCw size={20} className={`absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-[#0c2a20] text-[#f3eddf] ${view.dir === -1 ? '-scale-x-100' : ''}`} />
          </motion.div>

          <div className="relative flex items-center gap-7">
            {/* draw pile */}
            <button
              type="button"
              disabled={!view.canDraw}
              onClick={() => {
                haptic('light');
                send({ type: 'draw' });
              }}
              aria-label={view.pending > 0 && view.canDraw ? `Take ${view.pending} cards` : `Draw a card (${view.drawPile} left)`}
              className="relative rounded-[10px] disabled:cursor-default"
            >
              <span className="absolute top-1 left-1"><CardBack width={84} /></span>
              <span className="absolute top-0.5 left-0.5"><CardBack width={84} /></span>
              <motion.span className="relative block" animate={view.canDraw && !reduce ? { y: [0, -5, 0] } : { y: 0 }} transition={{ duration: 1.6, repeat: Infinity }}>
                <CardBack width={84} count={view.drawPile} />
              </motion.span>
              {view.canDraw && (
                <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 text-[13px] font-bold whitespace-nowrap text-[#f0d699]">
                  {view.pending > 0 ? `Take ${view.pending}` : 'Draw'}
                </span>
              )}
            </button>

            {/* discard pile */}
            <div className="relative" style={{ width: 104, height: 146 }}>
              <div className="absolute inset-0 rotate-[-8deg] opacity-60">
                <CardBack width={104} />
              </div>
              <AnimatePresence initial={false}>
                <motion.div
                  key={top.id}
                  layoutId={`cc-${top.id}`}
                  className="absolute inset-0"
                  initial={{ scale: 1.25, rotate: 14, opacity: 0 }}
                  animate={{ scale: 1, rotate: ((top.id * 37) % 13) - 6, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 26 }}
                >
                  <CCCardFace card={top} width={104} chosenColor={isWild(top) ? view.color : undefined} />
                </motion.div>
              </AnimatePresence>
              <div
                className="absolute -bottom-8 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-bold whitespace-nowrap"
                style={{ background: CC_HEX[view.color], color: view.color === 'y' ? '#3a2606' : '#fff' }}
              >
                <ColorShape color={view.color} size={11} />
                {COLOR_NAMES[view.color]}
              </div>
            </div>
          </div>

          <AnimatePresence>
            {view.pending > 0 && (
              <motion.div
                key={view.pending}
                initial={{ scale: 2, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.6, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                className="absolute top-3 right-4 rounded-2xl bg-[#c3352b] px-3 py-1.5 font-display text-[26px] text-white shadow-[0_10px_20px_-8px_rgb(0_0_0/0.8)] ring-2 ring-white/80"
                role="status"
                aria-label={`${view.pending} cards stacked`}
              >
                +{view.pending}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* actions */}
        <div className="relative z-10 flex min-h-[60px] items-center justify-center gap-3 px-4 pb-1">
          <AnimatePresence>
            {view.canDeclare && (
              <ChipButton key="declare" color="#d6b06a" ink="#2a1e0b" onClick={() => send({ type: 'declare' })} icon={<Hand size={18} />}>
                Last card!
              </ChipButton>
            )}
            {view.canCatch && (
              <ChipButton key="catch" color="#c3352b" ink="#fff" pulse onClick={() => send({ type: 'catch', target: view.unsafe! })} icon={<Siren size={18} />}>
                Catch {unsafeName}!
              </ChipButton>
            )}
            {view.canPass && (
              <ChipButton key="pass" color="#f7f1e3" ink="#1f1b17" onClick={() => send({ type: 'pass' })}>
                Keep it & pass
              </ChipButton>
            )}
          </AnimatePresence>
        </div>
        <TurnBanner show={myTurn && !view.canPass}>
          {view.pending > 0 ? `Stack a draw card or take ${view.pending}` : 'Your turn'}
        </TurnBanner>

        {/* my hand */}
        <div className="relative mt-1 pb-[max(10px,env(safe-area-inset-bottom))]">
          {!inGame ? (
            <p className="py-8 text-center text-[15px] text-[#b5cdbf]">You’re watching this game.</p>
          ) : meOut ? (
            <p className="py-8 text-center font-display text-[20px] text-[#f0d699]">Mercy! You’re out this round.</p>
          ) : (
            <div className="overflow-x-auto overflow-y-visible px-3 pt-6 [scrollbar-width:none]">
              <div className="relative mx-auto" style={{ width: handWidth, height: cardW * 1.4 + 6 }}>
                <AnimatePresence>
                  {hand.map((c, i) => {
                    const ok = playable.has(c.id);
                    const mid = (hand.length - 1) / 2;
                    const tilt = hand.length > 1 ? ((i - mid) / Math.max(mid, 1)) * Math.min(6, hand.length) : 0;
                    return (
                      <motion.button
                        key={c.id}
                        layoutId={`cc-${c.id}`}
                        type="button"
                        aria-label={`${ok ? 'Play' : 'Can’t play'} card ${i + 1} of ${hand.length}`}
                        aria-disabled={!ok}
                        onClick={() => tryPlay(c)}
                        className="absolute top-0 rounded-[10px]"
                        style={{ left: i * step, zIndex: i }}
                        initial={reduce ? false : { y: 80, opacity: 0 }}
                        animate={{ y: ok && myTurn ? -14 : 0, rotate: tilt, opacity: 1 }}
                        exit={{ opacity: 0, transition: { duration: 0.1 } }}
                        whileTap={{ scale: 0.96 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      >
                        <CCCardFace card={c} width={cardW} dim={(myTurn || view.playable.length > 0) && !ok} highlight={ok && (myTurn || view.drawn === c.id)} />
                      </motion.button>
                    );
                  })}
                </AnimatePresence>
              </div>
            </div>
          )}
        </div>
      </div>

      <Sheet open={!!pendingWild} onClose={() => setPendingWild(null)} title="Pick a color">
        <div className="grid grid-cols-2 gap-3 pb-2">
          {CC_COLORS.map((col) => (
            <ColorChoice
              key={col}
              color={col}
              count={view.hand.filter((c) => c.color === col).length}
              onPick={() => {
                if (pendingWild) send({ type: 'play', cardId: pendingWild.id, color: col });
                setPendingWild(null);
              }}
            />
          ))}
        </div>
      </Sheet>

      <Sheet open={!!pendingSeven} onClose={() => setPendingSeven(null)} title="Swap hands with…">
        <ul className="flex flex-col gap-2 pb-2">
          {view.players
            .filter((p) => p.id !== me && !p.out)
            .map((p) => (
              <SwapTarget
                key={p.id}
                id={p.id}
                cards={p.cards}
                onPick={() => {
                  if (pendingSeven) send({ type: 'play', cardId: pendingSeven.id, target: p.id });
                  setPendingSeven(null);
                }}
              />
            ))}
        </ul>
      </Sheet>
    </LayoutGroup>
  );
}

function ChipButton({
  color,
  ink,
  children,
  onClick,
  icon,
  pulse,
}: {
  color: string;
  ink: string;
  children: React.ReactNode;
  onClick: () => void;
  icon?: React.ReactNode;
  pulse?: boolean;
}) {
  return (
    <motion.button
      type="button"
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: pulse ? [1, 1.06, 1] : 1, opacity: 1 }}
      exit={{ scale: 0.5, opacity: 0 }}
      transition={pulse ? { scale: { repeat: Infinity, duration: 0.9 }, opacity: { duration: 0.15 } } : { type: 'spring', stiffness: 600, damping: 22 }}
      whileTap={{ scale: 0.92 }}
      onClick={() => {
        haptic('medium');
        onClick();
      }}
      className="flex min-h-12 items-center gap-2 rounded-full px-5 text-[16px] font-extrabold shadow-[0_4px_0_rgb(0_0_0/0.35),0_12px_20px_-8px_rgb(0_0_0/0.8)]"
      style={{ background: color, color: ink, border: '3px dashed rgb(255 255 255 / 0.55)' }}
    >
      {icon}
      {children}
    </motion.button>
  );
}

function ColorChoice({ color, count, onPick }: { color: CCColor; count: number; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        play('chip');
        onPick();
      }}
      className="flex h-24 flex-col items-center justify-center gap-1 rounded-2xl text-[17px] font-bold shadow-[inset_0_-4px_0_rgb(0_0_0/0.2)] transition-transform active:scale-95"
      style={{ background: CC_HEX[color], color: color === 'y' ? '#3a2606' : '#fff' }}
    >
      <ColorShape color={color} size={22} />
      {COLOR_NAMES[color]}
      <span className="text-[12px] font-semibold opacity-80">
        {count} in hand
      </span>
    </button>
  );
}

function SwapTarget({ id, cards, onPick }: { id: string; cards: number; onPick: () => void }) {
  const s = useSeat(id);
  return (
    <li>
      <button type="button" onClick={onPick} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-panel-2 px-3 text-left ring-1 ring-line active:scale-[0.98]">
        <Avatar avatar={s.avatar} color={s.color} size={40} />
        <span className="flex-1 text-[16px] font-semibold">{s.name}</span>
        <span className="text-[14px] text-text-2 tabular">{cards} cards</span>
      </button>
    </li>
  );
}
