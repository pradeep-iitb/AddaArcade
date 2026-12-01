import { motion, useReducedMotion } from 'framer-motion';
import { Star } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LudoColor, LudoMove, LudoView } from '../games/ludo';
import { HOME, SAFE_SQUARES, START_INDEX } from '../games/ludo';
import { Die } from '../ui/Die';
import { Avatar } from '../ui/Avatar';
import { haptic, play } from '../lib/feedback';
import { EventTicker, useEventFeedback, useSeat, useTurnAlert, type FeedbackMap, type TableProps } from './common';
import { BASE_ORIGIN, COLOR_LABEL, COLOR_VAR, CORNER, LANES, TRACK, pathBetween, tokenPos } from './ludoBoard';

const feedback: FeedbackMap = (e, me) => {
  switch (e.kind) {
    case 'roll':
      return null; // the die plays its own sound
    case 'move':
    case 'enter':
      return { sound: 'hop' };
    case 'capture':
      return { sound: 'capture', haptic: e.by === me ? 'success' : 'heavy' };
    case 'home':
      return { sound: 'win', volume: 0.45 };
    case 'forfeit':
    case 'nomove':
      return { sound: 'error', volume: 0.5 };
    default:
      return null;
  }
};

const COLORS: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

export default function LudoTable({ view, me, move }: TableProps<LudoView>) {
  const reduce = useReducedMotion();
  const myColor = view.colors[me] as LudoColor | undefined;
  const myTurn = view.turn === me && view.phase !== 'over';
  useTurnAlert(myTurn);
  useEventFeedback(view.events, me, feedback);
  const send = (m: LudoMove) => move(m);

  // rotate so my base sits bottom-left
  const rot = myColor ? (3 - CORNER[myColor] + 4) % 4 : 0;
  const screenCorner = (col: LudoColor) => (CORNER[col] + rot) % 4;
  const playerAt = (corner: number) => view.players.find((p) => screenCorner(view.colors[p]) === corner);

  // board size: fit width and leave room for pods and the die
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(340);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize(Math.floor(Math.min(r.width - 16, r.height - 8, 520)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cell = size / 15;

  // dice roll animation
  const [rolling, setRolling] = useState(false);
  const lastRollSeq = useRef<number | null>(null);
  useEffect(() => {
    const roll = [...view.events].reverse().find((e) => e.kind === 'roll');
    if (!roll) return;
    if (lastRollSeq.current === null) {
      lastRollSeq.current = roll.seq;
      return;
    }
    if (roll.seq === lastRollSeq.current) return;
    lastRollSeq.current = roll.seq;
    play('dice');
    if (roll.by === me && roll.count === 6) haptic('success');
    setRolling(true);
    const t = setTimeout(() => setRolling(false), reduce ? 50 : 520);
    return () => clearTimeout(t);
  }, [view.events, me, reduce]);

  const movable = new Set(myTurn && view.phase === 'move' && !rolling ? view.movable : []);
  const turnSeat = useSeat(view.turn);
  const turnColor = view.colors[view.turn];

  // group tokens per cell so stacked tokens stay visible
  const tokens = useMemo(() => {
    const list: { pid: string; color: LudoColor; idx: number; progress: number; key: string }[] = [];
    for (const pid of view.players) view.tokens[pid].forEach((p, idx) => list.push({ pid, color: view.colors[pid], idx, progress: p, key: `${pid}-${idx}` }));
    const groups = new Map<string, number>();
    return list.map((t) => {
      const [x, y] = tokenPos(t.color, t.progress, t.idx);
      const k = t.progress < 0 ? `${t.key}` : `${x.toFixed(2)},${y.toFixed(2)}`;
      const n = groups.get(k) ?? 0;
      groups.set(k, n + 1);
      return { ...t, x, y, stackIndex: n };
    });
  }, [view.players, view.tokens, view.colors]);
  const stackSizes = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tokens) if (t.progress >= 0) m.set(`${t.x.toFixed(2)},${t.y.toFixed(2)}`, (m.get(`${t.x.toFixed(2)},${t.y.toFixed(2)}`) ?? 0) + 1);
    return m;
  }, [tokens]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <EventTicker events={view.events} />
      <div className="flex justify-between px-3">
        <LudoPod pid={playerAt(0)} view={view} />
        <LudoPod pid={playerAt(1)} view={view} right />
      </div>

      <div ref={wrap} className="flex min-h-0 flex-1 items-center justify-center">
        <div className="rail relative rounded-[18px] p-[6px]" style={{ width: size + 12, height: size + 12 }}>
          <div className="relative overflow-hidden rounded-[13px] bg-[#f7f1e3]" style={{ width: size, height: size, transform: `rotate(${rot * 90}deg)` }}>
            <BoardArt cell={cell} />
            {tokens.map((t) => {
              const k = `${t.x.toFixed(2)},${t.y.toFixed(2)}`;
              const stack = t.progress >= 0 ? stackSizes.get(k) ?? 1 : 1;
              const off = stack > 1 ? (t.stackIndex - (stack - 1) / 2) * cell * 0.22 : 0;
              return (
                <Token
                  key={t.key}
                  color={t.color}
                  progress={t.progress}
                  idx={t.idx}
                  cell={cell}
                  offset={off}
                  scale={stack > 1 ? 0.78 : 1}
                  rotation={rot * 90}
                  movable={t.pid === me && movable.has(t.idx)}
                  onMove={() => {
                    haptic('light');
                    send({ type: 'move', token: t.idx });
                  }}
                  reduce={!!reduce}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex justify-between px-3">
        <LudoPod pid={playerAt(3)} view={view} />
        <LudoPod pid={playerAt(2)} view={view} right />
      </div>

      {/* dice */}
      <div className="flex items-center justify-center gap-4 px-4 pt-1 pb-[max(12px,env(safe-area-inset-bottom))]">
        <motion.button
          type="button"
          disabled={!view.canRoll || rolling}
          onClick={() => {
            haptic('medium');
            setRolling(true);
            send({ type: 'roll' });
          }}
          aria-label={view.canRoll ? 'Roll the dice' : `Dice: ${view.dice ?? 'not rolled'}`}
          className="relative rounded-[22px] disabled:cursor-default"
          animate={
            rolling && !reduce
              ? { rotate: [0, -25, 30, -15, 10, 0], y: [0, -26, 0, -10, 0, 0] }
              : view.canRoll && !reduce
                ? { scale: [1, 1.07, 1] }
                : { rotate: 0, scale: 1 }
          }
          transition={rolling ? { duration: 0.5 } : { duration: 1.1, repeat: view.canRoll ? Infinity : 0 }}
        >
          <Die
            value={rolling ? ((Date.now() >> 6) % 6) + 1 : view.dice ?? 6}
            size={72}
            color={turnColor ? lighten(turnColor) : '#f7f1e3'}
          />
          {view.canRoll && <span className="absolute inset-0 rounded-[18px] ring-4 ring-[#f0d699]/80" aria-hidden />}
        </motion.button>
        <div className="min-w-[150px] text-[#f3eddf]" role="status">
          <p className="font-display text-[20px] leading-tight">
            {view.phase === 'over'
              ? 'Game over'
              : myTurn
                ? view.canRoll
                  ? 'Tap to roll'
                  : view.movable.length
                    ? 'Tap a glowing token'
                    : 'Your turn'
                : `${turnSeat.name}’s turn`}
          </p>
          <p className="text-[13px] text-[#a9c3b5]">
            {turnColor ? COLOR_LABEL[turnColor] : ''}
            {view.opts.turnTimer > 0 && view.phase !== 'over' && <TurnClock key={`${view.step}-${view.turn}`} seconds={view.opts.turnTimer} />}
          </p>
        </div>
      </div>
    </div>
  );
}

function lighten(col: LudoColor): string {
  return { red: '#fde3df', green: '#dff3e6', yellow: '#fbefc9', blue: '#dde9fa' }[col];
}

function TurnClock({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setLeft(Math.max(0, seconds - Math.floor((Date.now() - start) / 1000))), 250);
    return () => clearInterval(t);
  }, [seconds]);
  return <span className={`ml-2 tabular ${left <= 5 ? 'font-bold text-[#ef6a5d]' : ''}`}> · {left}s</span>;
}

function LudoPod({ pid, view, right }: { pid?: string; view: LudoView; right?: boolean }) {
  const s = useSeat(pid ?? '');
  if (!pid) return <div className="h-[52px] w-[140px]" />;
  const color = view.colors[pid];
  const home = view.tokens[pid].filter((t) => t === HOME).length;
  const active = view.turn === pid && view.phase !== 'over';
  return (
    <div className={`flex h-[52px] items-center gap-2 ${right ? 'flex-row-reverse text-right' : ''}`}>
      <span className="rounded-full p-[3px]" style={{ background: COLOR_VAR[color] }}>
        <Avatar avatar={s.avatar} color={s.color} size={38} active={active} bot={s.isBot || s.botControlled} offline={s.offline} />
      </span>
      <div className="leading-tight text-[#f3eddf]">
        <p className={`max-w-[110px] truncate text-[13px] font-semibold ${active ? 'text-[#f0d699]' : ''}`}>{s.name}</p>
        <p className="text-[12px] text-[#a9c3b5] tabular">{home}/4 home</p>
      </div>
    </div>
  );
}

function Token({
  color,
  progress,
  idx,
  cell,
  offset,
  scale,
  rotation,
  movable,
  onMove,
  reduce,
}: {
  color: LudoColor;
  progress: number;
  idx: number;
  cell: number;
  offset: number;
  scale: number;
  rotation: number;
  movable: boolean;
  onMove: () => void;
  reduce: boolean;
}) {
  const prev = useRef(progress);
  const [x, y] = tokenPos(color, progress, idx);
  const size = cell * 0.78 * scale;
  let left: number | number[] = x * cell - size / 2 + offset;
  let top: number | number[] = y * cell - size / 2 + offset;
  let duration = 0.3;
  if (!reduce && progress !== prev.current && progress > prev.current && prev.current >= 0) {
    const path = pathBetween(color, prev.current, progress, idx);
    if (path.length > 1) {
      left = path.map(([px]) => px * cell - size / 2 + offset);
      top = path.map(([, py]) => py * cell - size / 2 + offset);
      duration = 0.16 * path.length;
    }
  }
  useEffect(() => {
    if (!reduce && progress > prev.current && prev.current >= 0) {
      const steps = progress - prev.current;
      for (let i = 1; i < steps; i++) setTimeout(() => play('hop', { volume: 0.35, rate: 1 + i * 0.04 }), i * 160);
    }
    prev.current = progress;
  }, [progress, reduce]);

  return (
    <motion.button
      type="button"
      disabled={!movable}
      onClick={onMove}
      aria-label={`${COLOR_LABEL[color]} token ${idx + 1}${movable ? ', tap to move' : ''}`}
      className="absolute rounded-full disabled:cursor-default"
      style={{ width: size, height: size, zIndex: movable ? 5 : 2, rotate: -rotation }}
      initial={false}
      animate={{ left, top, scale: movable ? [1, 1.14, 1] : 1 }}
      transition={{
        left: { duration, ease: 'easeInOut' },
        top: { duration, ease: 'easeInOut' },
        scale: movable ? { duration: 0.8, repeat: Infinity } : { duration: 0.2 },
      }}
    >
      {/* bigger invisible hit area for thumbs */}
      <span className="absolute -inset-2 rounded-full" aria-hidden />
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${COLOR_VAR[color]} 55%, white), ${COLOR_VAR[color]} 55%, color-mix(in srgb, ${COLOR_VAR[color]} 65%, black))`,
          boxShadow: movable
            ? '0 0 0 2.5px #fffaf0, 0 0 0 5px #1f1b17, 0 4px 8px rgb(0 0 0 / 0.5)'
            : '0 0 0 2px #fffaf0, 0 3px 5px rgb(0 0 0 / 0.45)',
        }}
      />
      <span className="absolute inset-[30%] rounded-full bg-white/55" aria-hidden />
    </motion.button>
  );
}

function BoardArt({ cell }: { cell: number }) {
  const sq = (x: number, y: number, bg: string, key: string, children?: React.ReactNode) => (
    <div
      key={key}
      className="absolute flex items-center justify-center"
      style={{ left: (x - 0.5) * cell, top: (y - 0.5) * cell, width: cell, height: cell, background: bg, boxShadow: 'inset 0 0 0 0.5px rgb(31 27 23 / 0.28)' }}
    >
      {children}
    </div>
  );
  const startColor: Record<number, LudoColor> = Object.fromEntries(COLORS.map((col) => [START_INDEX[col], col]));
  return (
    <div className="absolute inset-0" aria-hidden>
      {/* bases */}
      {COLORS.map((col) => {
        const [ox, oy] = BASE_ORIGIN[col];
        return (
          <div key={col} className="absolute" style={{ left: ox * cell, top: oy * cell, width: cell * 6, height: cell * 6, background: COLOR_VAR[col] }}>
            <div className="absolute rounded-[14%] bg-[#fffaf0]" style={{ inset: cell * 0.8 }} />
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="absolute rounded-full"
                style={{
                  width: cell * 1.15,
                  height: cell * 1.15,
                  left: (i % 2 ? 4.1 : 1.9) * cell - cell * 0.575,
                  top: (i >= 2 ? 4.1 : 1.9) * cell - cell * 0.575,
                  background: `color-mix(in srgb, ${COLOR_VAR[col]} 30%, white)`,
                  boxShadow: `inset 0 0 0 1.5px ${COLOR_VAR[col]}`,
                }}
              />
            ))}
          </div>
        );
      })}
      {/* track */}
      {TRACK.map(([x, y], i) => {
        const owner = startColor[i];
        const star = SAFE_SQUARES.includes(i) && owner === undefined;
        return sq(
          x,
          y,
          owner ? COLOR_VAR[owner] : '#fffaf0',
          `t${i}`,
          star ? <Star size={cell * 0.6} strokeWidth={2} color="#8a7a5a" fill="#e9dcb9" /> : owner ? <Star size={cell * 0.55} strokeWidth={2.2} color="#fffaf0" /> : null,
        );
      })}
      {/* home lanes */}
      {COLORS.map((col) => LANES[col].map(([x, y], i) => sq(x, y, COLOR_VAR[col], `l${col}${i}`)))}
      {/* centre */}
      <svg className="absolute" style={{ left: cell * 6, top: cell * 6, width: cell * 3, height: cell * 3 }} viewBox="0 0 3 3">
        <path d="M0 0 1.5 1.5 0 3Z" fill="var(--lu-red)" />
        <path d="M0 0 3 0 1.5 1.5Z" fill="var(--lu-green)" />
        <path d="M3 0 3 3 1.5 1.5Z" fill="var(--lu-yellow)" />
        <path d="M0 3 3 3 1.5 1.5Z" fill="var(--lu-blue)" />
      </svg>
    </div>
  );
}
