import {DEFAULT_SETTINGS, ExportPayload} from '../src/types/models';
import {useWebNestStore} from '../src/store/useWebNestStore';

describe('useWebNestStore', () => {
  beforeEach(() => {
    useWebNestStore.setState({
      apps: [],
      settings: DEFAULT_SETTINGS,
      cacheResetKey: 0,
      recentAppIds: [],
      launchCounts: {},
    });
  });

  it('adds apps and tracks duplicate urls', () => {
    const first = useWebNestStore.getState().addApp({
      url: 'https://example.com',
      name: 'Example',
      faviconUrl: null,
      offlineEnabled: false,
      offlineUrl: null,
      savePageLocationEnabled: false,
    });

    expect(first.orderIndex).toBe(1);
    expect(useWebNestStore.getState().hasDuplicateUrl('https://example.com/')).toBe(true);
    expect(useWebNestStore.getState().hasDuplicateUrl('https://example.com/', first.id)).toBe(false);
  });

  it('reorders apps by supplied id list', () => {
    const first = useWebNestStore.getState().addApp({
      url: 'https://one.com',
      name: 'One',
      faviconUrl: null,
      offlineEnabled: false,
      offlineUrl: null,
      savePageLocationEnabled: false,
    });
    const second = useWebNestStore.getState().addApp({
      url: 'https://two.com',
      name: 'Two',
      faviconUrl: null,
      offlineEnabled: false,
      offlineUrl: null,
      savePageLocationEnabled: false,
    });

    useWebNestStore.getState().reorderApps([second.id, first.id]);
    const apps = useWebNestStore.getState().apps;

    expect(apps[0].id).toBe(second.id);
    expect(apps[0].orderIndex).toBe(1);
    expect(apps[1].id).toBe(first.id);
    expect(apps[1].orderIndex).toBe(2);
  });

  it('imports payload and applies settings', () => {
    const payload: ExportPayload = {
      version: 1,
      exportedAt: '2026-03-01T00:00:00.000Z',
      apps: [
        {
          id: 'x1',
          name: 'Imported App',
          url: 'https://imported.com',
          trash: false,
          faviconUrl: null,
          offlineUrl: null,
          offlineEnabled: false,
          savePageLocationEnabled: false,
          lastSuccessfulUrl: null,
          lastScrollY: null,
          createdAt: '2026-03-01T00:00:00.000Z',
          updatedAt: '2026-03-01T00:00:00.000Z',
          orderIndex: 1,
        },
      ],
      settings: {
        themeMode: 'dark',
        launcherTitle: 'Imported',
        searchEnabled: false,
        onboardingCompleted: false,
      },
    };

    useWebNestStore.getState().importPayload(payload);

    expect(useWebNestStore.getState().apps).toHaveLength(1);
    expect(useWebNestStore.getState().settings.themeMode).toBe('dark');
    expect(useWebNestStore.getState().settings.launcherTitle).toBe('Imported');
  });

  it('tracks recently launched apps', () => {
    const first = useWebNestStore.getState().addApp({
      url: 'https://one.com',
      name: 'One',
      faviconUrl: null,
      offlineEnabled: false,
      offlineUrl: null,
      savePageLocationEnabled: false,
    });
    const second = useWebNestStore.getState().addApp({
      url: 'https://two.com',
      name: 'Two',
      faviconUrl: null,
      offlineEnabled: false,
      offlineUrl: null,
      savePageLocationEnabled: false,
    });

    useWebNestStore.getState().markAppLaunched(first.id);
    useWebNestStore.getState().markAppLaunched(second.id);
    useWebNestStore.getState().markAppLaunched(first.id);

    expect(useWebNestStore.getState().recentAppIds).toEqual([first.id, second.id]);
    expect(useWebNestStore.getState().launchCounts[first.id]).toBe(2);
    expect(useWebNestStore.getState().launchCounts[second.id]).toBe(1);
  });

  it('moves deleted apps to trash and supports restore and permanent delete', () => {
    const app = useWebNestStore.getState().addApp({
      url: 'https://trash-me.com',
      name: 'Trash Me',
      faviconUrl: null,
      offlineEnabled: false,
      offlineUrl: null,
      savePageLocationEnabled: false,
    });

    useWebNestStore.getState().markAppLaunched(app.id);
    useWebNestStore.getState().deleteApp(app.id);

    expect(useWebNestStore.getState().apps[0].trash).toBe(true);
    expect(useWebNestStore.getState().recentAppIds).toEqual([]);
    expect(useWebNestStore.getState().launchCounts[app.id]).toBe(1);

    useWebNestStore.getState().restoreApp(app.id);
    expect(useWebNestStore.getState().apps[0].trash).toBe(false);

    useWebNestStore.getState().deleteAppPermanently(app.id);
    expect(useWebNestStore.getState().apps).toEqual([]);
    expect(useWebNestStore.getState().launchCounts[app.id]).toBeUndefined();
  });
});

describe('home title in backups', () => {
  it('is restored when a backup is imported', () => {
    const {useWebNestStore: store} = require('../src/store/useWebNestStore');
    store.getState().setLauncherTitle('  Adam HQ  ');
    expect(store.getState().settings.launcherTitle).toBe('Adam HQ');

    const backup = JSON.parse(
      JSON.stringify({version: 1, exportedAt: 'now', apps: store.getState().apps, settings: store.getState().settings}),
    );
    store.getState().setLauncherTitle('Something else');
    store.getState().importPayload(backup);
    expect(store.getState().settings.launcherTitle).toBe('Adam HQ');
  });
});
