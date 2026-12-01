const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

export function Die({ value, size = 56, color = '#f7f1e3', pip = '#1f1b17', className = '' }: { value: number; size?: number; color?: string; pip?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={`Die showing ${value}`}
      style={{ filter: 'drop-shadow(0 6px 8px rgb(0 0 0 / 0.45))' }}
    >
      <defs>
        <linearGradient id={`die-${color.replace('#', '')}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset=".5" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="92" height="92" rx="20" fill={color} stroke="rgb(0 0 0 / .25)" strokeWidth="2" />
      <rect x="4" y="4" width="92" height="92" rx="20" fill={`url(#die-${color.replace('#', '')})`} />
      {(PIPS[value] ?? PIPS[1]).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={value === 1 ? 11 : 8.5} fill={value === 1 && pip === '#1f1b17' ? '#c3352b' : pip} />
      ))}
    </svg>
  );
}
