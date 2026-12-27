import type { ThemeMode } from '../core/types';

export interface ThemePalette {
  mode: ThemeMode;
  bg: string;
  bgGrid: string;
  gridMinor: string;
  gridMajor: string;
  axis: string;
  text: string;
  textMuted: string;
  primary: string;
  secondary: string;
  accent: string;
  positive: string;
  purple: string;
  surfaceNeg: string;
  surfacePos: string;
}

const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  bg: '#0d1117',
  bgGrid: '#161b22',
  gridMinor: 'rgba(148, 163, 184, 0.16)',
  gridMajor: 'rgba(148, 163, 184, 0.36)',
  axis: 'rgba(241, 245, 249, 0.72)',
  text: '#e6edf3',
  textMuted: '#8b949e',
  primary: '#58c4dd',
  secondary: '#f7b731',
  accent: '#fc6255',
  positive: '#83c167',
  purple: '#9a72ac',
  surfaceNeg: 'rgba(252, 98, 85, 0.25)',
  surfacePos: 'rgba(88, 196, 221, 0.22)',
};

const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  bg: '#ffffff',
  bgGrid: '#f8fafc',
  gridMinor: 'rgba(100, 116, 139, 0.12)',
  gridMajor: 'rgba(100, 116, 139, 0.28)',
  axis: 'rgba(15, 23, 42, 0.65)',
  text: '#0f172a',
  textMuted: '#475569',
  primary: '#0284c7',
  secondary: '#d97706',
  accent: '#dc2626',
  positive: '#15803d',
  purple: '#7e22ce',
  surfaceNeg: 'rgba(220, 38, 38, 0.18)',
  surfacePos: 'rgba(2, 132, 199, 0.18)',
};

export function getThemePalette(mode: ThemeMode): ThemePalette {
  return mode === 'light' ? LIGHT_PALETTE : DARK_PALETTE;
}
