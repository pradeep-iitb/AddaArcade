/** Standard 52-card deck helpers shared by Callbreak and Poker. */

export type Suit = 'S' | 'H' | 'D' | 'C';
/** 2..14 where 11=J, 12=Q, 13=K, 14=A */
export type Rank = number;

export interface PlayingCard {
  /** e.g. "AS", "TD", "9C" */
  id: string;
  suit: Suit;
  rank: Rank;
}

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const RANK_CHARS = '23456789TJQKA';

export function rankChar(rank: Rank): string {
  return RANK_CHARS[rank - 2];
}

export function rankLabel(rank: Rank): string {
  return rank === 10 ? '10' : rankChar(rank);
}

export function makeCard(suit: Suit, rank: Rank): PlayingCard {
  return { id: rankChar(rank) + suit, suit, rank };
}

export function parseCard(id: string): PlayingCard {
  const r = RANK_CHARS.indexOf(id[0]);
  if (r < 0 || !'SHDC'.includes(id[1]) || id.length !== 2) throw new Error(`Bad card id ${id}`);
  return { id, suit: id[1] as Suit, rank: r + 2 };
}

export function standardDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push(makeCard(s, r));
  return deck;
}

export const SUIT_NAMES: Record<Suit, string> = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };

/** Sort for display: by suit (S, H, C, D alternating colours) then rank descending. */
export function sortHand(cards: PlayingCard[]): PlayingCard[] {
  const order: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 };
  return [...cards].sort((a, b) => order[a.suit] - order[b.suit] || b.rank - a.rank);
}
