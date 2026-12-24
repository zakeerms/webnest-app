// "Nest Glow" theme: soft off-white / near-black grounds, frosted glass
// surfaces, a violet accent and three drifting glow colours behind content.
export interface ThemePalette {
  background: string;
  backgroundAlt: string;
  card: string;
  cardElevated: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentMuted: string;
  /** Text/icon colour that sits on top of `accent`. */
  accentInk: string;
  /** Tinted background for accent chips (e.g. "Paste"). */
  accentSoft: string;
  border: string;
  danger: string;
  success: string;
  input: string;
  pillOffline: string;
  pillOnline: string;
  shadow: string;
  /** Frosted-glass surface (search bar, recent cards, secondary buttons). */
  glass: string;
  glassBorder: string;
  /** Floating dock. */
  dock: string;
  dockInk: string;
  dockActive: string;
  dockActiveInk: string;
  /** Soft highlight behind the selected dock icon. */
  dockActiveSoft: string;
  dockActiveIcon: string;
  /** Drifting background glows. */
  glowA: string;
  glowB: string;
  glowC: string;
}

export const lightPalette: ThemePalette = {
  danger: '#D93A3A',
  success: '#1F9D57',
  background: '#F6F5F2',
  backgroundAlt: '#ECEAF4',
  card: '#FFFFFF',
  cardElevated: '#FBFAFF',
  textPrimary: '#141320',
  textSecondary: '#5F5C6B',
  accent: '#6C4DFF',
  accentMuted: '#A897FF',
  accentInk: '#FFFFFF',
  accentSoft: '#EEE9FF',
  border: '#E4E1EC',
  input: '#FAFAFC',
  pillOffline: '#A8A4B6',
  pillOnline: '#1F9D57',
  shadow: '#141320',
  glass: 'rgba(255, 255, 255, 0.66)',
  glassBorder: 'rgba(255, 255, 255, 0.92)',
  dock: 'rgba(20, 19, 32, 0.93)',
  dockInk: '#C9C4DD',
  dockActive: '#FFFFFF',
  dockActiveInk: '#141320',
  dockActiveSoft: 'rgba(124, 92, 255, 0.28)',
  dockActiveIcon: '#FFFFFF',
  glowA: '#7C5CFF',
  glowB: '#FF7A59',
  glowC: '#0EA5A4',
};

export const darkPalette: ThemePalette = {
  danger: '#FF5A5A',
  success: '#2FBF71',
  background: '#0B0A12',
  backgroundAlt: '#15131F',
  card: '#17151F',
  cardElevated: '#201D2B',
  textPrimary: '#F4F2FF',
  textSecondary: '#A9A4BF',
  accent: '#7C5CFF',
  accentMuted: '#A897FF',
  accentInk: '#FFFFFF',
  accentSoft: 'rgba(124, 92, 255, 0.2)',
  border: '#2B2838',
  input: '#17151F',
  pillOffline: '#6B6780',
  pillOnline: '#2FBF71',
  shadow: '#000000',
  glass: 'rgba(255, 255, 255, 0.07)',
  glassBorder: 'rgba(255, 255, 255, 0.12)',
  dock: 'rgba(28, 26, 40, 0.92)',
  dockInk: '#C9C4DD',
  dockActive: '#F4F2FF',
  dockActiveInk: '#0B0A12',
  dockActiveSoft: 'rgba(124, 92, 255, 0.3)',
  dockActiveIcon: '#FFFFFF',
  glowA: '#7C5CFF',
  glowB: '#FF7A59',
  glowC: '#0EA5A4',
};

/** Bold, readable tile colours for sites without an icon (white or dark ink passes contrast). */
export const TILE_COLORS: Array<{bg: string; ink: string}> = [
  {bg: '#6C4DFF', ink: '#FFFFFF'},
  {bg: '#1F9D57', ink: '#FFFFFF'},
  {bg: '#E85D3A', ink: '#FFFFFF'},
  {bg: '#2B59C3', ink: '#FFFFFF'},
  {bg: '#D63A72', ink: '#FFFFFF'},
  {bg: '#0B8584', ink: '#FFFFFF'},
  {bg: '#F2B705', ink: '#2A2100'},
  {bg: '#141320', ink: '#FFFFFF'},
];

export const pickTileColor = (seed: string) => {
  const hash = seed.split('').reduce((total, char) => total + char.charCodeAt(0), 0);
  return TILE_COLORS[hash % TILE_COLORS.length];
};
