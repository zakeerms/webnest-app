import {IconShape} from '../utils/iconShape';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import {
  AppSettings,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  FAVORITES_CATEGORY_ID,
  SiteCategory,
  ExportPayload,
  STORAGE_KEYS,
  UpsertWebAppInput,
  WebAppItem,
} from '../types/models';
import {deleteWebSessions, normalizeSessionId} from '../services/webSessions';
import {ALL_SITES_FILTER} from '../utils/homeFilters';
import {normalizeImageUri} from '../utils/imageUri';
import {normalizeUrlForComparison} from '../utils/urlNormalizer';

const createId = (): string => `app_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const toIsoNow = (): string => new Date().toISOString();

type StoredWebAppItem = Omit<WebAppItem, 'trash'> & Partial<Pick<WebAppItem, 'trash'>>;

const normalizeCategoryIds = (ids: unknown): string[] =>
  Array.isArray(ids)
    ? ids.filter((id, index): id is string => typeof id === 'string' && ids.indexOf(id) === index)
    : [];

/** Favorites always comes first; custom categories keep their order, without duplicates. */
export const normalizeCategories = (categories: unknown): SiteCategory[] => {
  const list = Array.isArray(categories) ? categories : [];
  const seen = new Set<string>();
  const result: SiteCategory[] = [];
  const favorites =
    list.find(item => item && item.id === FAVORITES_CATEGORY_ID) ?? DEFAULT_CATEGORIES[0];
  result.push({id: FAVORITES_CATEGORY_ID, name: String(favorites.name || 'Favorites')});
  seen.add(FAVORITES_CATEGORY_ID);
  list.forEach(item => {
    if (
      item &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      item.name.trim() &&
      !seen.has(item.id)
    ) {
      seen.add(item.id);
      result.push({id: item.id, name: item.name.trim()});
    }
  });
  return result;
};

const createCategoryId = (): string =>
  `cat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

// Desktop site and Offline page were removed from the app's settings in 2.1, so any app
// that still had them on is switched back to the normal mobile site.
const normalizeStoredApp = (app: StoredWebAppItem): WebAppItem => ({
  ...app,
  faviconUrl: normalizeImageUri(app.faviconUrl),
  savePageLocationEnabled: Boolean(app.savePageLocationEnabled),
  desktopSiteEnabled: false,
  offlineEnabled: false,
  offlineUrl: null,
  categoryIds: normalizeCategoryIds(app.categoryIds),
  immersiveEnabled: Boolean(app.immersiveEnabled),
  separateSessionId: normalizeSessionId(app.separateSessionId),
  lastScrollY: typeof app.lastScrollY === 'number' ? app.lastScrollY : null,
  trash: Boolean(app.trash),
});

export const sortAppsByOrder = (apps: WebAppItem[]): WebAppItem[] =>
  [...apps].sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt.localeCompare(b.createdAt));

interface WebNestState {
  apps: WebAppItem[];
  settings: AppSettings;
  cacheResetKey: number;
  recentAppIds: string[];
  launchCounts: Record<string, number>;
  /** Browser home-handle position, 0 (top) – 1 (bottom) of its allowed range. */
  homeHandleRatio: number | null;
  setHomeHandleRatio: (ratio: number) => void;
  /** Per icon URL: whether it fills its tile or sits padded on white (see utils/iconShape). */
  iconShapes: Record<string, IconShape>;
  setIconShape: (uri: string, shape: IconShape) => void;
  /** Lists sites can be filed under; Favorites first. */
  categories: SiteCategory[];
  /** The pill selected on the home screen: a category id or one of the *_FILTER values. */
  homeFilter: string;
  setHomeFilter: (filter: string) => void;
  /** Order of the home-screen pills after the person drags them (pill ids). */
  pillOrder: string[];
  setPillOrder: (ids: string[]) => void;
  /** Creates a category, or returns the existing one with the same name. Null for a blank name. */
  addCategory: (name: string) => SiteCategory | null;
  renameCategory: (id: string, name: string) => void;
  deleteCategory: (id: string) => void;
  setAppCategories: (appId: string, categoryIds: string[]) => void;
  /** True once the welcome animations on the home screen have played (first launch only). */
  introSeen: boolean;
  markIntroSeen: () => void;
  /** The store version the person chose "Later" for, and when. */
  updateDismissal: {version: string; at: number} | null;
  dismissUpdate: (version: string) => void;
  addApp: (input: UpsertWebAppInput) => WebAppItem;
  updateApp: (id: string, input: Partial<UpsertWebAppInput>) => void;
  deleteApp: (id: string) => void;
  restoreApp: (id: string) => void;
  deleteAppPermanently: (id: string) => void;
  reorderApps: (orderedIds: string[]) => void;
  hasDuplicateUrl: (normalizedUrl: string, excludeId?: string) => boolean;
  setThemeMode: (mode: AppSettings['themeMode']) => void;
  setLauncherTitle: (title: string) => void;
  setSearchEnabled: (enabled: boolean) => void;
  setOnboardingCompleted: (completed: boolean) => void;
  setLastSuccessfulUrl: (id: string, url: string) => void;
  setSavedPageLocation: (id: string, url: string, scrollY: number | null) => void;
  markAppLaunched: (id: string) => void;
  importPayload: (payload: ExportPayload) => void;
  bumpCacheResetKey: () => void;
}

export const useWebNestStore = create<WebNestState>()(
  persist(
    (set, get) => ({
      apps: [],
      settings: DEFAULT_SETTINGS,
      cacheResetKey: 0,
      recentAppIds: [],
      launchCounts: {},
      homeHandleRatio: null,
      iconShapes: {},
      categories: DEFAULT_CATEGORIES,
      homeFilter: ALL_SITES_FILTER,
      pillOrder: [],
      introSeen: false,
      updateDismissal: null,
      setHomeFilter: filter => {
        set({homeFilter: filter});
      },
      setPillOrder: ids => {
        set({pillOrder: ids.filter((id, index) => ids.indexOf(id) === index)});
      },
      addCategory: rawName => {
        const name = rawName.trim().slice(0, 24);
        if (!name) {
          return null;
        }
        const existing = get().categories.find(
          item => item.name.toLowerCase() === name.toLowerCase(),
        );
        if (existing) {
          return existing;
        }
        const category = {id: createCategoryId(), name};
        set(state => ({categories: [...state.categories, category]}));
        return category;
      },
      renameCategory: (id, rawName) => {
        const name = rawName.trim().slice(0, 24);
        if (!name) {
          return;
        }
        set(state => ({
          categories: state.categories.map(item => (item.id === id ? {...item, name} : item)),
        }));
      },
      deleteCategory: id => {
        if (id === FAVORITES_CATEGORY_ID) {
          return;
        }
        set(state => ({
          categories: state.categories.filter(item => item.id !== id),
          pillOrder: state.pillOrder.filter(existingId => existingId !== id),
          homeFilter: state.homeFilter === id ? ALL_SITES_FILTER : state.homeFilter,
          apps: state.apps.map(app =>
            app.categoryIds?.includes(id)
              ? {...app, categoryIds: app.categoryIds.filter(existingId => existingId !== id)}
              : app,
          ),
        }));
      },
      setAppCategories: (appId, categoryIds) => {
        set(state => {
          const known = new Set(state.categories.map(item => item.id));
          const next = normalizeCategoryIds(categoryIds).filter(id => known.has(id));
          return {
            apps: state.apps.map(app =>
              app.id === appId ? {...app, categoryIds: next, updatedAt: toIsoNow()} : app,
            ),
          };
        });
      },
      markIntroSeen: () => {
        if (!get().introSeen) {
          set({introSeen: true});
        }
      },
      dismissUpdate: version => {
        set({updateDismissal: {version, at: Date.now()}});
      },
      addApp: input => {
        const now = toIsoNow();
        const maxOrder = get().apps.reduce((max, item) => Math.max(max, item.orderIndex), 0);

        const app: WebAppItem = {
          id: createId(),
          url: input.url,
          name: input.name,
          trash: false,
          faviconUrl: normalizeImageUri(input.faviconUrl),
          offlineUrl: input.offlineUrl,
          offlineEnabled: input.offlineEnabled,
          savePageLocationEnabled: input.savePageLocationEnabled,
          desktopSiteEnabled: Boolean(input.desktopSiteEnabled),
          immersiveEnabled: Boolean(input.immersiveEnabled),
          separateSessionId: normalizeSessionId(input.separateSessionId),
          categoryIds: normalizeCategoryIds(input.categoryIds),
          lastSuccessfulUrl: null,
          lastScrollY: null,
          createdAt: now,
          updatedAt: now,
          orderIndex: maxOrder + 1,
        };

        set(state => ({apps: sortAppsByOrder([...state.apps, app])}));
        return app;
      },
      updateApp: (id, input) => {
        set(state => ({
          apps: state.apps.map(app => {
            if (app.id !== id) {
              return app;
            }

            const nextFaviconUrl =
              input.faviconUrl !== undefined
                ? normalizeImageUri(input.faviconUrl)
                : app.faviconUrl;

            return {
              ...app,
              ...input,
              faviconUrl: nextFaviconUrl,
              updatedAt: toIsoNow(),
            };
          }),
        }));
      },
      deleteApp: id => {
        set(state => {
          const maxOrder = state.apps.reduce((max, app) => Math.max(max, app.orderIndex), 0);

          return {
            recentAppIds: state.recentAppIds.filter(existingId => existingId !== id),
            apps: state.apps.map(app =>
              app.id === id
                ? {
                    ...app,
                    trash: true,
                    orderIndex: maxOrder + 1,
                    updatedAt: toIsoNow(),
                  }
                : app,
            ),
          };
        });
      },
      restoreApp: id => {
        set(state => {
          const maxActiveOrder = state.apps
            .filter(app => !app.trash && app.id !== id)
            .reduce((max, app) => Math.max(max, app.orderIndex), 0);

          return {
            apps: state.apps.map(app =>
              app.id === id
                ? {
                    ...app,
                    trash: false,
                    orderIndex: maxActiveOrder + 1,
                    updatedAt: toIsoNow(),
                  }
                : app,
            ),
          };
        });
      },
      deleteAppPermanently: id => {
        deleteWebSessions([get().apps.find(app => app.id === id)?.separateSessionId]);
        set(state => ({
          recentAppIds: state.recentAppIds.filter(existingId => existingId !== id),
          launchCounts: Object.fromEntries(
            Object.entries(state.launchCounts).filter(([appId]) => appId !== id),
          ),
          apps: sortAppsByOrder(
            state.apps
              .filter(app => app.id !== id)
              .map((app, index) => ({
                ...app,
                orderIndex: index + 1,
              })),
          ),
        }));
      },
      reorderApps: orderedIds => {
        set(state => {
          const byId = new Map(state.apps.map(app => [app.id, app]));
          const touched = new Set(orderedIds);

          const reordered = orderedIds
            .map((id, index) => {
              const existing = byId.get(id);
              if (!existing) {
                return null;
              }
              return {
                ...existing,
                orderIndex: index + 1,
                updatedAt: toIsoNow(),
              };
            })
            .filter(Boolean) as WebAppItem[];

          const untouched = state.apps
            .filter(app => !touched.has(app.id))
            .map((app, index) => ({
              ...app,
              orderIndex: reordered.length + index + 1,
            }));

          return {
            apps: sortAppsByOrder([...reordered, ...untouched]),
          };
        });
      },
      hasDuplicateUrl: (normalizedUrl, excludeId) => {
        const target = normalizeUrlForComparison(normalizedUrl);
        if (!target) {
          return false;
        }

        return get().apps.some(
          app =>
            app.id !== excludeId && normalizeUrlForComparison(app.url) === target,
        );
      },
      setThemeMode: mode => {
        set(state => ({
          settings: {
            ...state.settings,
            themeMode: mode,
          },
        }));
      },
      setLauncherTitle: title => {
        set(state => ({
          settings: {
            ...state.settings,
            launcherTitle: title.trim() || 'WebApps',
          },
        }));
      },
      setSearchEnabled: enabled => {
        set(state => ({
          settings: {
            ...state.settings,
            searchEnabled: enabled,
          },
        }));
      },
      setOnboardingCompleted: completed => {
        set(state => ({
          settings: {
            ...state.settings,
            onboardingCompleted: completed,
          },
        }));
      },
      setLastSuccessfulUrl: (id, url) => {
        set(state => ({
          apps: state.apps.map(app =>
            app.id === id
              ? {
                  ...app,
                  lastSuccessfulUrl: url,
                  updatedAt: toIsoNow(),
                }
              : app,
          ),
        }));
      },
      setSavedPageLocation: (id, url, scrollY) => {
        set(state => ({
          apps: state.apps.map(app =>
            app.id === id
              ? {
                  ...app,
                  lastSuccessfulUrl: url || app.lastSuccessfulUrl,
                  lastScrollY: typeof scrollY === 'number' ? Math.max(0, scrollY) : null,
                  updatedAt: toIsoNow(),
                }
              : app,
          ),
        }));
      },
      markAppLaunched: id => {
        set(state => {
          const app = state.apps.find(item => item.id === id);
          if (!app || app.trash) {
            return {};
          }

          return {
            recentAppIds: [id, ...state.recentAppIds.filter(existingId => existingId !== id)].slice(
              0,
              12,
            ),
            launchCounts: {
              ...state.launchCounts,
              [id]: (state.launchCounts[id] ?? 0) + 1,
            },
          };
        });
      },
      importPayload: payload => {
        const sorted = sortAppsByOrder(payload.apps.map(app => normalizeStoredApp(app)))
          .map((app, index) => ({
            ...app,
            orderIndex: index + 1,
          }));

        set({
          apps: sorted,
          categories: normalizeCategories(payload.categories),
          pillOrder: Array.isArray(payload.pillOrder) ? payload.pillOrder : [],
          homeFilter: ALL_SITES_FILTER,
          recentAppIds: [],
          launchCounts: {},
          settings: {
            ...DEFAULT_SETTINGS,
            ...payload.settings,
            onboardingCompleted:
              payload.settings.onboardingCompleted ?? DEFAULT_SETTINGS.onboardingCompleted,
          },
        });
      },
      setHomeHandleRatio: ratio => {
        set({homeHandleRatio: Math.min(1, Math.max(0, ratio))});
      },
      setIconShape: (uri, shape) => {
        set(state => ({iconShapes: {...state.iconShapes, [uri]: shape}}));
      },
      bumpCacheResetKey: () => {
        set(state => ({cacheResetKey: state.cacheResetKey + 1}));
      },
    }),
    {
      name: STORAGE_KEYS.STORE,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({
        apps: state.apps,
        settings: state.settings,
        recentAppIds: state.recentAppIds,
        launchCounts: state.launchCounts,
        homeHandleRatio: state.homeHandleRatio,
        iconShapes: state.iconShapes,
        categories: state.categories,
        homeFilter: state.homeFilter,
        pillOrder: state.pillOrder,
        introSeen: state.introSeen,
        updateDismissal: state.updateDismissal,
      }),
      version: 1,
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<WebNestState>),
        categories: normalizeCategories((persisted as Partial<WebNestState>)?.categories),
        // People updating from an older version have already seen the welcome animations.
        introSeen: persisted
          ? (persisted as Partial<WebNestState>).introSeen ?? true
          : current.introSeen,
        apps:
          (persisted as Partial<WebNestState>)?.apps?.map(app =>
            normalizeStoredApp(app as StoredWebAppItem),
          ) ?? current.apps,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(persisted as Partial<WebNestState>)?.settings,
          onboardingCompleted:
            (persisted as Partial<WebNestState>)?.settings?.onboardingCompleted ??
            DEFAULT_SETTINGS.onboardingCompleted,
        },
      }),
    },
  ),
);
