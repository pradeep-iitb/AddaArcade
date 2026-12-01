import { Check } from 'lucide-react';
import { useState } from 'react';
import { AVATARS, AVATAR_COLORS, useProfile } from '../store/profile';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/controls';
import { haptic, play } from '../lib/feedback';

export function ProfileEditor({ onSaved, cta = 'Save' }: { onSaved?: () => void; cta?: string }) {
  const existing = useProfile((s) => s.profile);
  const save = useProfile((s) => s.saveProfile);
  const [name, setName] = useState(existing?.name ?? '');
  const [avatar, setAvatar] = useState(existing?.avatar ?? AVATARS[Math.floor(Math.random() * 8)]);
  const [color, setColor] = useState(existing?.color ?? AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]);
  const [touched, setTouched] = useState(false);
  const trimmed = name.trim();
  const valid = trimmed.length >= 2 && trimmed.length <= 16;

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!valid) {
          play('error');
          haptic('error');
          return;
        }
        save({ name: trimmed, avatar, color });
        play('chip');
        haptic('success');
        onSaved?.();
      }}
    >
      <div className="flex items-center gap-4">
        <Avatar avatar={avatar} color={color} size={76} />
        <div className="min-w-0 flex-1">
          <label htmlFor="nickname" className="mb-1.5 block text-[14px] font-semibold text-text-2">
            Nickname
          </label>
          <input
            id="nickname"
            value={name}
            maxLength={16}
            autoComplete="nickname"
            autoCapitalize="words"
            enterKeyHint="done"
            placeholder="What do your friends call you?"
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={touched && !valid}
            aria-describedby="nickname-help"
            className="h-13 w-full rounded-xl border border-line-strong bg-panel-2 px-4 text-[17px] font-semibold text-text placeholder:font-normal placeholder:text-text-3 focus:border-accent focus:outline-none"
          />
          <p id="nickname-help" className={`mt-1.5 text-[13px] ${touched && !valid ? 'text-danger' : 'text-text-3'}`}>
            {touched && !valid ? 'Use 2 to 16 characters.' : 'Shown to everyone at the table.'}
          </p>
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-[14px] font-semibold text-text-2">Avatar</legend>
        <div className="grid grid-cols-5 gap-2">
          {AVATARS.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={a === avatar}
              aria-label={`Avatar ${a}`}
              onClick={() => {
                setAvatar(a);
                haptic('tap');
              }}
              className={`flex aspect-square items-center justify-center rounded-2xl text-[30px] transition-[transform,box-shadow,background-color] duration-150 active:scale-90 ${
                a === avatar ? 'bg-panel-3 shadow-[0_0_0_2.5px_var(--accent)]' : 'bg-panel-2 ring-1 ring-line'
              }`}
            >
              {a}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-[14px] font-semibold text-text-2">Seat colour</legend>
        <div className="flex flex-wrap gap-2.5">
          {AVATAR_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === color}
              aria-label={`Colour ${c}`}
              onClick={() => {
                setColor(c);
                haptic('tap');
              }}
              className="flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-150 active:scale-90"
              style={{ background: c, boxShadow: c === color ? '0 0 0 3px var(--bg), 0 0 0 5.5px var(--accent)' : 'inset 0 0 0 1px rgb(0 0 0 / 0.2)' }}
            >
              {c === color && <Check size={20} strokeWidth={3} className="text-white drop-shadow" />}
            </button>
          ))}
        </div>
      </fieldset>

      <Button type="submit" variant="primary" size="lg" block quiet>
        {cta}
      </Button>
    </form>
  );
}
