import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ListOrdered } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CBView, CBMove, TrickPlay } from '../games/callbreak';
import { botBid } from '../games/callbreak';
import { PlayingCardFace, SuitIcon } from '../ui/cards';
import { Sheet } from '../ui/Sheet';
import { Avatar } from '../ui/Avatar';
import { haptic, play } from '../lib/feedback';
import { EventTicker, SeatPod, TurnBanner, useEventFeedback, useSeat, useTurnAlert, type FeedbackMap, type TableProps } from './common';

const feedback: FeedbackMap = (e, me) => {
  switch (e.kind) {
    case 'play':
      return { sound: 'card' };
    case 'bid':
      return { sound: 'chip', volume: 0.6 };
    case 'trick':
      return { sound: 'draw', haptic: e.by === me ? 'success' : undefined };
    case 'deal':
      return { sound: 'shuffle' };
    case 'round':
      return { sound: 'win', volume: 0.5 };
    default:
      return null;
  }
};

/** Where each seat's card lands in the trick, relative to me at the bottom. */
const SLOT = [
  { x: 0, y: 58, from: { x: 0, y: 220 } },
  { x: -78, y: 0, from: { x: -240, y: 0 } },
  { x: 0, y: -58, from: { x: 0, y: -240 } },
  { x: 78, y: 0, from: { x: 240, y: 0 } },
];

export default function CallbreakTable({ view, me, move }: TableProps<CBView>) {
  const reduce = useReducedMotion();
  const [scores, setScores] = useState(false);
  const myIdx = Math.max(0, view.players.indexOf(me));
  const rel = (id: string) => (view.players.indexOf(id) - myIdx + 4) % 4;
  const myTurn = view.turn === me;
  const inGame = view.players.includes(me);
  useTurnAlert(myTurn);
  useEventFeedback(view.events, me, feedback);
  const send = (m: CBMove) => move(m);

  // keep a finished trick on the table for a beat so everyone sees who took it
  const lastKey = view.lastTrick ? view.lastTrick.plays.map((p) => p.card.id).join('') : '';
  const [showLast, setShowLast] = useState<string>('');
  useEffect(() => {
    if (!lastKey) return;
    setShowLast(lastKey);
    const t = setTimeout(() => setShowLast(''), 1500);
    return () => clearTimeout(t);
  }, [lastKey]);
  const displayTrick: TrickPlay[] = view.trick.length === 0 && showLast === lastKey && view.lastTrick ? view.lastTrick.plays : view.trick;
  const collecting = view.trick.length === 0 && showLast === lastKey && !!view.lastTrick;
  const legal = new Set(view.legalCards);
  const suggestion = useMemo(() => (view.canBid ? botBid(view.hand, view.opts.maxBid) : 0), [view.canBid, view.hand, view.opts.maxBid]);

  const maxW = Math.min(typeof window !== 'undefined' ? window.innerWidth : 400, 480) - 20;
  const cardW = Math.min(76, Math.round(maxW / 4.8));
  const n = view.hand.length;
  const step = n > 1 ? Math.min(cardW * 0.7, (maxW - cardW) / (n - 1)) : 0;
  const handWidth = cardW + step * Math.max(0, n - 1);

  const pod = (id: string) => (
    <SeatPod
      id={id}
      active={view.turn === id}
      badge={view.bids[id] !== null ? `${view.tricksWon[id]}/${view.bids[id]}` : undefined}
      line={view.bids[id] === null ? (view.phase === 'bidding' ? 'Calling…' : '') : `${view.totals[id].toFixed(1)} pts`}
    />
  );
  const byRel = (r: number) => view.players.find((p) => rel(p) === r)!;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-4">
        <span className="flex items-center gap-1.5 text-[13px] text-[#a9c3b5]">
          <SuitIcon suit="S" size={14} className="text-[#f3eddf]" /> Spades trump · Round {view.round}/{view.opts.rounds}
        </span>
        <button type="button" onClick={() => setScores(true)} className="flex min-h-11 items-center gap-1.5 px-1 text-[13px] font-semibold text-[#f0d699]">
          <ListOrdered size={16} /> Scores
        </button>
      </div>
      <div className="flex justify-center">{pod(byRel(2))}</div>
      <EventTicker events={view.events} />

      <div className="relative flex min-h-[230px] flex-1 items-center justify-between px-2">
        {pod(byRel(1))}
        <div className="relative h-[230px] flex-1">
          <div className="absolute top-1/2 left-1/2 h-[170px] w-[170px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#d6b06a]/20" />
          <AnimatePresence>
            {displayTrick.map((p) => {
              const r = rel(p.player);
              const slot = SLOT[r];
              const winner = collecting ? rel(view.lastTrick!.winner) : null;
              return (
                <motion.div
                  key={p.card.id}
                  className="absolute top-1/2 left-1/2"
                  style={{ marginLeft: -31, marginTop: -43, zIndex: 1 }}
                  initial={reduce ? { x: slot.x, y: slot.y } : { x: slot.from.x, y: slot.from.y, rotate: r * 20 - 30, opacity: 0.6 }}
                  animate={{ x: slot.x, y: slot.y, rotate: (r % 2 ? 90 : 0) + ((p.card.rank * 7) % 9) - 4, opacity: 1 }}
                  exit={winner !== null ? { x: SLOT[winner].from.x * 0.7, y: SLOT[winner].from.y * 0.7, opacity: 0, scale: 0.6, transition: { duration: 0.4 } } : { opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                >
                  <PlayingCardFace card={p.card} width={62} highlight={collecting && p.player === view.lastTrick?.winner} />
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
        {pod(byRel(3))}
      </div>

      <TurnBanner show={myTurn && view.phase === 'playing'}>Your turn — {view.trick.length ? 'follow suit' : 'lead any card'}</TurnBanner>

      <div className="flex items-end justify-between gap-2 px-4 pt-2">
        <MeStrip id={me} bid={view.bids[me]} won={view.tricksWon[me]} total={view.totals[me]} active={myTurn} />
      </div>

      {/* hand */}
      <div className="pb-[max(10px,env(safe-area-inset-bottom))]">
        {!inGame ? (
          <p className="py-8 text-center text-[15px] text-[#b5cdbf]">You’re watching this game.</p>
        ) : (
          <div className="overflow-x-auto px-2.5 pt-5 [scrollbar-width:none]">
            <div className="relative mx-auto" style={{ width: handWidth, height: cardW * 1.4 + 4 }}>
              <AnimatePresence>
                {view.hand.map((c, i) => {
                  const ok = legal.has(c.id);
                  return (
                    <motion.button
                      key={c.id}
                      type="button"
                      aria-label={`${ok ? 'Play' : 'Can’t play'} ${c.id}`}
                      aria-disabled={!ok}
                      className="absolute top-0 rounded-[8px]"
                      style={{ left: i * step, zIndex: i }}
                      initial={reduce ? false : { y: 70, opacity: 0 }}
                      animate={{ y: ok ? -14 : 0, opacity: 1 }}
                      exit={{ y: -120, opacity: 0, transition: { duration: 0.2 } }}
                      transition={{ type: 'spring', stiffness: 420, damping: 30, delay: reduce ? 0 : 0 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        if (!ok) {
                          play('error', { volume: 0.4 });
                          haptic('error');
                          return;
                        }
                        haptic('light');
                        send({ type: 'play', cardId: c.id });
                      }}
                    >
                      <PlayingCardFace card={c} width={cardW} dim={myTurn && view.phase === 'playing' && !ok} highlight={ok} />
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>

      {/* bidding */}
      <AnimatePresence>
        {view.canBid && (
          <motion.div
            className="absolute inset-x-3 top-[22%] z-20 mx-auto max-w-[420px] rounded-3xl border border-[#d6b06a]/40 bg-[#0d2c21]/95 p-4 text-[#f3eddf] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.9)]"
            initial={{ y: 30, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            role="dialog"
            aria-label="Call your tricks"
          >
            <p className="font-display text-[22px]">How many tricks will you take?</p>
            <p className="mt-0.5 text-[13px] text-[#a9c3b5]">Your hand looks good for about {suggestion}.</p>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {Array.from({ length: view.opts.maxBid }, (_, i) => i + 1).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => {
                    play('chip');
                    haptic('medium');
                    send({ type: 'bid', bid: b });
                  }}
                  className={`h-14 rounded-2xl font-display text-[24px] transition-transform active:scale-90 ${
                    b === suggestion ? 'plaque' : 'bg-[#f7f1e3] text-[#1f1b17] shadow-[inset_0_-3px_0_rgb(0_0_0/0.15)]'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* round summary */}
      <AnimatePresence>
        {view.phase === 'roundOver' && view.history.length > 0 && (
          <motion.div
            className="absolute inset-x-3 top-[18%] z-20 mx-auto max-w-[420px] rounded-3xl border border-[#d6b06a]/40 bg-[#0d2c21]/95 p-4 text-[#f3eddf] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.9)]"
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
            role="status"
          >
            <p className="font-display text-[22px]">Round {view.round} done</p>
            <ul className="mt-2 divide-y divide-white/10">
              {view.players.map((p) => (
                <RoundRow key={p} id={p} bid={view.bids[p] ?? 0} won={view.tricksWon[p]} score={view.history[view.history.length - 1][p]} total={view.totals[p]} />
              ))}
            </ul>
            <p className="mt-2 text-[13px] text-[#a9c3b5]">Next round deals in a few seconds…</p>
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={scores} onClose={() => setScores(false)} title="Score table">
        <ScoreTable view={view} />
      </Sheet>
    </div>
  );
}

function MeStrip({ id, bid, won, total, active }: { id: string; bid: number | null; won: number; total: number; active: boolean }) {
  const s = useSeat(id);
  return (
    <div className="flex items-center gap-2.5 text-[#f3eddf]">
      <Avatar avatar={s.avatar} color={s.color} size={34} active={active} />
      <div className="leading-tight">
        <p className="text-[14px] font-semibold">You</p>
        <p className="text-[12px] text-[#a9c3b5] tabular">
          {bid === null ? 'No call yet' : `Won ${won} of ${bid}`} · {total.toFixed(1)} pts
        </p>
      </div>
    </div>
  );
}

function RoundRow({ id, bid, won, score, total }: { id: string; bid: number; won: number; score: number; total: number }) {
  const s = useSeat(id);
  return (
    <li className="flex min-h-11 items-center gap-2.5">
      <Avatar avatar={s.avatar} color={s.color} size={28} />
      <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{s.name}</span>
      <span className="text-[13px] text-[#a9c3b5] tabular">
        {won}/{bid}
      </span>
      <span className={`w-12 text-right font-display text-[17px] tabular ${score < 0 ? 'text-[#ef6a5d]' : 'text-[#86d8a6]'}`}>
        {score > 0 ? '+' : ''}
        {score.toFixed(1)}
      </span>
      <span className="w-12 text-right text-[13px] text-[#a9c3b5] tabular">{total.toFixed(1)}</span>
    </li>
  );
}

function ScoreTable({ view }: { view: CBView }) {
  return (
    <div className="overflow-x-auto pb-3">
      <table className="w-full text-[14px] tabular">
        <thead>
          <tr className="text-text-3">
            <th className="py-2 text-left font-semibold">Round</th>
            {view.players.map((p) => (
              <HeaderCell key={p} id={p} />
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {view.history.map((r, i) => (
            <tr key={i}>
              <td className="py-2 text-text-3">{i + 1}</td>
              {view.players.map((p) => (
                <td key={p} className={`py-2 text-center ${r[p] < 0 ? 'text-danger' : 'text-text'}`}>
                  {r[p].toFixed(1)}
                </td>
              ))}
            </tr>
          ))}
          <tr className="font-display text-[17px]">
            <td className="py-2.5">Total</td>
            {view.players.map((p) => (
              <td key={p} className="py-2.5 text-center">
                {view.totals[p].toFixed(1)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {view.history.length === 0 && <p className="mt-2 text-[14px] text-text-3">Scores appear after the first round.</p>}
    </div>
  );
}

function HeaderCell({ id }: { id: string }) {
  const s = useSeat(id);
  return (
    <th className="py-2 text-center font-semibold">
      <span className="flex flex-col items-center gap-0.5">
        <Avatar avatar={s.avatar} color={s.color} size={26} />
        <span className="max-w-[64px] truncate text-[12px] text-text-2">{s.name}</span>
      </span>
    </th>
  );
}
