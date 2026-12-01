/** Adda Arcade lockup: serif name engraved in brass, with a spade-and-die mark. */
export function Wordmark({ size = 'lg' }: { size?: 'lg' | 'md' | 'sm' }) {
  const px = size === 'lg' ? 46 : size === 'md' ? 30 : 22;
  return (
    <div className="flex items-center gap-3" aria-label="Adda Arcade">
      <Mark size={px * 1.05} />
      <span
        className="font-display leading-[0.95] text-[var(--brass-hi)]"
        style={{
          fontSize: px,
          textShadow: '0 1px 0 rgb(0 0 0 / 0.45), 0 -1px 0 rgb(255 240 200 / 0.12)',
          letterSpacing: '-0.01em',
        }}
      >
        Adda
        <span className="block" style={{ fontSize: px * 0.62, color: 'var(--text-2)', letterSpacing: '0.01em' }}>
          Arcade
        </span>
      </span>
    </div>
  );
}

export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="mk-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0d699" />
          <stop offset="1" stopColor="#a8823f" />
        </linearGradient>
      </defs>
      <rect x="6" y="9" width="34" height="46" rx="5" fill="#f7f1e3" stroke="#1f1b17" strokeOpacity=".25" transform="rotate(-10 23 32)" />
      <path
        transform="translate(9 17) scale(.26) rotate(-10 50 50)"
        fill="#1f1b17"
        d="M50 4c12 18 44 34 44 56 0 14-11 22-22 22-9 0-15-4-18-10 1 10 4 18 12 24H34c8-6 11-14 12-24-3 6-9 10-18 10-11 0-22-8-22-22C6 38 38 22 50 4Z"
      />
      <rect x="30" y="26" width="28" height="28" rx="7" fill="url(#mk-b)" stroke="#2a1e0b" strokeOpacity=".5" transform="rotate(12 44 40)" />
      <g fill="#2a1e0b" transform="rotate(12 44 40)">
        <circle cx="37.5" cy="33.5" r="2.6" />
        <circle cx="44" cy="40" r="2.6" />
        <circle cx="50.5" cy="46.5" r="2.6" />
      </g>
    </svg>
  );
}
