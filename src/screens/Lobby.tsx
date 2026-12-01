import { AnimatePresence, motion } from 'framer-motion';
import { Bot, Copy, Crown, LogOut, Play, QrCode, Settings as SettingsIcon, Share2, Trophy, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useSession } from '../store/session';
import { GAMES, getGame, seatCheck } from '../games/registry';
import { displayCode, joinLink, MAX_SEATS } from '../net/protocol';
import { Avatar } from '../ui/Avatar';
import { Button, IconButton, Segmented, Toggle } from '../ui/controls';
import { GameArt } from '../ui/GameArt';
import { QR } from '../ui/QR';
import { Sheet } from '../ui/Sheet';
import { SettingsSheet } from './SettingsSheet';
import { ScoreboardSheet } from './Scoreboard';
import { RulesBody } from './Home';
import { haptic, play } from '../lib/feedback';

export function Lobby() {
  const navigate = useNavigate();
  const { lobby, me, role } = useSession(useShallow((s) => ({ lobby: s.lobby!, me: s.me, role: s.role })));
  const actions = useSession(
    useShallow((s) => ({
      setGame: s.setGame,
      setOption: s.setOption,
      addBot: s.addBot,
      kick: s.kick,
      start: s.start,
      leave: s.leave,
      notify: s.notify,
    })),
  );
  const isHost = role === 'host';
  const [showQr, setShowQr] = useState(isHost && lobby.seats.length <= 1);
  const [settings, setSettings] = useState(false);
  const [scores, setScores] = useState(false);
  const [rules, setRules] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const game = getGame(lobby.gameId);
  const options = lobby.options[game.id] ?? {};
  const link = joinLink(lobby.code);
  const host = lobby.seats.find((s) => s.isHost);
  const humans = lobby.seats.filter((s) => !s.isBot && s.connected).length;
  const bots = lobby.seats.filter((s) => s.isBot).length;
  const problem = seatCheck(game.id, humans, bots);
  const anyScores = Object.keys(lobby.scoreboard).length > 0;

  const share = async () => {
    const text = `Join my Adda Arcade table: ${displayCode(lobby.code)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Adda Arcade', text, url: link });
        return;
      } catch {
        /* cancelled: fall through to copy */
        return;
      }
    }
    await copy();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      actions.notify('Invite link copied');
      haptic('light');
    } catch {
      actions.notify(link);
    }
  };

  return (
    <main className="chrome-felt felt min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4 safe-top">
        <header className="flex items-center justify-between gap-2 pt-1 pb-3">
          <IconButton label={isHost ? 'Close room' : 'Leave room'} onClick={() => setConfirmLeave(true)}>
            <LogOut size={19} className="-scale-x-100" />
          </IconButton>
          <div className="text-center">
            <p className="text-[12px] font-semibold text-text-3">{isHost ? 'You’re hosting' : `${host?.name ?? 'Host'}’s table`}</p>
            <p className="font-display text-[20px] leading-tight">{displayCode(lobby.code)}</p>
          </div>
          <div className="flex gap-2">
            {anyScores && (
              <IconButton label="Tonight’s scoreboard" onClick={() => setScores(true)}>
                <Trophy size={19} />
              </IconButton>
            )}
            <IconButton label="Settings" onClick={() => setSettings(true)}>
              <SettingsIcon size={19} />
            </IconButton>
          </div>
        </header>

        {/* invite */}
        <section aria-labelledby="invite-h" className="rounded-3xl border border-line bg-panel/85 p-4 shadow-[var(--shadow)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="invite-h" className="text-[14px] font-semibold text-text-2">
                Invite friends
              </h2>
              <button
                type="button"
                onClick={copy}
                className="font-display text-[34px] leading-tight tracking-[0.01em] text-accent"
                aria-label={`Room code ${displayCode(lobby.code)}. Copy invite link`}
              >
                {displayCode(lobby.code)}
              </button>
            </div>
            <IconButton label={showQr ? 'Hide QR code' : 'Show QR code'} onClick={() => setShowQr((v) => !v)} aria-expanded={showQr}>
              <QrCode size={20} />
            </IconButton>
          </div>
          <AnimatePresence initial={false}>
            {showQr && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div className="flex flex-col items-center gap-2 pt-3 pb-1">
                  <QR value={link} size={196} />
                  <p className="text-[13px] text-text-3">Friends scan this with Join room → Scan QR, or any camera.</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Button size="sm" icon={<Share2 size={17} />} onClick={share}>
              Share link
            </Button>
            <Button size="sm" icon={<Copy size={17} />} onClick={copy}>
              Copy link
            </Button>
          </div>
        </section>

        {/* seats */}
        <section aria-labelledby="seats-h" className="mt-5">
          <div className="mb-2 flex items-end justify-between px-1">
            <h2 id="seats-h" className="font-display text-[20px]">
              At the table <span className="font-sans text-[15px] text-text-3 tabular">{lobby.seats.length}/{MAX_SEATS}</span>
            </h2>
            {isHost && game.supportsBots && lobby.seats.length < MAX_SEATS && (
              <Button size="sm" variant="ghost" icon={<Bot size={17} />} onClick={() => actions.addBot()}>
                Add bot
              </Button>
            )}
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-panel/85">
            <AnimatePresence initial={false}>
              {lobby.seats.map((s) => (
                <motion.li
                  key={s.id}
                  layout
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                  className="flex min-h-16 items-center gap-3 px-4 py-2"
                >
                  <Avatar avatar={s.avatar} color={s.color} size={40} bot={s.isBot} offline={!s.isBot && !s.connected} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-[16px] font-semibold">
                      <span className="truncate">{s.name}</span>
                      {s.id === me && <span className="text-[13px] font-medium text-text-3">(you)</span>}
                      {s.isHost && <Crown size={15} className="shrink-0 text-accent" aria-label="Host" />}
                    </p>
                    <p className="text-[13px] text-text-3">
                      {s.isBot ? 'Bot' : !s.connected ? 'Disconnected — waiting for them' : s.isHost ? 'Host' : 'Ready'}
                      {lobby.scoreboard[s.id]?.wins ? ` · ${lobby.scoreboard[s.id].wins} win${lobby.scoreboard[s.id].wins > 1 ? 's' : ''} tonight` : ''}
                    </p>
                  </div>
                  {isHost && !s.isHost && (
                    <IconButton label={s.isBot ? `Remove ${s.name}` : `Remove ${s.name} from the room`} onClick={() => actions.kick(s.id)}>
                      <UserMinus size={18} />
                    </IconButton>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {lobby.seats.length === 1 && (
            <p className="mt-2 px-1 text-[13px] text-text-3">Share the code above. Friends show up here as they join{game.supportsBots ? ', or add a bot' : ''}.</p>
          )}
        </section>

        {/* game choice */}
        <section aria-labelledby="game-h" className="mt-5">
          <div className="mb-2 flex items-end justify-between px-1">
            <h2 id="game-h" className="font-display text-[20px]">
              {isHost ? 'Pick a game' : 'Up next'}
            </h2>
            <button type="button" className="min-h-11 px-1 text-[14px] font-semibold text-accent" onClick={() => setRules(true)}>
              How it plays
            </button>
          </div>
          {isHost ? (
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pt-1 pb-3" role="radiogroup" aria-label="Game">
              {GAMES.map((g) => {
                const active = g.id === game.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      if (!active) {
                        play('card');
                        haptic('light');
                        actions.setGame(g.id);
                      }
                    }}
                    className={`flex w-[118px] shrink-0 snap-start flex-col items-center gap-2 rounded-2xl p-3 text-center transition-[background-color,box-shadow] duration-200 ${
                      active ? 'bg-panel-3 shadow-[0_0_0_2.5px_var(--accent)]' : 'bg-panel/80 ring-1 ring-line'
                    }`}
                  >
                    <motion.div animate={{ y: active ? -4 : 0, rotate: active ? -3 : 0 }} transition={{ type: 'spring', stiffness: 400, damping: 20 }}>
                      <GameArt id={g.id} width={54} />
                    </motion.div>
                    <span className="text-[14px] leading-tight font-semibold">{g.name}</span>
                    <span className="text-[12px] text-text-3">
                      {g.fillWithBots ? '4 seats' : `${g.minPlayers}–${g.maxPlayers} players`}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-4 rounded-3xl border border-line bg-panel/85 p-4">
              <GameArt id={game.id} width={56} />
              <div className="min-w-0">
                <p className="font-display text-[20px] leading-tight">{game.name}</p>
                <p className="mt-0.5 text-[14px] text-text-2">{game.tagline}</p>
              </div>
            </div>
          )}
        </section>

        {/* options */}
        {game.optionSpecs.length > 0 && (
          <section aria-labelledby="rules-h" className="mt-3 mb-4 rounded-3xl border border-line bg-panel/85 px-4 py-2">
            <h2 id="rules-h" className="sr-only">
              House rules
            </h2>
            <div className="divide-y divide-line">
              {game.optionSpecs.map((spec) =>
                spec.type === 'toggle' ? (
                  <Toggle
                    key={spec.key}
                    label={spec.label}
                    help={spec.help}
                    checked={!!options[spec.key]}
                    disabled={!isHost}
                    onChange={(v) => actions.setOption(spec.key, v)}
                  />
                ) : (
                  <Segmented
                    key={spec.key}
                    label={spec.label}
                    help={spec.help}
                    value={options[spec.key] as string | number}
                    options={spec.choices}
                    disabled={!isHost}
                    onChange={(v) => actions.setOption(spec.key, v)}
                  />
                ),
              )}
            </div>
          </section>
        )}

        <div className="h-28" />
      </div>

      {/* sticky action */}
      <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/95 to-transparent px-4 pt-6 safe-bottom">
        <div className="mx-auto max-w-[480px]">
          {isHost ? (
            <>
              <Button
                variant="primary"
                size="lg"
                block
                icon={<Play size={19} fill="currentColor" />}
                disabled={!!problem}
                onClick={() => {
                  play('shuffle');
                  haptic('medium');
                  actions.start();
                }}
                quiet
              >
                Deal {game.name}
              </Button>
              <p className="mt-2 min-h-5 text-center text-[13px] text-text-3" role="status">
                {problem ?? (game.fillWithBots && humans + bots < game.fillWithBots ? `Bots will fill ${game.fillWithBots - humans - bots} empty seat${game.fillWithBots - humans - bots > 1 ? 's' : ''}.` : '')}
              </p>
            </>
          ) : (
            <div className="flex min-h-14 items-center justify-center gap-3 rounded-2xl border border-line bg-panel/90 px-4 text-[15px] font-semibold text-text-2" role="status">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent" />
              </span>
              Waiting for {host?.name ?? 'the host'} to deal
            </div>
          )}
        </div>
      </div>

      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
      <ScoreboardSheet open={scores} onClose={() => setScores(false)} />
      <Sheet open={rules} onClose={() => setRules(false)} title={game.name}>
        <RulesBody id={game.id} />
      </Sheet>
      <Sheet
        open={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title={isHost ? 'Close the room?' : 'Leave the room?'}
        footer={
          <div className="grid grid-cols-2 gap-3 pb-1">
            <Button onClick={() => setConfirmLeave(false)}>Stay</Button>
            <Button
              variant="danger"
              onClick={() => {
                actions.leave();
                navigate('/');
              }}
            >
              {isHost ? 'Close room' : 'Leave'}
            </Button>
          </div>
        }
      >
        <p className="pb-2 text-[15px] text-text-2">
          {isHost ? 'Everyone at the table will be disconnected.' : 'You can rejoin with the same code while the host keeps the room open.'}
        </p>
      </Sheet>
    </main>
  );
}
