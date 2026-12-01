import type { LudoColor } from '../games/ludo';
import { START_INDEX, HOME, LAST_TRACK } from '../games/ludo';

/** Board layout for drawing only (rules live in games/ludo). Coordinates are cell centres on a 15×15 grid. */
type P = [number, number];

const c = (x: number, y: number): P => [x + 0.5, y + 0.5];

/** The shared 52-square loop, clockwise, starting at red's start square. */
export const TRACK: P[] = [
  ...[1, 2, 3, 4, 5].map((x) => c(x, 6)),
  ...[5, 4, 3, 2, 1, 0].map((y) => c(6, y)),
  c(7, 0),
  ...[0, 1, 2, 3, 4, 5].map((y) => c(8, y)),
  ...[9, 10, 11, 12, 13, 14].map((x) => c(x, 6)),
  c(14, 7),
  ...[14, 13, 12, 11, 10, 9].map((x) => c(x, 8)),
  ...[9, 10, 11, 12, 13, 14].map((y) => c(8, y)),
  c(7, 14),
  ...[14, 13, 12, 11, 10, 9].map((y) => c(6, y)),
  ...[5, 4, 3, 2, 1, 0].map((x) => c(x, 8)),
  c(0, 7),
  c(0, 6),
];

export const LANES: Record<LudoColor, P[]> = {
  red: [1, 2, 3, 4, 5].map((x) => c(x, 7)),
  green: [1, 2, 3, 4, 5].map((y) => c(7, y)),
  yellow: [13, 12, 11, 10, 9].map((x) => c(x, 7)),
  blue: [13, 12, 11, 10, 9].map((y) => c(7, y)),
};

export const HOME_SPOT: Record<LudoColor, P> = {
  red: [6.35, 7.5],
  green: [7.5, 6.35],
  yellow: [8.65, 7.5],
  blue: [7.5, 8.65],
};

export const BASE_ORIGIN: Record<LudoColor, P> = { red: [0, 0], green: [9, 0], yellow: [9, 9], blue: [0, 9] };

export function baseSpot(color: LudoColor, token: number): P {
  const [ox, oy] = BASE_ORIGIN[color];
  const dx = token % 2 ? 4.1 : 1.9;
  const dy = token >= 2 ? 4.1 : 1.9;
  return [ox + dx, oy + dy];
}

/** Cell centre for a token's progress value. */
export function tokenPos(color: LudoColor, progress: number, token: number): P {
  if (progress < 0) return baseSpot(color, token);
  if (progress >= HOME) return HOME_SPOT[color];
  if (progress > LAST_TRACK) return LANES[color][progress - LAST_TRACK - 1];
  return TRACK[(START_INDEX[color] + progress) % 52];
}

/** Every intermediate cell a token passes through, for step-by-step animation. */
export function pathBetween(color: LudoColor, from: number, to: number, token: number): P[] {
  if (from < 0 || to <= from || to - from > 6) return [tokenPos(color, to, token)];
  const out: P[] = [];
  for (let p = from + 1; p <= to; p++) out.push(tokenPos(color, p, token));
  return out;
}

export const COLOR_VAR: Record<LudoColor, string> = {
  red: 'var(--lu-red)',
  green: 'var(--lu-green)',
  yellow: 'var(--lu-yellow)',
  blue: 'var(--lu-blue)',
};

export const COLOR_LABEL: Record<LudoColor, string> = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };

/** Corner index (TL=0, TR=1, BR=2, BL=3) of each colour's base before rotation. */
export const CORNER: Record<LudoColor, number> = { red: 0, green: 1, yellow: 2, blue: 3 };
