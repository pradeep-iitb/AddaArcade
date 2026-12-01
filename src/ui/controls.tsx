import { motion, type HTMLMotionProps } from 'framer-motion';
import type { ReactNode } from 'react';
import { tapFeedback } from '../lib/feedback';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'lg' | 'md' | 'sm';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  children?: ReactNode;
  block?: boolean;
  /** Use felt-styled colours regardless of theme (inside game tables). */
  onFelt?: boolean;
  quiet?: boolean;
}

const sizes: Record<Size, string> = {
  lg: 'h-14 px-6 text-[17px] rounded-2xl gap-2.5',
  md: 'h-12 px-5 text-[15px] rounded-xl gap-2',
  sm: 'h-11 px-4 text-[14px] rounded-xl gap-1.5',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  block,
  className = '',
  onFelt,
  quiet,
  onClick,
  disabled,
  ...rest
}: ButtonProps) {
  const look =
    variant === 'primary'
      ? `plaque ${onFelt ? '' : 'plaque-themed'} font-semibold`
      : variant === 'danger'
        ? 'bg-[color-mix(in_srgb,var(--danger)_16%,transparent)] text-danger border border-[color-mix(in_srgb,var(--danger)_45%,transparent)] font-semibold'
        : variant === 'ghost'
          ? `${onFelt ? 'text-[#f3eddf] hover:bg-white/8' : 'text-text hover:bg-panel-2'} font-medium`
          : onFelt
            ? 'border border-[rgb(214_176_106/0.42)] bg-[rgb(6_22_16/0.45)] text-[#f3eddf] hover:bg-[rgb(6_22_16/0.65)] font-semibold'
            : 'border border-line-strong bg-panel text-text hover:bg-panel-2 font-semibold';
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : { scale: 0.97, y: variant === 'primary' ? 2 : 0 }}
      transition={{ type: 'spring', stiffness: 700, damping: 30 }}
      className={`inline-flex shrink-0 items-center justify-center select-none transition-[background-color,opacity,filter] duration-150 ${variant === 'primary' ? 'disabled:brightness-[0.62] disabled:saturate-[0.35]' : 'disabled:opacity-45 disabled:saturate-50'} ${sizes[size]} ${look} ${block ? 'w-full' : ''} ${className}`}
      disabled={disabled}
      onClick={(e) => {
        if (!quiet) tapFeedback();
        onClick?.(e);
      }}
      {...rest}
    >
      {icon}
      {children}
    </motion.button>
  );
}

export interface IconButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  label: string;
  children: ReactNode;
  onFelt?: boolean;
  badge?: ReactNode;
}

export function IconButton({ label, children, className = '', onFelt, badge, onClick, ...rest }: IconButtonProps) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.9 }}
      className={`relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-150 ${
        onFelt
          ? 'bg-[rgb(6_22_16/0.5)] text-[#f3eddf] ring-1 ring-[rgb(214_176_106/0.3)] hover:bg-[rgb(6_22_16/0.75)]'
          : 'bg-panel text-text ring-1 ring-line hover:bg-panel-2'
      } ${className}`}
      onClick={(e) => {
        tapFeedback();
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
      {badge !== undefined && badge !== null && badge !== false && (
        <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-brass px-1.5 text-center text-[11px] leading-5 font-bold text-[#2a1e0b]">
          {badge}
        </span>
      )}
    </motion.button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  help,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  help?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`flex min-h-12 items-center justify-between gap-4 py-2 ${disabled ? 'opacity-70' : 'cursor-pointer'}`}>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-text">{label}</span>
        {help && <span className="block text-[13px] text-text-3">{help}</span>}
      </span>
      <span className="relative inline-flex h-11 w-14 shrink-0 items-center justify-center">
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => {
            tapFeedback();
            onChange(e.target.checked);
          }}
        />
        <span className="h-7 w-12 rounded-full bg-panel-3 ring-1 ring-line-strong transition-colors duration-200 peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--brass-hi)]" />
        <span className="pointer-events-none absolute left-2 h-6 w-6 rounded-full bg-[#fbf6ea] shadow-[0_2px_4px_rgb(0_0_0/0.35)] transition-transform duration-200 ease-[var(--ease-spring)] peer-checked:translate-x-[20px]" />
      </span>
    </label>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  help,
  disabled,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  help?: string;
  disabled?: boolean;
}) {
  return (
    <div className="py-2" role="radiogroup" aria-label={label}>
      <div className="mb-2">
        <span className="block text-[15px] font-semibold text-text">{label}</span>
        {help && <span className="block text-[13px] text-text-3">{help}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => {
                if (active) return;
                tapFeedback();
                onChange(o.value);
              }}
              className={`min-h-11 rounded-xl px-3.5 text-[14px] font-semibold transition-colors duration-150 ${
                active
                  ? 'bg-accent text-accent-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.15)]'
                  : 'bg-panel-2 text-text-2 ring-1 ring-line hover:text-text'
              } ${disabled && !active ? 'opacity-60' : ''}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
