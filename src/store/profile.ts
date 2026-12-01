import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Profile } from '../net/protocol';

export interface Settings {
  theme: 'dark' | 'light';
  sound: boolean;
  haptics: boolean;
}

interface ProfileStore {
  profile: Profile | null;
  settings: Settings;
  saveProfile(p: Omit<Profile, 'id'>): void;
  updateSettings(s: Partial<Settings>): void;
}

export const AVATARS = ['😎', '🦁', '🐼', '🦊', '🐯', '🐸', '🦄', '🐙', '👻', '🤠', '🥷', '🧛', '🧞', '🦖', '🐲', '🌶️', '🍕', '☕', '🏏', '🎸'];
export const AVATAR_COLORS = ['#e2574c', '#f0a830', '#3fae6b', '#2f86d6', '#d9467a', '#14a3a3', '#c27a32', '#7c8f2e'];

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const useProfile = create<ProfileStore>()(
  persist(
    (set, get) => ({
      profile: null,
      settings: { theme: 'dark', sound: true, haptics: true },
      saveProfile: (p) => set({ profile: { id: get().profile?.id ?? newId(), ...p } }),
      updateSettings: (s) => set({ settings: { ...get().settings, ...s } }),
    }),
    { name: 'adda.profile.v1' },
  ),
);
