import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { useSettings } from '@/store/settingsStore';

import { getThemeColors, resolveScheme, type ThemeColors } from './tokens';

export interface Theme extends ThemeColors {
  /** Colour-blind friendly feedback colours plus shape marks on tiles. */
  readonly accessible: boolean;
}

/** Resolves System / Light / Dark against the OS setting; follows OS changes live. */
export function useTheme(): Theme {
  const preference = useSettings((s) => s.themePreference);
  const accessible = useSettings((s) => s.accessibleColors);
  const system = useColorScheme();
  const scheme = resolveScheme(preference, system);
  return useMemo(() => ({ ...getThemeColors(scheme, accessible), accessible }), [scheme, accessible]);
}

