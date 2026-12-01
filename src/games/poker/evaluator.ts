import type { PlayingCard } from '../../core/cards';

/**
 * Hand categories, higher is better. A HandValue is [category, ...tiebreak ranks] compared
 * lexicographically.
 */
export const HAND_CATEGORY = {
  HIGH_CARD: 0,
  PAIR: 1,
  TWO_PAIR: 2,
  TRIPS: 3,
  STRAIGHT: 4,
  FLUSH: 5,
  FULL_HOUSE: 6,
  QUADS: 7,
  STRAIGHT_FLUSH: 8,
} as const;

export type HandValue = number[];

const RANK_NAMES: Record<number, [string, string]> = {
  2: ['Two', 'Twos'],
  3: ['Three', 'Threes'],
  4: ['Four', 'Fours'],
  5: ['Five', 'Fives'],
  6: ['Six', 'Sixes'],
  7: ['Seven', 'Sevens'],
  8: ['Eight', 'Eights'],
  9: ['Nine', 'Nines'],
  10: ['Ten', 'Tens'],
  11: ['Jack', 'Jacks'],
  12: ['Queen', 'Queens'],
  13: ['King', 'Kings'],
  14: ['Ace', 'Aces'],
};

export function compareHands(a: HandValue, b: HandValue): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
}

/** Evaluate exactly five cards. */
export function evaluate5(cards: PlayingCard[]): HandValue {
  if (cards.length !== 5) throw new Error('evaluate5 needs 5 cards');
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const unique = [...new Set(ranks)];
  let straightHigh = 0;
  if (unique.length === 5) {
    if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
    else if (ranks[0] === 14 && ranks[1] === 5) straightHigh = 5; // wheel A-2-3-4-5
  }
  if (straightHigh && flush) return [HAND_CATEGORY.STRAIGHT_FLUSH, straightHigh];

  // group by count, then rank
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const order = groups.map((g) => g[0]);

  if (groups[0][1] === 4) return [HAND_CATEGORY.QUADS, ...order];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [HAND_CATEGORY.FULL_HOUSE, ...order];
  if (flush) return [HAND_CATEGORY.FLUSH, ...ranks];
  if (straightHigh) return [HAND_CATEGORY.STRAIGHT, straightHigh];
  if (groups[0][1] === 3) return [HAND_CATEGORY.TRIPS, ...order];
  if (groups[0][1] === 2 && groups[1][1] === 2) return [HAND_CATEGORY.TWO_PAIR, ...order];
  if (groups[0][1] === 2) return [HAND_CATEGORY.PAIR, ...order];
  return [HAND_CATEGORY.HIGH_CARD, ...ranks];
}

export interface BestHand {
  value: HandValue;
  cards: PlayingCard[];
  name: string;
}

/** Best five-card hand out of 5–7 cards. */
export function bestHand(cards: PlayingCard[]): BestHand {
  if (cards.length < 5) throw new Error('Need at least 5 cards');
  let best: HandValue | null = null;
  let bestCards: PlayingCard[] = [];
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const v = evaluate5(five);
            if (!best || compareHands(v, best) > 0) {
              best = v;
              bestCards = five;
            }
          }
  const value = best as HandValue;
  return { value, cards: bestCards, name: handName(value) };
}

export function handName(v: HandValue): string {
  const one = (r: number) => RANK_NAMES[r][0];
  const many = (r: number) => RANK_NAMES[r][1];
  switch (v[0]) {
    case HAND_CATEGORY.STRAIGHT_FLUSH:
      return v[1] === 14 ? 'Royal Flush' : `Straight Flush, ${one(v[1])} high`;
    case HAND_CATEGORY.QUADS:
      return `Four of a Kind, ${many(v[1])}`;
    case HAND_CATEGORY.FULL_HOUSE:
      return `Full House, ${many(v[1])} over ${many(v[2])}`;
    case HAND_CATEGORY.FLUSH:
      return `Flush, ${one(v[1])} high`;
    case HAND_CATEGORY.STRAIGHT:
      return `Straight, ${one(v[1])} high`;
    case HAND_CATEGORY.TRIPS:
      return `Three of a Kind, ${many(v[1])}`;
    case HAND_CATEGORY.TWO_PAIR:
      return `Two Pair, ${many(v[1])} and ${many(v[2])}`;
    case HAND_CATEGORY.PAIR:
      return `Pair of ${many(v[1])}`;
    default:
      return `${one(v[1])} High`;
  }
}
