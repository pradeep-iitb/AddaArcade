import { CCCardFace, PlayingCardFace } from './cards';
import { Die } from './Die';
import { parseCard } from '../core/cards';

/** One recognisable card per game, used on the home fan and the lobby game rack. */
export function GameArt({ id, width = 64 }: { id: string; width?: number }) {
  switch (id) {
    case 'colorclash':
      return <CCCardFace card={{ id: -1, color: 'r', kind: 'num', n: 7 }} width={width} />;
    case 'nomercy':
      return <CCCardFace card={{ id: -2, color: 'w', kind: 'wd10' }} width={width} />;
    case 'callbreak':
      return <PlayingCardFace card={parseCard('AS')} width={width} />;
    case 'poker':
      return (
        <div className="relative" style={{ width, height: width * 1.4 }}>
          <PlayingCardFace card={parseCard('KH')} width={width} />
          <span
            className="chip-edge absolute flex items-center justify-center rounded-full"
            style={{ width: width * 0.46, height: width * 0.46, right: -width * 0.1, bottom: -width * 0.06, ['--chip-a' as string]: '#f7f1e3', ['--chip-b' as string]: '#1f5fa8' }}
            aria-hidden
          >
            <span className="rounded-full bg-[#1f5fa8] ring-1 ring-white/70" style={{ width: '64%', height: '64%' }} />
          </span>
        </div>
      );
    case 'ludo':
      return (
        <div
          className="relative overflow-hidden"
          style={{
            width,
            height: width * 1.4,
            borderRadius: width * 0.1,
            background: 'linear-gradient(160deg, #fffaf0, var(--ivory-2))',
            boxShadow: '0 0 0 1px rgb(0 0 0 / 0.18), 0 5px 12px -5px rgb(0 0 0 / 0.65)',
          }}
          role="img"
          aria-label="Ludo"
        >
          <div className="absolute inset-[7%] grid grid-cols-2 grid-rows-2 gap-[6%]">
            <span className="rounded-[18%] bg-[var(--lu-red)]" />
            <span className="rounded-[18%] bg-[var(--lu-green)]" />
            <span className="rounded-[18%] bg-[var(--lu-blue)]" />
            <span className="rounded-[18%] bg-[var(--lu-yellow)]" />
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <Die value={6} size={width * 0.56} />
          </div>
        </div>
      );
    default:
      return null;
  }
}
