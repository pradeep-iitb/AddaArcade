import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PKView, PKMove } from '../games/poker';
import { CardBack, PlayingCardFace } from '../ui/cards';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/controls';
import { haptic, play } from '../lib/feedback';
import { EventTicker, useEventFeedback, useSeat, useTurnAlert, type FeedbackMap, type TableProps } from './common';

const feedback: FeedbackMap = (e, me) => {
  switch (e.kind) {
    case 'fold':
      return { sound: 'card', rate: 0.7, volume: 0.5 };
    case 'check':
      return { sound: 'tap', volume: 0.7 };
    case 'call':
    case 'raise':
      return { sound: 'chip' };
    case 'allin':
      return { sound: 'alert', haptic: 'heavy' };
    case 'street':
      return { sound: 'card' };
    case 'deal':
      return { sound: 'shuffle' };
    case 'win':
      return { sound: e.by === me ? 'win' : 'chip', haptic: e.by === me ? 'success' : undefined };
    case 'blinds':
      return { sound: 'alert', volume: 0.4 };
    default:
      return null;
  }
};

const fmt = (n: number) => n.toLocaleString('en-IN');

function Chip({ size = 18, color = '#c3352b' }: { size?: number; color?: string }) {
  return (
    <span
      className="chip-edge inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, ['--chip-a' as string]: '#f7f1e3', ['--chip-b' as string]: color }}
      aria-hidden
    >
      <span className="rounded-full" style={{ width: '62%', height: '62%', background: color, boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.6)' }} />
    </span>
  );
}

function chipColor(amount: number): string {
  if (amount >= 1000) return '#1f1b17';
  if (amount >= 250) return '#1f5fa8';
  if (amount >= 100) return '#2f8f57';
  return '#c3352b';
}

export default function PokerTable({ view, me, move }: TableProps<PKView>) {
  const reduce = useReducedMotion();
  const myTurn = !!view.my;
  useTurnAlert(myTurn);
  useEventFeedback(view.events, me, feedback);
  const send = (m: PKMove) => move(m);

  const n = view.seats.length;
  const myIdx = Math.max(0, view.seats.findIndex((s) => s.id === me));
  const ordered = useMemo(() => [...view.seats.slice(myIdx), ...view.seats.slice(0, myIdx)], [view.seats, myIdx]);
  const mine = view.seats.find((s) => s.id === me);
  const others = ordered.slice(mine ? 1 : 0);
  const winners = new Set(view.result?.pots.flatMap((p) => p.winners) ?? []);
  const winningCards = new Set(view.result?.winningCards ?? []);
  const showdown = view.phase !== 'betting';
  const toActName = useSeat(view.toAct ?? '').name;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <EventTicker events={view.events} />

      {/* the table */}
      <div className="relative min-h-0 flex-1 px-3">
        <div className="rail absolute inset-x-5 top-6 bottom-6 rounded-[46%/32%] p-[10px]">
          <div className="felt h-full w-full rounded-[46%/32%] shadow-[inset_0_10px_30px_rgb(0_0_0/0.55)]" />
        </div>

        {/* board + pot */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          <div className="flex items-center gap-2 rounded-full bg-black/35 px-3 py-1 text-[#f3eddf]">
            <Chip size={18} color={chipColor(view.pot)} />
            <span className="font-display text-[19px] tabular">{fmt(view.pot)}</span>
          </div>
          <div className="flex gap-1.5">
            {Array.from({ length: 5 }, (_, i) => {
              const c = view.board[i];
              return (
                <div key={i} className="relative" style={{ width: 50, height: 70 }}>
                  <div className="absolute inset-0 rounded-[6px] border border-dashed border-white/15" />
                  <AnimatePresence>
                    {c && (
                      <motion.div
                        key={c.id}
                        className="absolute inset-0"
                        initial={reduce ? false : { rotateY: 90, y: -30, opacity: 0 }}
                        animate={{ rotateY: 0, y: winningCards.has(c.id) && showdown ? -6 : 0, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 24, delay: reduce ? 0 : (i % 3) * 0.08 }}
                      >
                        <PlayingCardFace card={c} width={50} highlight={showdown && winningCards.has(c.id)} dim={showdown && winningCards.size > 0 && !winningCards.has(c.id)} />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
          <p className="text-[12px] text-[#a9c3b5] tabular">
            Hand #{view.handNo} · Blinds {fmt(view.sb)}/{fmt(view.bb)}
          </p>
          <AnimatePresence>
            {view.result && view.phase !== 'betting' && (
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ opacity: 0 }}
                className="max-w-[260px] rounded-2xl bg-[#f0d699] px-4 py-2 text-center text-[#2a1e0b] shadow-[0_12px_24px_-10px_rgb(0_0_0/0.8)]"
                role="status"
              >
                {view.result.pots.map((p, i) => (
                  <PotLine key={i} winners={p.winners} amount={p.amount} hand={p.hand} side={i > 0} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* opponents around the rail */}
        {others.map((s, i) => {
          const k = others.length;
          // spread opponents over the top arc, from left-bottom round to right-bottom
          const t = k === 1 ? 0.5 : i / (k - 1);
          // next player sits on my left; go clockwise over the top of the table (screen coords, y down).
          // Few opponents bunch toward the top; a full table wraps down both sides.
          const span = [0, 0, 0.5, 0.8, 1.0][k] ?? 1.16;
          const angle = Math.PI * (1.5 - span / 2 + t * span);
          const x = Math.min(88, Math.max(12, 50 + Math.cos(angle) * 44));
          const y = 50 + Math.sin(angle) * (n > 6 ? 44 : 40);
          return (
            <div key={s.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
              <PokerSeat
                seat={s}
                active={view.toAct === s.id}
                button={view.button === s.id}
                winner={winners.has(s.id)}
                handName={view.result?.handNames[s.id]}
                showdown={showdown}
                winningCards={winningCards}
              />
            </div>
          );
        })}
      </div>

      {/* me */}
      {mine ? (
        <div className="relative px-4 pt-1">
          <div className="flex items-end justify-between gap-3">
            <MyInfo id={me} stack={mine.stack} bet={mine.bet} active={myTurn} button={view.button === me} last={mine.lastAction} />
            <div className="flex gap-1.5">
              {mine.cards?.map((c, i) => (
                <motion.div
                  key={c.id + view.handNo}
                  initial={reduce ? false : { y: 60, rotate: 0, opacity: 0 }}
                  animate={{ y: winningCards.has(c.id) && showdown ? -8 : 0, rotate: i ? 6 : -6, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 22, delay: reduce ? 0 : i * 0.1 }}
                >
                  <PlayingCardFace card={c} width={70} dim={mine.folded} highlight={showdown && winningCards.has(c.id)} />
                </motion.div>
              ))}
              {(!mine.cards || mine.cards.length === 0) && <p className="pb-4 text-[13px] text-[#a9c3b5]">{mine.stack === 0 ? 'Busted' : 'Sitting this hand out'}</p>}
            </div>
          </div>
          {showdown && view.result?.handNames[me] && (
            <p className="mt-1 text-right text-[13px] font-semibold text-[#f0d699]">{view.result.handNames[me]}</p>
          )}
        </div>
      ) : (
        <p className="py-3 text-center text-[14px] text-[#b5cdbf]">You’re watching this game.</p>
      )}

      {/* actions */}
      <div className="px-3 pt-2 pb-[max(10px,env(safe-area-inset-bottom))]">
        {view.my ? (
          <BetBar view={view} onMove={send} />
        ) : view.canRebuy || view.canNextHand ? (
          <div className="flex gap-2.5">
            {view.canRebuy && (
              <Button onFelt variant="primary" size="lg" block onClick={() => { play('chip'); send({ type: 'rebuy' }); }}>
                Rebuy {fmt(view.opts.startStack)}
              </Button>
            )}
            {view.canNextHand && (
              <Button onFelt size="lg" block onClick={() => send({ type: 'nextHand' })}>
                Deal next hand
              </Button>
            )}
          </div>
        ) : (
          <div className="flex min-h-14 items-center justify-center text-[15px] font-semibold text-[#b5cdbf]" role="status">
            {view.phase === 'waiting'
              ? 'Waiting for someone to rebuy…'
              : view.phase === 'gameOver'
                ? 'Game over'
                : view.toAct
                  ? `${toActName} is thinking…`
                  : ''}
          </div>
        )}
      </div>
    </div>
  );
}

function PotLine({ winners, amount, hand, side }: { winners: string[]; amount: number; hand: string | null; side: boolean }) {
  const first = useSeat(winners[0] ?? '');
  const second = useSeat(winners[1] ?? '');
  const who = winners.length > 1 ? `${first.name} & ${winners.length > 2 ? `${winners.length - 1} others` : second.name} split` : `${first.name} wins`;
  return (
    <p className="text-[14px] leading-snug">
      <span className="font-bold">
        {side ? 'Side pot: ' : ''}
        {who} {fmt(amount)}
      </span>
      {hand && <span className="block text-[13px]">{hand}</span>}
    </p>
  );
}

function PokerSeat({
  seat,
  active,
  button,
  winner,
  handName,
  showdown,
  winningCards,
}: {
  seat: PKView['seats'][number];
  active: boolean;
  button: boolean;
  winner: boolean;
  handName?: string;
  showdown: boolean;
  winningCards: Set<string>;
}) {
  const s = useSeat(seat.id);
  return (
    <div className="flex w-[78px] flex-col items-center text-[#f3eddf]">
      <div className="relative">
        <Avatar avatar={s.avatar} color={s.color} size={42} active={active} dim={seat.folded || !seat.inHand} bot={s.isBot || s.botControlled} offline={s.offline} />
        {button && <DealerButton />}
        {seat.hasCards && !seat.cards && (
          <div className="absolute -right-4 -bottom-1 flex">
            <CardBack width={18} />
            <span className="-ml-2.5 rotate-12">
              <CardBack width={18} />
            </span>
          </div>
        )}
      </div>
      {seat.cards && showdown && (
        <div className="mt-1 flex gap-0.5">
          {seat.cards.map((c) => (
            <PlayingCardFace key={c.id} card={c} width={30} highlight={winningCards.has(c.id)} />
          ))}
        </div>
      )}
      <span className={`mt-0.5 max-w-full truncate text-[12px] font-semibold ${winner ? 'text-[#f0d699]' : ''}`}>{s.name}</span>
      <span className="text-[12px] text-[#a9c3b5] tabular">{seat.stack === 0 && !seat.allIn ? 'Busted' : fmt(seat.stack)}</span>
      {handName && showdown && <span className="max-w-[90px] truncate text-[10px] text-[#f0d699]">{handName}</span>}
      {!showdown && seat.lastAction && (
        <span className={`mt-0.5 rounded-full px-2 py-px text-[11px] font-bold ${seat.lastAction === 'All-in' ? 'bg-[#c3352b] text-white' : seat.lastAction === 'Fold' ? 'bg-black/40 text-[#a9c3b5]' : 'bg-[#f7f1e3] text-[#1f1b17]'}`}>
          {seat.lastAction}
        </span>
      )}
      {seat.bet > 0 && (
        <span className="mt-0.5 flex items-center gap-1 text-[12px] font-bold tabular">
          <Chip size={14} color={chipColor(seat.bet)} />
          {fmt(seat.bet)}
        </span>
      )}
    </div>
  );
}

function DealerButton() {
  return (
    <span
      className="absolute -top-1 -left-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#f7f1e3] text-[10px] font-black text-[#1f1b17] shadow-[0_2px_4px_rgb(0_0_0/0.5)]"
      aria-label="Dealer"
    >
      D
    </span>
  );
}

function MyInfo({ id, stack, bet, active, button, last }: { id: string; stack: number; bet: number; active: boolean; button: boolean; last: string | null }) {
  const s = useSeat(id);
  return (
    <div className="flex items-center gap-2.5 pb-2 text-[#f3eddf]">
      <div className="relative">
        <Avatar avatar={s.avatar} color={s.color} size={44} active={active} />
        {button && <DealerButton />}
      </div>
      <div className="leading-tight">
        <p className="flex items-center gap-1.5 font-display text-[22px] tabular">
          <Chip size={16} color={chipColor(stack)} />
          {fmt(stack)}
        </p>
        <p className="text-[12px] text-[#a9c3b5] tabular">
          {bet > 0 ? `In this round: ${fmt(bet)}` : last ?? 'Your stack'}
        </p>
      </div>
    </div>
  );
}

function BetBar({ view, onMove }: { view: PKView; onMove: (m: PKMove) => void }) {
  const my = view.my!;
  const [raising, setRaising] = useState(false);
  const min = my.minRaiseTo;
  const max = my.maxRaiseTo;
  const [to, setTo] = useState(min);
  useEffect(() => {
    setTo(min);
    setRaising(false);
  }, [min, max, view.handNo, view.street]);
  const potAfterCall = view.pot + my.toCall;
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  const quick = [
    { label: '½ pot', to: clamp(view.currentBet + potAfterCall / 2) },
    { label: 'Pot', to: clamp(view.currentBet + potAfterCall) },
    { label: 'All-in', to: max },
  ];
  const verb = view.currentBet === 0 ? 'Bet' : 'Raise to';
  const stepSize = Math.max(1, view.bb / 2);

  if (raising && my.canRaise) {
    return (
      <div className="rounded-3xl border border-[#d6b06a]/40 bg-[#0d2c21]/95 p-3 text-[#f3eddf]">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label="Less" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10" onClick={() => setTo(clamp(to - stepSize * 2))}>
            <Minus size={18} />
          </button>
          <div className="text-center">
            <p className="text-[12px] text-[#a9c3b5]">{to >= max ? 'All-in' : verb}</p>
            <p className="font-display text-[28px] leading-none tabular">{fmt(to)}</p>
          </div>
          <button type="button" aria-label="More" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10" onClick={() => setTo(clamp(to + stepSize * 2))}>
            <Plus size={18} />
          </button>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={stepSize}
          value={to}
          onChange={(e) => {
            setTo(clamp(Number(e.target.value)));
            haptic('tap');
          }}
          aria-label={`${verb} amount`}
          className="mt-3 h-11 w-full accent-[#d6b06a]"
        />
        <div className="mt-1 grid grid-cols-3 gap-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => {
                setTo(q.to);
                play('chip', { volume: 0.4 });
              }}
              className={`min-h-11 rounded-xl text-[14px] font-bold ${to === q.to ? 'bg-[#f0d699] text-[#2a1e0b]' : 'bg-white/10'}`}
            >
              {q.label}
            </button>
          ))}
        </div>
        <div className="mt-2.5 grid grid-cols-[1fr_2fr] gap-2">
          <Button onFelt onClick={() => setRaising(false)}>
            Back
          </Button>
          <Button
            onFelt
            variant="primary"
            onClick={() => {
              play('chip');
              haptic('medium');
              onMove(to >= max ? { type: 'allin' } : { type: 'raise', to });
            }}
            quiet
          >
            {to >= max ? `All-in ${fmt(max)}` : `${verb} ${fmt(to)}`}
          </Button>
        </div>
      </div>
    );
  }

  const callAllIn = my.canCall && my.toCall >= my.stack;
  return (
    <div className="grid grid-cols-3 gap-2">
      <Button onFelt size="lg" className="!px-2" onClick={() => onMove({ type: 'fold' })}>
        Fold
      </Button>
      {my.canCheck ? (
        <Button onFelt size="lg" className="!px-2" onClick={() => onMove({ type: 'check' })}>
          Check
        </Button>
      ) : (
        <Button onFelt size="lg" className="!px-2" onClick={() => { play('chip'); onMove(callAllIn ? { type: 'allin' } : { type: 'call' }); }} quiet>
          {callAllIn ? `All-in ${fmt(my.toCall)}` : `Call ${fmt(my.toCall)}`}
        </Button>
      )}
      {my.canRaise ? (
        <Button onFelt variant="primary" size="lg" className="!px-2" onClick={() => setRaising(true)}>
          {view.currentBet === 0 ? 'Bet' : 'Raise'}
        </Button>
      ) : (
        <Button onFelt variant="primary" size="lg" className="!px-2" disabled>
          Raise
        </Button>
      )}
    </div>
  );
}
