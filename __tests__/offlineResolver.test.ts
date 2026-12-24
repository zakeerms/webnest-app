import {
  resolvePreferredLaunchUrl,
  shouldShowOfflineFallback,
} from '../src/utils/offlineResolver';
import {WebAppItem} from '../src/types/models';

const baseApp: WebAppItem = {
  id: 'a1',
  url: 'https://example.com',
  name: 'Example',
  trash: false,
  faviconUrl: null,
  offlineUrl: null,
  offlineEnabled: false,
  savePageLocationEnabled: false,
  lastSuccessfulUrl: null,
  lastScrollY: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  orderIndex: 1,
};

describe('offlineResolver', () => {
  it('uses online url when connected', () => {
    expect(resolvePreferredLaunchUrl(baseApp, true)).toBe('https://example.com');
  });

  it('reopens last saved location when page-location memory is enabled', () => {
    const app = {
      ...baseApp,
      savePageLocationEnabled: true,
      lastSuccessfulUrl: 'https://example.com/blog/42',
    };
    expect(resolvePreferredLaunchUrl(app, true)).toBe('https://example.com/blog/42');
  });

  it('uses offline url when disconnected and configured', () => {
    const app = {...baseApp, offlineEnabled: true, offlineUrl: 'https://offline.example.com'};
    expect(resolvePreferredLaunchUrl(app, false)).toBe('https://offline.example.com');
    expect(shouldShowOfflineFallback(app, false)).toBe(false);
  });

  it('falls back to last successful url before offline screen', () => {
    const app = {...baseApp, lastSuccessfulUrl: 'https://example.com/dashboard'};
    expect(resolvePreferredLaunchUrl(app, false)).toBe('https://example.com/dashboard');
    expect(shouldShowOfflineFallback(app, false)).toBe(false);
  });

  it('signals offline fallback when no offline targets exist', () => {
    expect(shouldShowOfflineFallback(baseApp, false)).toBe(true);
  });
});
