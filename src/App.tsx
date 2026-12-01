import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useProfile } from './store/profile';
import { useSession } from './store/session';
import { Home } from './screens/Home';
import { Join } from './screens/Join';
import { Room } from './screens/Room';
import { Onboarding } from './screens/Onboarding';
import { Notices, ReactionLayer } from './ui/Overlays';

function useTheme() {
  const theme = useProfile((s) => s.settings.theme);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#ece5d4' : '#0c2a20');
  }, [theme]);
}

function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });
  const role = useSession((s) => s.role);
  if (!needRefresh || role) return null; // never interrupt a running room
  return (
    <div className="fixed inset-x-0 bottom-0 z-[55] flex justify-center px-4 safe-bottom">
      <div className="flex w-full max-w-[440px] items-center gap-3 rounded-2xl bg-[#10291f] p-3 pl-4 text-[14px] text-[#f3eddf] shadow-[0_14px_30px_-12px_rgb(0_0_0/0.8)] ring-1 ring-[#d6b06a]/40">
        <span className="flex-1 font-semibold">A new version of Adda Arcade is ready.</span>
        <button
          type="button"
          className="plaque min-h-11 rounded-xl px-4 font-semibold"
          onClick={() => void updateServiceWorker(true)}
        >
          Update
        </button>
      </div>
    </div>
  );
}

export function App() {
  useTheme();
  const profile = useProfile((s) => s.profile);
  const location = useLocation();

  if (!profile) {
    return (
      <>
        <Onboarding afterSave={location.pathname} />
        <Notices />
      </>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/join" element={<Join />} />
        <Route path="/join/:code" element={<Join />} />
        <Route path="/room/:code" element={<Room />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ReactionLayer />
      <Notices />
      <UpdatePrompt />
    </>
  );
}
