import type { SeasonalThemeId } from '../types/workspace';

export type ResolvedSeasonId = 'classic' | 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonalThemeOption {
  id: SeasonalThemeId;
  label: string;
  description: string;
  swatches: [string, string, string];
}

export const SEASONAL_THEMES: SeasonalThemeOption[] = [
  {
    id: 'classic',
    label: 'Classic Gold',
    description: 'Warm parchment & amber',
    swatches: ['bg-[#ebe5d8]', 'bg-[#e3a82b]', 'bg-[#181715]'],
  },
  {
    id: 'spring',
    label: 'Spring Blossom',
    description: 'Soft sage & sakura rose',
    swatches: ['bg-[#eef2ea]', 'bg-[#c95c78]', 'bg-[#18211b]'],
  },
  {
    id: 'summer',
    label: 'Summer Coast',
    description: 'Warm linen & sunlit teal',
    swatches: ['bg-[#f1efe5]', 'bg-[#1b8a99]', 'bg-[#142026]'],
  },
  {
    id: 'autumn',
    label: 'Autumn Maple',
    description: 'Oat paper & terracotta',
    swatches: ['bg-[#f0e7da]', 'bg-[#c95b2b]', 'bg-[#211812]'],
  },
  {
    id: 'winter',
    label: 'Winter Frost',
    description: 'Crisp slate & glacier blue',
    swatches: ['bg-[#e7edf3]', 'bg-[#2f6fb5]', 'bg-[#141c26]'],
  },
  {
    id: 'auto',
    label: 'Auto (Calendar)',
    description: 'Matches the current month',
    swatches: ['bg-[#eef2ea]', 'bg-[#c95b2b]', 'bg-[#2f6fb5]'],
  },
];

const VALID_SEASONAL_THEMES = new Set<string>(SEASONAL_THEMES.map((t) => t.id));

export function isValidSeasonalTheme(value: unknown): value is SeasonalThemeId {
  return typeof value === 'string' && VALID_SEASONAL_THEMES.has(value);
}

export function detectCurrentSeason(date: Date = new Date()): Exclude<ResolvedSeasonId, 'classic'> {
  const month = date.getMonth(); // 0 = Jan, 11 = Dec
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}

export function resolveSeasonalTheme(theme?: SeasonalThemeId): ResolvedSeasonId {
  if (!theme || theme === 'classic') return 'classic';
  if (theme === 'auto') return detectCurrentSeason();
  return theme;
}

export function getSeasonLabel(id: ResolvedSeasonId): string {
  const found = SEASONAL_THEMES.find((t) => t.id === id);
  return found ? found.label : 'Classic Gold';
}

export function getThemeColorHex(season: ResolvedSeasonId, mode: 'light' | 'dark'): string {
  const map: Record<ResolvedSeasonId, { light: string; dark: string }> = {
    classic: { light: '#ebe5d8', dark: '#111214' },
    spring: { light: '#eef2ea', dark: '#101613' },
    summer: { light: '#f1efe5', dark: '#0d161a' },
    autumn: { light: '#f0e7da', dark: '#15100d' },
    winter: { light: '#e7edf3', dark: '#0e131a' },
  };
  return map[season][mode];
}
