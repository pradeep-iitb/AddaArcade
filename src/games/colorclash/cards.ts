export type CCColor = 'r' | 'y' | 'g' | 'b';
export type CCKind =
  | 'num'
  | 'skip'
  | 'rev'
  | 'd2'
  | 'wild'
  | 'wd4'
  // No Mercy only
  | 'skipAll'
  | 'd4'
  | 'discardAll'
  | 'wrd4'
  | 'wd6'
  | 'wd10'
  | 'roulette';

export interface CCCard {
  id: number;
  color: CCColor | 'w';
  kind: CCKind;
  n?: number;
}

export const CC_COLORS: CCColor[] = ['r', 'y', 'g', 'b'];
export const COLOR_NAMES: Record<CCColor, string> = { r: 'Chili', y: 'Mango', g: 'Leaf', b: 'Ocean' };

export const WILD_KINDS: CCKind[] = ['wild', 'wd4', 'wrd4', 'wd6', 'wd10', 'roulette'];

export function isWild(c: CCCard): boolean {
  return c.color === 'w';
}

export function drawValue(kind: CCKind): number {
  switch (kind) {
    case 'd2':
      return 2;
    case 'd4':
    case 'wd4':
    case 'wrd4':
      return 4;
    case 'wd6':
      return 6;
    case 'wd10':
      return 10;
    default:
      return 0;
  }
}

export function cardLabel(c: CCCard): string {
  const color = c.color === 'w' ? '' : COLOR_NAMES[c.color] + ' ';
  switch (c.kind) {
    case 'num':
      return `${color}${c.n}`;
    case 'skip':
      return `${color}Skip`;
    case 'rev':
      return `${color}Reverse`;
    case 'd2':
      return `${color}+2`;
    case 'd4':
      return `${color}+4`;
    case 'skipAll':
      return `${color}Skip Everyone`;
    case 'discardAll':
      return `${color}Discard All`;
    case 'wild':
      return 'Wild';
    case 'wd4':
      return 'Wild +4';
    case 'wrd4':
      return 'Wild Reverse +4';
    case 'wd6':
      return 'Wild +6';
    case 'wd10':
      return 'Wild +10';
    case 'roulette':
      return 'Color Roulette';
  }
}

/** Points left in a loser's hand (classic scoring). */
export function cardPoints(c: CCCard): number {
  if (c.kind === 'num') return c.n ?? 0;
  if (isWild(c)) return 50;
  return 20;
}

/** 108 cards: per colour one 0, two each of 1–9, Skip, Reverse, +2; plus 4 Wild and 4 Wild +4. */
export function classicDeck(): CCCard[] {
  const deck: CCCard[] = [];
  let id = 0;
  for (const color of CC_COLORS) {
    deck.push({ id: id++, color, kind: 'num', n: 0 });
    for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) deck.push({ id: id++, color, kind: 'num', n });
    for (const kind of ['skip', 'rev', 'd2'] as const) for (let k = 0; k < 2; k++) deck.push({ id: id++, color, kind });
  }
  for (let k = 0; k < 4; k++) deck.push({ id: id++, color: 'w', kind: 'wild' });
  for (let k = 0; k < 4; k++) deck.push({ id: id++, color: 'w', kind: 'wd4' });
  return deck;
}

/**
 * 168 cards. Per colour: two each of 0–9, 3 Skip, 3 Reverse, 3 +2, 3 Discard All,
 * 2 Skip Everyone, 2 +4. Wilds: 8 Reverse +4, 4 +6, 4 +10, 8 Color Roulette.
 */
export function noMercyDeck(): CCCard[] {
  const deck: CCCard[] = [];
  let id = 0;
  const counts: [CCKind, number][] = [
    ['skip', 3],
    ['rev', 3],
    ['d2', 3],
    ['discardAll', 3],
    ['skipAll', 2],
    ['d4', 2],
  ];
  for (const color of CC_COLORS) {
    for (let n = 0; n <= 9; n++) for (let k = 0; k < 2; k++) deck.push({ id: id++, color, kind: 'num', n });
    for (const [kind, count] of counts) for (let k = 0; k < count; k++) deck.push({ id: id++, color, kind });
  }
  const wilds: [CCKind, number][] = [
    ['wrd4', 8],
    ['wd6', 4],
    ['wd10', 4],
    ['roulette', 8],
  ];
  for (const [kind, count] of wilds) for (let k = 0; k < count; k++) deck.push({ id: id++, color: 'w', kind });
  return deck;
}
