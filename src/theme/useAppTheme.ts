import {DefaultTheme, Theme as NavigationTheme} from '@react-navigation/native';
import {useColorScheme} from 'react-native';
import {useWebNestStore} from '../store/useWebNestStore';
import {ThemeMode} from '../types/models';
import {darkPalette, lightPalette} from './palette';

export type ResolvedThemeMode = 'light' | 'dark';

export const resolveThemeMode = (
  preferred: ThemeMode,
  systemColorScheme: 'light' | 'dark' | 'unspecified' | null,
): ResolvedThemeMode => {
  if (preferred === 'system') {
    return systemColorScheme === 'dark' ? 'dark' : 'light';
  }

  return preferred;
};

export const useAppTheme = () => {
  const preferred = useWebNestStore(state => state.settings.themeMode);
  const systemColorScheme = useColorScheme();
  const resolvedMode = resolveThemeMode(preferred, systemColorScheme);
  const palette = resolvedMode === 'dark' ? darkPalette : lightPalette;

  return {
    preferred,
    resolvedMode,
    palette,
    isDark: resolvedMode === 'dark',
  };
};

export const buildNavigationTheme = (resolvedMode: ResolvedThemeMode): NavigationTheme => {
  const palette = resolvedMode === 'dark' ? darkPalette : lightPalette;
  return {
    ...DefaultTheme,
    dark: resolvedMode === 'dark',
    colors: {
      ...DefaultTheme.colors,
      primary: palette.accent,
      background: palette.background,
      card: palette.card,
      text: palette.textPrimary,
      border: palette.border,
      notification: palette.accentMuted,
    },
  };
};
