import { motion, useReducedMotion } from 'framer-motion';
import { Plus, QrCode, RotateCcw, Settings as SettingsIcon, ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useProfile } from '../store/profile';
import { clearHostSnapshot, loadHostSnapshot, useSession } from '../store/session';
import { GAMES, getGame } from '../games/registry';
import { RULES } from '../games/rules';
import { Avatar } from '../ui/Avatar';
import { Button, IconButton } from '../ui/controls';
import { GameArt } from '../ui/GameArt';
import { Sheet } from '../ui/Sheet';
import { Wordmark } from '../ui/Wordmark';
import { SettingsSheet } from './SettingsSheet';
import { play, haptic } from '../lib/feedback';
import { displayCode } from '../net/protocol';

export function Home() {
  const profile = useProfile((s) => s.profile)!;
  const navigate = useNavigate();
  const createRoom = useSession((s) => s.createRoom);
  const resumeRoom = useSession((s) => s.resumeRoom);
  const session = useSession(useShallow((s) => ({ role: s.role, code: s.code, status: s.status })));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rulesFor, setRulesFor] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState(() => loadHostSnapshot());
  const reduce = useReducedMotion();
  const activeRoom = session.role && session.code && session.status !== 'error' ? session.code : null;

  const create = async () => {
    setBusy(true);
    play('shuffle');
    const code = await createRoom();
    setBusy(false);
    if (code) navigate(`/room/${code}`);
    else {
      const { error } = useSession.getState();
      useSession.getState().notify(error ?? 'Couldn’t create a room', 'error');
    }
  };

  const resume = async () => {
    if (!snapshot) return;
    setBusy(true);
    const code = await resumeRoom(snapshot);
    setBusy(false);
    if (code) navigate(`/room/${code}`);
  };

  const fan = useMemo(() => GAMES.map((g) => g.id), []);

  return (
    <main className="chrome-felt felt flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-5 safe-top safe-bottom">
        <header className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex min-h-11 items-center gap-2.5 rounded-full py-1 pr-4 pl-1 ring-1 ring-line transition-colors hover:bg-panel/60"
            aria-label={`Your seat: ${profile.name}. Edit profile`}
          >
            <Avatar avatar={profile.avatar} color={profile.color} size={36} />
            <span className="max-w-[150px] truncate text-[15px] font-semibold">{profile.name}</span>
          </button>
          <IconButton label="Settings" onClick={() => setSettingsOpen(true)}>
            <SettingsIcon size={20} />
          </IconButton>
        </header>

        <section className="flex flex-1 flex-col items-center justify-center py-6">
          <Wordmark size="lg" />
          <p className="mt-3 text-center text-[15px] text-text-2">Card nights with your friends, phone to phone.</p>

          <div className="relative mt-9 h-[176px] w-full max-w-[360px]" role="list" aria-label="Games">
            {fan.map((id, i) => {
              const mid = (fan.length - 1) / 2;
              const off = i - mid;
              return (
                <motion.button
                  key={id}
                  type="button"
                  role="listitem"
                  aria-label={`${getGame(id).name}: how to play`}
                  onClick={() => {
                    play('card');
                    haptic('light');
                    setRulesFor(id);
                  }}
                  className="absolute bottom-0 left-1/2 origin-bottom rounded-[10px]"
                  initial={reduce ? false : { x: '-50%', y: 120, rotate: 0, opacity: 0 }}
                  animate={{ x: `calc(-50% + ${off * 52}px)`, y: Math.abs(off) * 9, rotate: off * 9, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 22, delay: reduce ? 0 : 0.15 + i * 0.07 }}
                  whileHover={{ y: Math.abs(off) * 9 - 10 }}
                  whileTap={{ scale: 0.95 }}
                  style={{ zIndex: 10 - Math.abs(Math.round(off)) }}
                >
                  <GameArt id={id} width={80} />
                </motion.button>
              );
            })}
          </div>
          <p className="mt-5 text-[13px] text-text-3">Tap a card to read how it plays</p>
        </section>

        <section className="flex flex-col gap-3 pb-2">
          {activeRoom && (
            <button
              type="button"
              onClick={() => navigate(`/room/${activeRoom}`)}
              className="flex min-h-14 items-center gap-3 rounded-2xl border border-line-strong bg-panel/85 px-4 text-left"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-ok shadow-[0_0_0_4px_color-mix(in_srgb,var(--ok)_25%,transparent)]" />
              <span className="flex-1">
                <span className="block text-[15px] font-semibold">Back to {displayCode(activeRoom)}</span>
                <span className="block text-[13px] text-text-3">You’re still in this room</span>
              </span>
              <ArrowRight size={20} className="text-accent" />
            </button>
          )}
          {!activeRoom && snapshot && (
            <div className="flex items-center gap-3 rounded-2xl border border-line-strong bg-panel/85 p-3 pl-4">
              <span className="flex-1">
                <span className="block text-[15px] font-semibold">{displayCode(snapshot.code)} is still open</span>
                <span className="block text-[13px] text-text-3">
                  {snapshot.lobby.phase === 'playing' ? `${getGame(snapshot.lobby.gameId).name} in progress` : 'Your room from earlier'}
                </span>
              </span>
              <Button size="sm" variant="primary" icon={<RotateCcw size={16} />} onClick={resume} disabled={busy}>
                Resume
              </Button>
              <button
                type="button"
                className="min-h-11 px-2 text-[13px] font-semibold text-text-3 hover:text-text"
                onClick={() => {
                  clearHostSnapshot();
                  setSnapshot(null);
                }}
              >
                Dismiss
              </button>
            </div>
          )}
          <Button variant="primary" size="lg" block icon={<Plus size={20} strokeWidth={2.5} />} onClick={create} disabled={busy} quiet>
            {busy ? 'Opening your table…' : 'Create room'}
          </Button>
          <Button size="lg" block icon={<QrCode size={20} />} onClick={() => navigate('/join')}>
            Join room
          </Button>
        </section>
      </div>

      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Sheet open={!!rulesFor} onClose={() => setRulesFor(null)} title={rulesFor ? getGame(rulesFor).name : ''}>
        {rulesFor && <RulesBody id={rulesFor} />}
      </Sheet>
    </main>
  );
}

export function RulesBody({ id }: { id: string }) {
  const r = RULES[id];
  return (
    <div className="space-y-4 pb-2">
      <div className="flex items-start gap-4">
        <GameArt id={id} width={64} />
        <div>
          <p className="text-[13px] font-semibold text-accent">{r.players}</p>
          <p className="mt-1 text-[16px] leading-snug text-text">{r.summary}</p>
        </div>
      </div>
      <ul className="space-y-2.5">
        {r.points.map((p) => (
          <li key={p} className="flex gap-3 text-[15px] leading-snug text-text-2">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 bg-accent" aria-hidden />
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}
