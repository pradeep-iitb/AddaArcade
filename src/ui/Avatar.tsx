import { Bot, WifiOff } from 'lucide-react';

export function Avatar({
  avatar,
  color,
  size = 44,
  active,
  dim,
  bot,
  offline,
  label,
}: {
  avatar: string;
  color: string;
  size?: number;
  active?: boolean;
  dim?: boolean;
  bot?: boolean;
  offline?: boolean;
  label?: string;
}) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${active ? 'turn-pulse' : ''}`}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${color} 75%, white) 0%, ${color} 55%, color-mix(in srgb, ${color} 70%, black) 100%)`,
        boxShadow: active
          ? `0 0 0 2.5px var(--brass-hi), 0 4px 10px -2px rgb(0 0 0 / 0.6)`
          : `0 0 0 1.5px rgb(255 255 255 / 0.18), 0 3px 8px -3px rgb(0 0 0 / 0.6)`,
        opacity: dim ? 0.45 : 1,
      }}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      <span style={{ fontSize: size * 0.52, lineHeight: 1 }} aria-hidden>
        {avatar}
      </span>
      {bot && (
        <span className="absolute -right-1 -bottom-1 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#1b2b24] text-[#d6b06a] ring-1 ring-[#d6b06a]/60">
          <Bot size={11} strokeWidth={2.5} />
        </span>
      )}
      {offline && (
        <span className="absolute -right-1 -bottom-1 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#3a1512] text-[#ffb4a8] ring-1 ring-[#ef6a5d]/70">
          <WifiOff size={10} strokeWidth={2.5} />
        </span>
      )}
    </span>
  );
}
