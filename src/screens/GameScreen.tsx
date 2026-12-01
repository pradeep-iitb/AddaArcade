import { AnimatePresence, motion } from 'framer-motion';
import { Flag, LogOut, MoreHorizontal, Play, RotateCcw, SmilePlus, Trophy, BookOpen, Settings as SettingsIcon } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useSession } from '../store/session';
import { getGame } from '../games/registry';
import { Avatar } from '../ui/Avatar';
import { Button, IconButton } from '../ui/controls';
import { Sheet } from '../ui/Sheet';
import { ReactionPicker } from '../ui/Overlays';
import { ScoreboardSheet } from './Scoreboard';
import { SettingsSheet } from './SettingsSheet';
import { RulesBody } from './Home';
import { haptic, play } from '../lib/feedback';
import { CardBack, SuitIcon } from '../ui/cards';

const ColorClashTable = lazy(() => import('../tables/ColorClashTable'));
const CallbreakTable = lazy(() => import('../tables/CallbreakTable'));
const PokerTable = lazy(() => import('../tables/PokerTable'));
const LudoTable = lazy(() => import('../tables/LudoTable'));

export function GameScreen() {
  const navigate = useNavigate();
  const { lobby, me, role, view, viewGameId, viewMatchId } = useSession(
    useShallow((s) => ({ lobby: s.lobby!, me: s.me!, role: s.role, view: s.view, viewGameId: s.viewGameId, viewMatchId: s.viewMatchId })),
  );
  const move = useSession((s) => s.move);
  const react = useSession((s) => s.react);
  const isHost = role === 'host';
  const game = getGame(lobby.gameId);
  const [menu, setMenu] = useState(false);
  const [reactions, setReactions] = useState(false);
  const [scores, setScores] = useState(false);
  const [settings, setSettings] = useState(false);
  const [rules, setRules] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const spectator = !lobby.gamePlayers.includes(me);
  const ready = view && viewGameId === game.id && viewMatchId === lobby.matchId;

  const table = !ready ? (
    <Dealing />
  ) : game.id === 'colorclash' || game.id === 'nomercy' ? (
    <ColorClashTable view={view as never} me={me} move={move} />
  ) : game.id === 'callbreak' ? (
    <CallbreakTable view={view as never} me={me} move={move} />
  ) : game.id === 'poker' ? (
    <PokerTable view={view as never} me={me} move={move} />
  ) : (
    <LudoTable view={view as never} me={me} move={move} />
  );

  return (
    <main className="felt relative flex h-dvh flex-col overflow-hidden">
      <header className="relative z-20 flex items-center justify-between gap-2 px-3 safe-top">
        <IconButton onFelt label="Leave game" onClick={() => setConfirmLeave(true)}>
          <LogOut size={18} className="-scale-x-100" />
        </IconButton>
        <div className="min-w-0 text-center">
          <p className="truncate font-display text-[17px] leading-tight text-[#f3eddf]">{game.name}</p>
          <p className="text-[12px] text-[#a9c3b5]">{spectator ? 'Watching' : `ADDA-${lobby.code}`}</p>
        </div>
        <div className="flex gap-2">
          <IconButton onFelt label="React" onClick={() => setReactions(true)}>
            <SmilePlus size={19} />
          </IconButton>
          <IconButton onFelt label="More" onClick={() => setMenu(true)}>
            <MoreHorizontal size={19} />
          </IconButton>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        <Suspense fallback={<Dealing />}>{table}</Suspense>
      </div>

      <AnimatePresence>{lobby.phase === 'results' && <Results key={lobby.matchId} />}</AnimatePresence>

      <Sheet open={reactions} onClose={() => setReactions(false)} title="React">
        <ReactionPicker
          onPick={(e) => {
            react(e);
            setReactions(false);
          }}
        />
      </Sheet>

      <Sheet open={menu} onClose={() => setMenu(false)} title="Table menu">
        <div className="flex flex-col gap-2 pb-2">
          <Button block icon={<Trophy size={18} />} onClick={() => { setMenu(false); setScores(true); }}>
            Tonight’s scoreboard
          </Button>
          <Button block icon={<BookOpen size={18} />} onClick={() => { setMenu(false); setRules(true); }}>
            How to play {game.name}
          </Button>
          <Button block icon={<SettingsIcon size={18} />} onClick={() => { setMenu(false); setSettings(true); }}>
            Sound, vibration and theme
          </Button>
          {isHost && lobby.phase === 'playing' && (
            <Button
              block
              variant="danger"
              icon={<Flag size={18} />}
              onClick={() => {
                setMenu(false);
                useSession.getState().endGame();
              }}
            >
              End game now and score it
            </Button>
          )}
        </div>
      </Sheet>

      <ScoreboardSheet open={scores} onClose={() => setScores(false)} />
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
      <Sheet open={rules} onClose={() => setRules(false)} title={game.name}>
        <RulesBody id={game.id} />
      </Sheet>
      <Sheet
        open={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title={isHost ? 'Close the room?' : 'Leave this game?'}
        footer={
          <div className="grid grid-cols-2 gap-3 pb-1">
            <Button onClick={() => setConfirmLeave(false)}>Keep playing</Button>
            <Button
              variant="danger"
              onClick={() => {
                useSession.getState().leave();
                navigate('/');
              }}
            >
              {isHost ? 'Close room' : 'Leave'}
            </Button>
          </div>
        }
      >
        <p className="pb-2 text-[15px] text-text-2">
          {isHost
            ? 'You’re the host: closing ends the game for everyone. To pause, just keep the app open.'
            : 'A bot will play your seat. You can rejoin with the same code to take it back.'}
        </p>
      </Sheet>
    </main>
  );
}

function Dealing() {
  return (
    <div className="flex flex-1 items-center justify-center" aria-busy="true" aria-label="Dealing">
      <motion.div animate={{ rotate: [0, -6, 6, 0] }} transition={{ duration: 1.2, repeat: Infinity }}>
        <CardBack width={72} />
      </motion.div>
    </div>
  );
}

function Results() {
  const { lobby, me, role } = useSession(useShallow((s) => ({ lobby: s.lobby!, me: s.me, role: s.role })));
  const res = lobby.lastResult;
  const isHost = role === 'host';
  const won = !!(me && res?.winners.includes(me));
  const played = useRef(false);
  useEffect(() => {
    if (played.current || !res) return;
    played.current = true;
    play(won ? 'win' : 'shuffle', { volume: won ? 0.8 : 0.4 });
    haptic(won ? 'success' : 'medium');
  }, [res, won]);
  if (!res) return null;
  const game = getGame(res.gameId);
  const scores = res.scores ?? {};
  const order = [...lobby.gamePlayers].sort((a, b) => {
    const wa = res.winners.includes(a) ? 1 : 0;
    const wb = res.winners.includes(b) ? 1 : 0;
    return wb - wa || (scores[b] ?? 0) - (scores[a] ?? 0);
  });
  const host = lobby.seats.find((s) => s.isHost);
  const fmt = (v: number) => {
    if (game.id === 'colorclash' || game.id === 'nomercy') {
      if (lobby.options[game.id]?.target) return `${v} pts`;
      if (v <= -99) return 'knocked out';
      return v === 0 ? 'went out' : `${-v} card${v === -1 ? '' : 's'} left`;
    }
    if (game.id === 'callbreak') return v.toFixed(1);
    if (game.id === 'poker') return `${v >= 0 ? '+' : ''}${v.toLocaleString('en-IN')}`;
    return `${v}/4 home`;
  };

  return (
    <motion.div
      className="absolute inset-0 z-30 flex items-end justify-center bg-black/55 px-3 pb-3 sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-h"
    >
      <motion.div
        className="chrome-felt relative w-full max-w-[440px] overflow-hidden rounded-[28px] border border-line-strong bg-panel p-5 safe-bottom shadow-[0_30px_60px_-20px_rgb(0_0_0/0.9)]"
        initial={{ y: 80, scale: 0.94 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28, delay: 0.1 }}
      >
        <Burst />
        <div className="relative flex flex-col items-center text-center">
          <div className="flex -space-x-3">
            {res.winners.map((w) => {
              const n = lobby.names[w];
              return n ? <Avatar key={w} avatar={n.avatar} color={n.color} size={68} active /> : null;
            })}
          </div>
          <h2 id="results-h" className="mt-3 font-display text-[30px] leading-tight">
            {won ? 'You win!' : `${res.winners.map((w) => lobby.names[w]?.name ?? 'Someone').join(' & ')} ${res.winners.length > 1 ? 'win' : 'wins'}`}
          </h2>
          <p className="mt-1 text-[14px] text-text-2">{res.endedEarly ? `Ended by the host. ${res.summary ?? ''}` : res.summary}</p>
        </div>
        <ol className="relative mt-4 divide-y divide-line rounded-2xl border border-line bg-panel-2/70">
          {order.map((id) => {
            const n = lobby.names[id];
            const sb = lobby.scoreboard[id];
            return (
              <li key={id} className="flex min-h-12 items-center gap-3 px-3 py-1.5">
                <Avatar avatar={n?.avatar ?? '🙂'} color={n?.color ?? '#888'} size={32} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                  {n?.name ?? 'Player'}
                  {id === me && <span className="font-normal text-text-3"> (you)</span>}
                </span>
                {id in scores && <span className="text-[14px] text-text-2 tabular">{fmt(scores[id])}</span>}
                <span className="w-14 text-right text-[12px] text-text-3 tabular" title="Wins tonight">
                  <Trophy size={12} className="mr-0.5 inline -translate-y-px" />
                  {sb?.wins ?? 0}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="relative mt-4 flex flex-col gap-2.5">
          {isHost ? (
            <>
              <Button
                variant="primary"
                size="lg"
                block
                icon={<RotateCcw size={18} />}
                onClick={() => {
                  play('shuffle');
                  useSession.getState().start();
                }}
                quiet
              >
                Play {game.name} again
              </Button>
              <Button block icon={<Play size={17} />} onClick={() => useSession.getState().backToLobby()}>
                Pick another game
              </Button>
            </>
          ) : (
            <p className="py-2 text-center text-[14px] text-text-3" role="status">
              Waiting for {host?.name ?? 'the host'} to deal the next game…
            </p>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** A spray of suit glyphs behind the results card: the one celebratory moment. */
function Burst() {
  const suits = ['S', 'H', 'D', 'C'] as const;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-40 overflow-hidden" aria-hidden>
      {Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI - Math.PI;
        return (
          <motion.span
            key={i}
            className="absolute top-14 left-1/2"
            style={{ color: i % 2 ? 'var(--card-red)' : 'var(--accent)' }}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
            animate={{ x: Math.cos(angle) * (120 + (i % 3) * 30), y: Math.sin(angle) * (70 + (i % 4) * 12), opacity: [0, 1, 0], scale: 1, rotate: i * 40 }}
            transition={{ duration: 1.6, delay: 0.25 + (i % 5) * 0.04, ease: [0.16, 1, 0.3, 1] }}
          >
            <SuitIcon suit={suits[i % 4]} size={20} />
          </motion.span>
        );
      })}
    </div>
  );
}
