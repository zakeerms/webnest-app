import {SiteCategory, WebAppItem} from '../types/models';

export const ALL_SITES_FILTER = 'all';
export const RECENT_FILTER = 'recent';
export const NEWEST_FILTER = 'newest';

/** How many sites the automatic "Recent" and "New" pills show. */
export const SMART_FILTER_LIMIT = 12;

export interface HomePill {
  id: string;
  label: string;
  /** Category pills can be renamed (and deleted, except Favorites). */
  editable: boolean;
}

/**
 * Default order: All, Favorites, Recent, New, then the person's own categories in the order
 * they made them. `pillOrder` (from dragging pills) overrides it; pills it doesn't name yet
 * (new categories) go at the end.
 */
export const buildHomePills = (categories: SiteCategory[], pillOrder: string[] = []): HomePill[] => {
  const [favorites, ...custom] = categories;
  const defaults: HomePill[] = [
    {id: ALL_SITES_FILTER, label: 'All', editable: false},
    ...(favorites ? [{id: favorites.id, label: favorites.name, editable: true}] : []),
    {id: RECENT_FILTER, label: 'Recent', editable: false},
    {id: NEWEST_FILTER, label: 'New', editable: false},
    ...custom.map(item => ({id: item.id, label: item.name, editable: true})),
  ];
  const rank = new Map(pillOrder.map((id, index) => [id, index]));
  return defaults
    .map((pill, index) => ({pill, index}))
    .sort((a, b) => {
      const ra = rank.get(a.pill.id);
      const rb = rank.get(b.pill.id);
      if (ra !== undefined && rb !== undefined) {
        return ra - rb;
      }
      if (ra !== undefined || rb !== undefined) {
        return ra !== undefined ? -1 : 1;
      }
      return a.index - b.index;
    })
    .map(({pill}) => pill);
};

/** Which pill the home screen opens on: Favorites when it has a site, otherwise All. */
export const launchHomeFilter = (activeApps: WebAppItem[], favoritesId: string | undefined): string =>
  favoritesId && activeApps.some(app => app.categoryIds?.includes(favoritesId))
    ? favoritesId
    : ALL_SITES_FILTER;

/**
 * The sites to show under a pill. `apps` must already be the active (not trashed) sites in
 * home-screen order. Unknown filters (a category deleted elsewhere) fall back to all sites.
 */
export const filterAppsForHome = (
  apps: WebAppItem[],
  filter: string,
  recentAppIds: string[],
  categories: SiteCategory[],
): WebAppItem[] => {
  if (filter === RECENT_FILTER) {
    const byId = new Map(apps.map(app => [app.id, app]));
    return recentAppIds
      .map(id => byId.get(id))
      .filter((app): app is WebAppItem => Boolean(app))
      .slice(0, SMART_FILTER_LIMIT);
  }

  if (filter === NEWEST_FILTER) {
    return [...apps]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, SMART_FILTER_LIMIT);
  }

  if (filter !== ALL_SITES_FILTER && categories.some(item => item.id === filter)) {
    return apps.filter(app => app.categoryIds?.includes(filter));
  }

  return apps;
};

export const resolveHomeFilter = (filter: string, categories: SiteCategory[]): string =>
  filter === ALL_SITES_FILTER ||
  filter === RECENT_FILTER ||
  filter === NEWEST_FILTER ||
  categories.some(item => item.id === filter)
    ? filter
    : ALL_SITES_FILTER;
