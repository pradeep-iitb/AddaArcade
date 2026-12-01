import { Ban, Layers, Repeat2, Target } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import type { PlayingCard as PC, Suit } from '../core/cards';
import { rankLabel } from '../core/cards';
import type { CCCard, CCColor } from '../games/colorclash/cards';
import { COLOR_NAMES, cardLabel } from '../games/colorclash/cards';

// ------------------------------------------------------------------ suits

const SUIT_PATHS: Record<Suit, ReactNode> = {
  H: <path d="M50 90C20 66 4 49 4 31 4 16 15 6 29 6c10 0 17 6 21 14 4-8 11-14 21-14 14 0 25 10 25 25 0 18-16 35-46 59Z" />,
  D: <path d="M50 3 87 50 50 97 13 50Z" />,
  S: (
    <path d="M50 4c12 18 44 34 44 56 0 14-11 22-22 22-9 0-15-4-18-10 1 10 4 18 12 24H34c8-6 11-14 12-24-3 6-9 10-18 10-11 0-22-8-22-22C6 38 38 22 50 4Z" />
  ),
  C: (
    <g>
      <circle cx="50" cy="27" r="20" />
      <circle cx="27" cy="57" r="20" />
      <circle cx="73" cy="57" r="20" />
      <circle cx="50" cy="50" r="12" />
      <path d="M46 58c-1 18-6 29-14 38h36c-8-9-13-20-14-38Z" />
    </g>
  ),
};

export const SUIT_NAME: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

export function SuitIcon({ suit, size = 16, className = '', style }: { suit: Suit; size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} style={style} fill="currentColor" aria-hidden>
      {SUIT_PATHS[suit]}
    </svg>
  );
}

const isRed = (s: Suit) => s === 'H' || s === 'D';

// ------------------------------------------------------------------ playing card

export interface PlayingCardProps {
  card: PC;
  width?: number;
  dim?: boolean;
  highlight?: boolean;
  className?: string;
}

/** Ivory card stock, serif indices, one big pip. Readable at 48px wide. */
export function PlayingCardFace({ card, width = 64, dim, highlight, className = '' }: PlayingCardProps) {
  const color = isRed(card.suit) ? 'var(--card-red)' : 'var(--card-ink)';
  const face = card.rank >= 11 && card.rank <= 13;
  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{
        width,
        height: width * 1.4,
        borderRadius: width * 0.1,
        background: 'linear-gradient(160deg, #fffaf0 0%, var(--ivory) 55%, var(--ivory-2) 100%)',
        boxShadow: highlight
          ? '0 0 0 2.5px var(--brass-hi), 0 8px 18px -6px rgb(0 0 0 / 0.7)'
          : '0 0 0 1px rgb(0 0 0 / 0.18), 0 5px 12px -5px rgb(0 0 0 / 0.65)',
        filter: dim ? 'brightness(0.62) saturate(0.6)' : undefined,
        color,
        containerType: 'inline-size',
      }}
      role="img"
      aria-label={`${rankLabel(card.rank)} of ${SUIT_NAME[card.suit]}`}
    >
      <div className="absolute flex flex-col items-center" style={{ left: '7%', top: '5%', lineHeight: 1 }}>
        <span className="font-display" style={{ fontSize: '30cqw', letterSpacing: card.rank === 10 ? '-0.06em' : 0 }}>
          {rankLabel(card.rank)}
        </span>
        <SuitIcon suit={card.suit} style={{ width: '20cqw', height: '20cqw', marginTop: '2cqw' }} />
      </div>
      <div className="absolute flex rotate-180 flex-col items-center" style={{ right: '7%', bottom: '5%', lineHeight: 1 }}>
        <span className="font-display" style={{ fontSize: '30cqw', letterSpacing: card.rank === 10 ? '-0.06em' : 0 }}>
          {rankLabel(card.rank)}
        </span>
        <SuitIcon suit={card.suit} style={{ width: '20cqw', height: '20cqw', marginTop: '2cqw' }} />
      </div>
      {face ? (
        <div
          className="absolute flex flex-col items-center justify-center"
          style={{
            inset: '22% 20%',
            borderRadius: '6cqw',
            border: `1.5px solid color-mix(in srgb, ${color} 55%, transparent)`,
            background: `color-mix(in srgb, ${color} 7%, transparent)`,
          }}
        >
          <span className="font-display" style={{ fontSize: '34cqw', lineHeight: 1 }}>
            {rankLabel(card.rank)}
          </span>
          <SuitIcon suit={card.suit} style={{ width: '18cqw', height: '18cqw' }} />
        </div>
      ) : (
        <SuitIcon
          suit={card.suit}
          className="absolute"
          style={{ width: card.rank === 14 ? '52cqw' : '40cqw', height: card.rank === 14 ? '52cqw' : '40cqw', left: '50%', top: '50%', transform: 'translate(-50%,-50%)' }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ card back

export function CardBack({ width = 64, className = '', count }: { width?: number; className?: string; count?: number }) {
  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{
        width,
        height: width * 1.4,
        borderRadius: width * 0.1,
        background: 'var(--rail)',
        boxShadow: '0 0 0 1px rgb(0 0 0 / 0.35), 0 5px 12px -5px rgb(0 0 0 / 0.7)',
        containerType: 'inline-size',
      }}
      aria-hidden
    >
      <div
        className="absolute"
        style={{
          inset: '6%',
          borderRadius: width * 0.07,
          border: '1px solid rgb(214 176 106 / 0.65)',
          backgroundColor: '#4a1e16',
          backgroundImage:
            'repeating-linear-gradient(45deg, rgb(214 176 106 / 0.22) 0 1px, transparent 1px 9px), repeating-linear-gradient(-45deg, rgb(214 176 106 / 0.22) 0 1px, transparent 1px 9px)',
        }}
      />
      <div
        className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-display"
        style={{
          width: '46cqw',
          height: '46cqw',
          fontSize: '19cqw',
          background: 'radial-gradient(circle at 40% 35%, #5d281d, #3b1913)',
          border: '1.5px solid rgb(214 176 106 / 0.8)',
          color: 'var(--brass-hi)',
        }}
      >
        {count !== undefined ? count : 'AA'}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Color Clash card (original design)

export const CC_HEX: Record<CCColor | 'w', string> = {
  r: 'var(--cc-r)',
  y: 'var(--cc-y)',
  g: 'var(--cc-g)',
  b: 'var(--cc-b)',
  w: 'var(--cc-w)',
};

/** Each colour also has its own shape, so the cards read without colour vision. */
export function ColorShape({ color, size = 12, className = '' }: { color: CCColor; size?: number; className?: string }) {
  const common = { fill: 'currentColor' };
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} className={className} aria-hidden>
      {color === 'r' && <circle cx="10" cy="10" r="8" {...common} />}
      {color === 'y' && <path d="M10 2 18.5 17h-17Z" {...common} />}
      {color === 'g' && <rect x="2.5" y="2.5" width="15" height="15" rx="2" {...common} />}
      {color === 'b' && <path d="M10 1.5 18.5 10 10 18.5 1.5 10Z" {...common} />}
    </svg>
  );
}

function Pinwheel({ size }: { size: string }) {
  return (
    <svg viewBox="0 0 40 40" style={{ width: size, height: size }} aria-hidden>
      <path d="M20 20 20 2a18 18 0 0 1 18 18Z" fill="var(--cc-r)" />
      <path d="M20 20h18a18 18 0 0 1-18 18Z" fill="var(--cc-y)" />
      <path d="M20 20v18A18 18 0 0 1 2 20Z" fill="var(--cc-g)" />
      <path d="M20 20H2A18 18 0 0 1 20 2Z" fill="var(--cc-b)" />
      <circle cx="20" cy="20" r="6" fill="#1b1916" stroke="#f7f1e3" strokeWidth="1.5" />
    </svg>
  );
}

function ccSymbol(card: CCCard, big: boolean): ReactNode {
  const iconSize = big ? '42cqw' : '17cqw';
  const text = (t: string) => (
    <span className="font-display" style={{ fontSize: big ? (t.length > 2 ? '36cqw' : '50cqw') : '20cqw', lineHeight: 1, letterSpacing: '-0.03em' }}>
      {t}
    </span>
  );
  switch (card.kind) {
    case 'num':
      return text(String(card.n));
    case 'skip':
      return <Ban style={{ width: iconSize, height: iconSize }} strokeWidth={2.6} />;
    case 'rev':
      return <Repeat2 style={{ width: iconSize, height: iconSize }} strokeWidth={2.6} />;
    case 'd2':
      return text('+2');
    case 'd4':
    case 'wd4':
      return text('+4');
    case 'wrd4':
      return big ? (
        <span className="flex flex-col items-center" style={{ lineHeight: 1 }}>
          {text('+4')}
          <Repeat2 style={{ width: '20cqw', height: '20cqw' }} strokeWidth={2.6} />
        </span>
      ) : (
        text('+4')
      );
    case 'wd6':
      return text('+6');
    case 'wd10':
      return text('+10');
    case 'skipAll':
      return big ? (
        <span className="flex flex-col items-center" style={{ lineHeight: 1 }}>
          <Ban style={{ width: '34cqw', height: '34cqw' }} strokeWidth={2.6} />
          <span className="font-sans font-black" style={{ fontSize: '13cqw', letterSpacing: '0.08em' }}>
            ALL
          </span>
        </span>
      ) : (
        <Ban style={{ width: iconSize, height: iconSize }} strokeWidth={2.6} />
      );
    case 'discardAll':
      return big ? (
        <span className="flex flex-col items-center" style={{ lineHeight: 1 }}>
          <Layers style={{ width: '34cqw', height: '34cqw' }} strokeWidth={2.4} />
          <span className="font-sans font-black" style={{ fontSize: '13cqw', letterSpacing: '0.08em' }}>
            ALL
          </span>
        </span>
      ) : (
        <Layers style={{ width: iconSize, height: iconSize }} strokeWidth={2.4} />
      );
    case 'roulette':
      return <Target style={{ width: iconSize, height: iconSize }} strokeWidth={2.4} />;
    case 'wild':
      return big ? <Pinwheel size="52cqw" /> : <Pinwheel size="18cqw" />;
  }
}

export function CCCardFace({
  card,
  width = 64,
  dim,
  highlight,
  chosenColor,
  className = '',
}: {
  card: CCCard;
  width?: number;
  dim?: boolean;
  highlight?: boolean;
  /** For a wild on the pile: show the colour that was called. */
  chosenColor?: CCColor;
  className?: string;
}) {
  const wild = card.color === 'w';
  const base = CC_HEX[card.color];
  const ink = card.color === 'y' ? '#3a2606' : '#fffaf0';
  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{
        width,
        height: width * 1.4,
        borderRadius: width * 0.11,
        background: base,
        padding: width * 0.055,
        boxShadow: highlight
          ? '0 0 0 2.5px var(--brass-hi), 0 8px 18px -6px rgb(0 0 0 / 0.7)'
          : '0 0 0 1px rgb(0 0 0 / 0.25), 0 5px 12px -5px rgb(0 0 0 / 0.65)',
        filter: dim ? 'brightness(0.6) saturate(0.55)' : undefined,
        containerType: 'inline-size',
      }}
      role="img"
      aria-label={cardLabel(card) + (chosenColor ? `, ${COLOR_NAMES[chosenColor]} called` : '')}
    >
      {/* inner frame */}
      <div
        className="relative h-full w-full overflow-hidden"
        style={{
          borderRadius: width * 0.075,
          border: '1.5px solid rgb(255 250 240 / 0.85)',
          background: wild
            ? 'linear-gradient(135deg, #2a2723, #141210)'
            : `repeating-linear-gradient(-58deg, color-mix(in srgb, ${base} 88%, black) 0 3px, ${base} 3px 9px)`,
        }}
      >
        {/* the clash stripe */}
        {wild ? (
          <div className="absolute inset-0" aria-hidden>
            {(['r', 'y', 'g', 'b'] as CCColor[]).map((c, i) => (
              <div
                key={c}
                className="absolute"
                style={{
                  left: '-30%',
                  right: '-30%',
                  height: '9%',
                  top: `${26 + i * 13}%`,
                  background: CC_HEX[c],
                  transform: 'rotate(-32deg)',
                  opacity: 0.95,
                }}
              />
            ))}
          </div>
        ) : (
          <div
            className="absolute"
            aria-hidden
            style={{
              left: '-30%',
              right: '-30%',
              top: '30%',
              height: '40%',
              background: '#fffaf0',
              transform: 'rotate(-32deg)',
              boxShadow: '0 0 0 2px rgb(0 0 0 / 0.12)',
            }}
          />
        )}
        {/* centre symbol */}
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{
            color: wild ? '#fffaf0' : base,
            filter: wild ? 'drop-shadow(0 2px 0 rgb(0 0 0 / 0.6))' : 'drop-shadow(0 1.5px 0 rgb(0 0 0 / 0.25))',
          }}
        >
          {ccSymbol(card, true)}
        </div>
        {/* corner indices */}
        <div className="absolute flex items-center" style={{ left: '6%', top: '3%', color: wild ? '#fffaf0' : ink }}>
          {ccSymbol(card, false)}
        </div>
        <div className="absolute flex rotate-180 items-center" style={{ right: '6%', bottom: '3%', color: wild ? '#fffaf0' : ink }}>
          {ccSymbol(card, false)}
        </div>
        {!wild && (
          <div className="absolute" style={{ right: '7%', top: '6%', color: ink, opacity: 0.9 }}>
            <ColorShape color={card.color as CCColor} size={Math.max(8, width * 0.13)} />
          </div>
        )}
        {wild && chosenColor && (
          <div
            className="absolute flex items-center justify-center rounded-full"
            style={{
              right: '6%',
              top: '5%',
              width: '24cqw',
              height: '24cqw',
              background: CC_HEX[chosenColor],
              color: chosenColor === 'y' ? '#3a2606' : '#fff',
              boxShadow: '0 0 0 1.5px #fffaf0',
            }}
          >
            <ColorShape color={chosenColor} size={Math.max(8, width * 0.12)} />
          </div>
        )}
      </div>
    </div>
  );
}
