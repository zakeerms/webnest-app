export type ThemeMode = 'system' | 'light' | 'dark';

export interface WebAppItem {
  id: string;
  url: string;
  name: string;
  trash: boolean;
  faviconUrl: string | null;
  offlineUrl: string | null;
  offlineEnabled: boolean;
  savePageLocationEnabled: boolean;
  /** Ask the site for its desktop layout. Missing on apps saved before this existed. */
  desktopSiteEnabled?: boolean;
  /** Hide the phone's status bar while this app is open. */
  immersiveEnabled?: boolean;
  /** Set when this app keeps its own cookies and sign-ins (src/services/webSessions.ts). */
  separateSessionId?: string | null;
  /** Categories this site is filed under (ids from WebNestState.categories). */
  categoryIds?: string[];
  lastSuccessfulUrl: string | null;
  lastScrollY: number | null;
  createdAt: string;
  updatedAt: string;
  orderIndex: number;
}

export interface AppSettings {
  themeMode: ThemeMode;
  launcherTitle: string;
  searchEnabled: boolean;
  onboardingCompleted: boolean;
}

/** A list the person files sites under. Favorites is built in and can't be deleted. */
export interface SiteCategory {
  id: string;
  name: string;
}

export const FAVORITES_CATEGORY_ID = 'favorites';

export const DEFAULT_CATEGORIES: SiteCategory[] = [
  {id: FAVORITES_CATEGORY_ID, name: 'Favorites'},
];

export interface ExportPayload {
  version: 1;
  exportedAt: string;
  apps: WebAppItem[];
  settings: AppSettings;
  /** Missing in backups made before categories existed. */
  categories?: SiteCategory[];
  /** Order of the home-screen pills. Missing in older backups. */
  pillOrder?: string[];
}

export interface UpsertWebAppInput {
  url: string;
  name: string;
  faviconUrl: string | null;
  offlineUrl: string | null;
  offlineEnabled: boolean;
  savePageLocationEnabled: boolean;
  desktopSiteEnabled?: boolean;
  immersiveEnabled?: boolean;
  separateSessionId?: string | null;
  categoryIds?: string[];
}

export const STORAGE_KEYS = {
  APPS: 'webnest.apps.v1',
  SETTINGS: 'webnest.settings.v1',
  STORE: 'webnest.store.v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'system',
  launcherTitle: 'WebApps',
  searchEnabled: true,
  onboardingCompleted: false,
};
