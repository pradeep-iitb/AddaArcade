import { Crown } from 'lucide-react';
import { useSession } from '../store/session';
import { Sheet } from '../ui/Sheet';
import { Avatar } from '../ui/Avatar';
import { getGame } from '../games/registry';

export function ScoreboardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const lobby = useSession((s) => s.lobby);
  if (!lobby) return null;
  const rows = Object.entries(lobby.scoreboard)
    .map(([id, line]) => ({ id, ...line, who: lobby.names[id] }))
    .filter((r) => r.who)
    .sort((a, b) => b.wins - a.wins || a.played - b.played);
  const top = rows[0]?.wins ?? 0;
  return (
    <Sheet open={open} onClose={onClose} title="Tonight’s scoreboard">
      {rows.length === 0 ? (
        <p className="pb-4 text-[15px] text-text-2">No games finished yet. Wins from every game tonight add up here.</p>
      ) : (
        <>
          <ol className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={r.id} className="flex min-h-16 items-center gap-3">
                <span className="w-6 text-center font-display text-[18px] text-text-3 tabular">{i + 1}</span>
                <Avatar avatar={r.who.avatar} color={r.who.color} size={40} />
                <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">
                  {r.who.name}
                  {r.wins === top && top > 0 && <Crown size={15} className="ml-1.5 inline -translate-y-px text-accent" aria-label="Leader" />}
                </span>
                <span className="text-right">
                  <span className="block font-display text-[22px] leading-none tabular">{r.wins}</span>
                  <span className="text-[12px] text-text-3">
                    win{r.wins === 1 ? '' : 's'} · {r.played} played
                  </span>
                </span>
              </li>
            ))}
          </ol>
          {lobby.lastResult && (
            <p className="mt-3 pb-3 text-[13px] text-text-3">
              Last game: {getGame(lobby.lastResult.gameId).name} — {lobby.lastResult.winners.map((w) => lobby.names[w]?.name).join(' & ')} won.
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}
