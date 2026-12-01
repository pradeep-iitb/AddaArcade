import { useNavigate } from 'react-router-dom';
import { ProfileEditor } from './ProfileEditor';
import { Wordmark } from '../ui/Wordmark';

export function Onboarding({ afterSave }: { afterSave: string }) {
  const navigate = useNavigate();
  const joining = afterSave.startsWith('/join/') || afterSave.startsWith('/room/');
  return (
    <main className="chrome-felt felt min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-5 safe-top safe-bottom">
        <div className="pt-6 pb-5">
          <Wordmark size="md" />
          <h1 className="mt-6 font-display text-[28px] leading-tight">Take a seat</h1>
          <p className="mt-1 text-[15px] text-text-2">
            {joining ? 'Pick a name and avatar, then we’ll take you to your friend’s table.' : 'Pick a name and avatar. It stays on this phone — no sign-up.'}
          </p>
        </div>
        <div className="rounded-3xl border border-line bg-panel/85 p-5 shadow-[var(--shadow)]">
          <ProfileEditor cta={joining ? 'Join the table' : 'Continue'} onSaved={() => navigate(afterSave || '/', { replace: true })} />
        </div>
      </div>
    </main>
  );
}
