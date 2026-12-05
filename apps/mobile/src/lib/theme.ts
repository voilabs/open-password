import { createContext, useContext } from 'react';

export interface Palette {
  bg: string; surface: string; elevated: string; line: string; lineStrong: string; fieldBg: string; fg: string; muted: string;
  accent: string; accentFg: string; accentSoft: string; accentRing: string; metal: string; danger: string; dangerSoft: string;
  ok: string; warn: string; sheen: string; sheenTop: string;
}

// iOS sistem renkleri (systemGroupedBackground, secondarySystemGroupedBackground, separator, label…).
// Marka moru yalnızca tint/birincil eylem olarak kalır.
export const LIGHT: Palette = {
  bg: '#F2F2F7', surface: '#E5E5EA', elevated: '#FFFFFF',
  line: 'rgba(60,60,67,0.18)', lineStrong: 'rgba(60,60,67,0.29)', fieldBg: 'rgba(118,118,128,0.12)',
  fg: '#000000', muted: 'rgba(60,60,67,0.6)',
  accent: 'rgb(98,40,232)', accentFg: '#fff', accentSoft: 'rgba(98,40,232,0.12)', accentRing: 'rgba(98,40,232,0.5)',
  metal: '#8E8E93', danger: '#FF3B30', dangerSoft: 'rgba(255,59,48,0.12)',
  ok: '#34C759', warn: '#FF9500',
  sheen: 'transparent', sheenTop: 'transparent',
};
export const DARK: Palette = {
  bg: '#000000', surface: '#2C2C2E', elevated: '#1C1C1E',
  line: 'rgba(84,84,88,0.45)', lineStrong: 'rgba(84,84,88,0.65)', fieldBg: 'rgba(118,118,128,0.24)',
  fg: '#FFFFFF', muted: 'rgba(235,235,245,0.6)',
  accent: 'rgb(138,96,255)', accentFg: '#fff', accentSoft: 'rgba(138,96,255,0.2)', accentRing: 'rgba(138,96,255,0.55)',
  metal: '#8E8E93', danger: '#FF453A', dangerSoft: 'rgba(255,69,58,0.16)',
  ok: '#30D158', warn: '#FF9F0A',
  sheen: 'transparent', sheenTop: 'transparent',
};

export const ThemeCtx = createContext<{ c: Palette; dark: boolean }>({ c: LIGHT, dark: false });
export const useTheme = () => useContext(ThemeCtx);
