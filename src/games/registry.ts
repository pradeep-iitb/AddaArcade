import type { AnyGameModule } from '../core/types';
import { colorClash, noMercy } from './colorclash';
import { callbreak } from './callbreak';
import { poker } from './poker';
import { ludo } from './ludo';

export const GAMES: AnyGameModule[] = [colorClash, noMercy, callbreak, poker, ludo];

export type GameId = 'colorclash' | 'nomercy' | 'callbreak' | 'poker' | 'ludo';

export function getGame(id: string): AnyGameModule {
  const g = GAMES.find((x) => x.id === id);
  if (!g) throw new Error(`Unknown game ${id}`);
  return g;
}

/** Seats the game will actually use: callbreak always plays four (bots fill), others need min..max. */
export function seatCheck(id: string, humans: number, bots: number): string | null {
  const g = getGame(id);
  const total = humans + bots;
  if (g.fillWithBots) {
    if (total > g.fillWithBots) return `${g.name} seats exactly ${g.fillWithBots}. Remove ${total - g.fillWithBots}.`;
    return null;
  }
  if (total < g.minPlayers) return `${g.name} needs at least ${g.minPlayers} players${g.supportsBots ? ' — add a bot' : ''}.`;
  if (total > g.maxPlayers) return `${g.name} seats up to ${g.maxPlayers}.`;
  return null;
}
