import { motion, useReducedMotion } from 'framer-motion';
import { Home as HomeIcon, RefreshCw, WifiOff } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { loadHostSnapshot, useSession } from '../store/session';
import { displayCode, normalizeCode } from '../net/protocol';
import { Button } from '../ui/controls';
import { CardBack } from '../ui/cards';
import { Lobby } from './Lobby';
import { GameScreen } from './GameScreen';

export function Room() {
  const params = useParams();
  const code = normalizeCode(params.code ?? '');
  const navigate = useNavigate();
  const { status, lobby, error, hint, role } = useSession(
    useShallow((s) => ({ status: s.status, lobby: s.lobby, error: s.error, hint: s.hint, role: s.role })),
  );

  useEffect(() => {
    if (!code) {
      navigate('/', { replace: true });
      return;
    }
    const s = useSession.getState();
    if (s.code === code && s.role && s.status !== 'error' && s.status !== 'lost' && s.status !== 'closed' && s.status !== 'kicked') return;
    const snap = loadHostSnapshot();
    if (snap && snap.code === code) void s.resumeRoom(snap);
    else void s.joinRoom(code);
  }, [code, navigate]);

  if (!code) return null;

  const retry = () => {
    const snap = loadHostSnapshot();
    if (role === 'host' && snap) void useSession.getState().resumeRoom(snap);
    else void useSession.getState().joinRoom(code);
  };
  const goHome = () => {
    useSession.getState().leave();
    navigate('/');
  };

  const fatal = status === 'error' || status === 'lost' || status === 'closed' || status === 'kicked';
  if (fatal) return <ProblemView code={code} title={error ?? 'Disconnected'} hint={hint} canRetry={status !== 'kicked'} onRetry={retry} onHome={goHome} />;
  if (!lobby) return <ConnectingView code={code} hosting={role === 'host'} onCancel={goHome} />;

  return (
    <>
      {status === 'reconnecting' && <ReconnectBanner />}
      {lobby.phase === 'lobby' ? <Lobby /> : <GameScreen />}
    </>
  );
}

function ReconnectBanner() {
  return (
    <div
      className="fixed inset-x-0 top-0 z-[45] flex justify-center px-4"
      style={{ paddingTop: 'max(8px, env(safe-area-inset-top))' }}
      role="status"
    >
      <div className="flex items-center gap-2 rounded-full bg-[#3a2a10] px-4 py-2 text-[13px] font-semibold text-[#ffe3a3] shadow-lg ring-1 ring-[#d6b06a]/50">
        <RefreshCw size={14} className="animate-spin" />
        Reconnecting to the host…
      </div>
    </div>
  );
}

function ConnectingView({ code, hosting, onCancel }: { code: string; hosting: boolean; onCancel: () => void }) {
  const reduce = useReducedMotion();
  return (
    <main className="felt flex min-h-dvh flex-col items-center justify-center gap-8 px-6 text-center safe-top safe-bottom" aria-busy="true">
      <div className="relative h-[120px] w-[150px]" aria-hidden>
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="absolute top-0 left-1/2"
            initial={{ x: '-50%', rotate: 0 }}
            animate={reduce ? { x: '-50%', rotate: (i - 1) * 12 } : { x: ['-50%', `calc(-50% + ${(i - 1) * 34}px)`, '-50%'], rotate: [0, (i - 1) * 16, 0] }}
            transition={{ duration: 1.4, repeat: reduce ? 0 : Infinity, ease: 'easeInOut', delay: i * 0.08 }}
          >
            <CardBack width={70} />
          </motion.div>
        ))}
      </div>
      <div>
        <p className="font-display text-[26px] text-[#f3eddf]">{hosting ? 'Opening your table' : `Finding ${displayCode(code)}`}</p>
        <p className="mt-2 max-w-[300px] text-[15px] text-[#b5cdbf]">
          {hosting ? 'Getting a room code from the connection broker…' : 'Connecting straight to the host’s phone. This takes a few seconds.'}
        </p>
      </div>
      <Button onFelt variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </main>
  );
}

function ProblemView({
  code,
  title,
  hint,
  canRetry,
  onRetry,
  onHome,
}: {
  code: string;
  title: string;
  hint: string | null;
  canRetry: boolean;
  onRetry: () => void;
  onHome: () => void;
}) {
  return (
    <main className="felt flex min-h-dvh flex-col px-6 safe-top safe-bottom">
      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-6">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#3a1714] text-[#ef6a5d] ring-1 ring-[#ef6a5d]/40">
          <WifiOff size={30} />
        </span>
        <div>
          <p className="text-[14px] font-semibold text-[#d6b06a]">{displayCode(code)}</p>
          <h1 className="mt-1 font-display text-[28px] leading-tight text-[#f3eddf]">{title}</h1>
          {hint && <p className="mt-3 text-[16px] leading-relaxed text-[#b5cdbf]">{hint}</p>}
        </div>
        <div className="flex flex-col gap-3">
          {canRetry && (
            <Button onFelt variant="primary" size="lg" block icon={<RefreshCw size={18} />} onClick={onRetry}>
              Try again
            </Button>
          )}
          <Button onFelt size="lg" block icon={<HomeIcon size={18} />} onClick={onHome}>
            Back to home
          </Button>
        </div>
      </div>
    </main>
  );
}
