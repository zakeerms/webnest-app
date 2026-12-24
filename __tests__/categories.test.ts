import {DEFAULT_CATEGORIES, DEFAULT_SETTINGS, FAVORITES_CATEGORY_ID, WebAppItem} from '../src/types/models';
import {normalizeCategories, useWebNestStore} from '../src/store/useWebNestStore';
import {
  ALL_SITES_FILTER,
  NEWEST_FILTER,
  RECENT_FILTER,
  buildHomePills,
  filterAppsForHome,
  launchHomeFilter,
  resolveHomeFilter,
} from '../src/utils/homeFilters';

const input = (url: string, name: string) => ({
  url,
  name,
  faviconUrl: null,
  offlineEnabled: false,
  offlineUrl: null,
  savePageLocationEnabled: false,
});

describe('site categories', () => {
  beforeEach(() => {
    useWebNestStore.setState({
      apps: [],
      settings: DEFAULT_SETTINGS,
      recentAppIds: [],
      launchCounts: {},
      categories: DEFAULT_CATEGORIES,
      homeFilter: ALL_SITES_FILTER,
    });
  });

  it('creates, dedupes, renames and deletes categories', () => {
    const store = useWebNestStore.getState();
    const work = store.addCategory('  Work ');
    expect(work?.name).toBe('Work');
    expect(useWebNestStore.getState().addCategory('work')?.id).toBe(work?.id);
    expect(useWebNestStore.getState().addCategory('   ')).toBeNull();

    const app = useWebNestStore.getState().addApp({...input('https://a.com', 'A'), categoryIds: [work!.id]});
    useWebNestStore.getState().renameCategory(work!.id, 'Office');
    expect(useWebNestStore.getState().categories.map(c => c.name)).toEqual(['Favorites', 'Office']);

    useWebNestStore.setState({homeFilter: work!.id});
    useWebNestStore.getState().deleteCategory(work!.id);
    const state = useWebNestStore.getState();
    expect(state.categories).toEqual(DEFAULT_CATEGORIES);
    expect(state.apps.find(a => a.id === app.id)?.categoryIds).toEqual([]);
    expect(state.homeFilter).toBe(ALL_SITES_FILTER);
  });

  it('never deletes Favorites', () => {
    useWebNestStore.getState().deleteCategory(FAVORITES_CATEGORY_ID);
    expect(useWebNestStore.getState().categories[0].id).toBe(FAVORITES_CATEGORY_ID);
  });

  it('sets an app\'s categories, ignoring unknown ids', () => {
    const app = useWebNestStore.getState().addApp(input('https://a.com', 'A'));
    useWebNestStore.getState().setAppCategories(app.id, [FAVORITES_CATEGORY_ID, 'nope', FAVORITES_CATEGORY_ID]);
    expect(useWebNestStore.getState().apps[0].categoryIds).toEqual([FAVORITES_CATEGORY_ID]);
  });

  it('normalizes stored categories with Favorites first', () => {
    expect(normalizeCategories(undefined)).toEqual(DEFAULT_CATEGORIES);
    expect(
      normalizeCategories([
        {id: 'x', name: 'News'},
        {id: FAVORITES_CATEGORY_ID, name: 'Faves'},
        {id: 'x', name: 'Dup'},
        {id: 'y', name: ''},
      ]),
    ).toEqual([
      {id: FAVORITES_CATEGORY_ID, name: 'Faves'},
      {id: 'x', name: 'News'},
    ]);
  });

  it('restores categories from a backup and retires desktop / offline settings', () => {
    useWebNestStore.getState().importPayload({
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      settings: DEFAULT_SETTINGS,
      categories: [{id: 'cat_1', name: 'Shopping'}],
      apps: [
        {
          id: 'a',
          url: 'https://a.com',
          name: 'A',
          trash: false,
          faviconUrl: null,
          offlineUrl: 'https://offline.a.com',
          offlineEnabled: true,
          desktopSiteEnabled: true,
          savePageLocationEnabled: false,
          categoryIds: ['cat_1'],
          lastSuccessfulUrl: null,
          lastScrollY: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          orderIndex: 1,
        },
      ],
    });
    const state = useWebNestStore.getState();
    expect(state.categories.map(c => c.name)).toEqual(['Favorites', 'Shopping']);
    expect(state.apps[0]).toMatchObject({
      categoryIds: ['cat_1'],
      desktopSiteEnabled: false,
      offlineEnabled: false,
      offlineUrl: null,
    });
  });
});

describe('home filters', () => {
  const app = (id: string, createdAt: string, categoryIds: string[] = []): WebAppItem => ({
    id,
    url: `https://${id}.com`,
    name: id,
    trash: false,
    faviconUrl: null,
    offlineUrl: null,
    offlineEnabled: false,
    savePageLocationEnabled: false,
    categoryIds,
    lastSuccessfulUrl: null,
    lastScrollY: null,
    createdAt,
    updatedAt: createdAt,
    orderIndex: 0,
  });
  const categories = [...DEFAULT_CATEGORIES, {id: 'work', name: 'Work'}];
  const apps = [
    app('a', '2026-01-01T00:00:00Z', ['favorites']),
    app('b', '2026-03-01T00:00:00Z', ['work']),
    app('c', '2026-02-01T00:00:00Z', ['favorites', 'work']),
  ];

  it('orders the pills: All, Favorites, Recent, New, then custom', () => {
    expect(buildHomePills(categories).map(p => p.label)).toEqual(['All', 'Favorites', 'Recent', 'New', 'Work']);
  });

  it('filters by category, recent and newest', () => {
    expect(filterAppsForHome(apps, ALL_SITES_FILTER, [], categories).map(a => a.id)).toEqual(['a', 'b', 'c']);
    expect(filterAppsForHome(apps, 'favorites', [], categories).map(a => a.id)).toEqual(['a', 'c']);
    expect(filterAppsForHome(apps, 'work', [], categories).map(a => a.id)).toEqual(['b', 'c']);
    expect(filterAppsForHome(apps, RECENT_FILTER, ['c', 'gone', 'a'], categories).map(a => a.id)).toEqual(['c', 'a']);
    expect(filterAppsForHome(apps, NEWEST_FILTER, [], categories).map(a => a.id)).toEqual(['b', 'c', 'a']);
  });

  it('falls back to All for a deleted category', () => {
    expect(resolveHomeFilter('deleted', categories)).toBe(ALL_SITES_FILTER);
    expect(filterAppsForHome(apps, 'deleted', [], categories)).toHaveLength(3);
  });
});

describe('pill order and launch filter', () => {
  const categories = [...DEFAULT_CATEGORIES, {id: 'work', name: 'Work'}, {id: 'news', name: 'News'}];

  it('applies a saved pill order and appends pills it does not know yet', () => {
    expect(buildHomePills(categories, ['work', 'favorites', 'all']).map(p => p.id)).toEqual([
      'work',
      'favorites',
      'all',
      RECENT_FILTER,
      NEWEST_FILTER,
      'news',
    ]);
  });

  it('opens on Favorites only when a site is in it', () => {
    const site = (categoryIds: string[]) =>
      ({id: 'x', categoryIds} as unknown as WebAppItem);
    expect(launchHomeFilter([site(['favorites'])], 'favorites')).toBe('favorites');
    expect(launchHomeFilter([site(['work'])], 'favorites')).toBe(ALL_SITES_FILTER);
    expect(launchHomeFilter([], 'favorites')).toBe(ALL_SITES_FILTER);
  });

  it('drops a deleted category from the saved pill order', () => {
    useWebNestStore.setState({categories, pillOrder: ['news', 'all', 'news', 'work']});
    useWebNestStore.getState().setPillOrder(['news', 'all', 'news', 'work']);
    expect(useWebNestStore.getState().pillOrder).toEqual(['news', 'all', 'work']);
    useWebNestStore.getState().deleteCategory('news');
    expect(useWebNestStore.getState().pillOrder).toEqual(['all', 'work']);
  });
});
