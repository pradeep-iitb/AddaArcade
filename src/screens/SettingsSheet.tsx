import { ChevronDown, Download, Share } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useProfile } from '../store/profile';
import { GAMES } from '../games/registry';
import { Sheet } from '../ui/Sheet';
import { Button, Segmented, Toggle } from '../ui/controls';
import { ProfileEditor } from './ProfileEditor';
import { RulesBody } from './Home';
import { canInstall, isIOS, isStandalone, onInstallChange, promptInstall } from '../lib/install';
import { Avatar } from '../ui/Avatar';

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useProfile((s) => s.settings);
  const update = useProfile((s) => s.updateSettings);
  const profile = useProfile((s) => s.profile);
  const [editing, setEditing] = useState(false);
  const [installable, setInstallable] = useState(canInstall());
  const [rules, setRules] = useState<string | null>(null);
  useEffect(() => onInstallChange(() => setInstallable(canInstall())), []);
  useEffect(() => {
    if (!open) setEditing(false);
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit profile' : 'Settings'} tall={editing}>
      {editing ? (
        <ProfileEditor onSaved={() => setEditing(false)} />
      ) : (
        <div className="divide-y divide-line">
          {profile && (
            <div className="flex items-center gap-3 pb-4">
              <Avatar avatar={profile.avatar} color={profile.color} size={52} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[17px] font-semibold">{profile.name}</p>
                <p className="text-[13px] text-text-3">Saved on this phone</p>
              </div>
              <Button size="sm" onClick={() => setEditing(true)}>
                Edit
              </Button>
            </div>
          )}
          <div className="py-3">
            <Segmented
              label="Theme"
              value={settings.theme}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
              onChange={(theme) => update({ theme })}
            />
          </div>
          <div className="py-2">
            <Toggle label="Sound effects" checked={settings.sound} onChange={(sound) => update({ sound })} />
            <Toggle
              label="Vibration"
              help={'vibrate' in navigator ? 'Buzz on your turn and big moments' : 'Not supported in this browser'}
              checked={settings.haptics}
              onChange={(haptics) => update({ haptics })}
              disabled={!('vibrate' in navigator)}
            />
          </div>
          {!isStandalone() && (
            <div className="py-4">
              <p className="text-[15px] font-semibold">Add to home screen</p>
              {installable ? (
                <>
                  <p className="mb-3 text-[13px] text-text-3">Opens full screen like an app, and works offline after the first load.</p>
                  <Button icon={<Download size={18} />} onClick={() => void promptInstall()}>
                    Install Adda Arcade
                  </Button>
                </>
              ) : (
                <p className="mt-1 text-[13px] leading-snug text-text-3">
                  {isIOS() ? (
                    <>
                      In Safari, tap <Share size={13} className="inline -translate-y-px" aria-label="Share" /> then “Add to Home Screen”.
                    </>
                  ) : (
                    'Open your browser menu and choose “Install app” or “Add to Home screen”.'
                  )}
                </p>
              )}
            </div>
          )}
          <div className="py-3">
            <p className="mb-1 text-[15px] font-semibold">How to play</p>
            {GAMES.map((g) => (
              <div key={g.id} className="border-b border-line last:border-0">
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between text-left text-[15px] text-text-2"
                  aria-expanded={rules === g.id}
                  onClick={() => setRules(rules === g.id ? null : g.id)}
                >
                  {g.name}
                  <ChevronDown size={18} className={`transition-transform duration-200 ${rules === g.id ? 'rotate-180' : ''}`} />
                </button>
                {rules === g.id && (
                  <div className="pb-4">
                    <RulesBody id={g.id} />
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="py-4 text-[12px] leading-relaxed text-text-3">
            Adda Arcade runs entirely on your phones. The host’s phone holds the deck and deals; nobody else ever sees your
            cards. Virtual chips only.
          </p>
        </div>
      )}
    </Sheet>
  );
}
