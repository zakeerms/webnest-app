import {
  buildOpenAppLink,
  buildShortcutApp,
  findAppForLink,
  parseOpenAppLink,
  pickQuickActionApps,
} from '../src/services/appLinks';
import {WebAppItem} from '../src/types/models';
import {iconShapeKey} from '../src/utils/iconShape';

const makeApp = (overrides: Partial<WebAppItem>): WebAppItem => ({
  id: 'app_1',
  url: 'https://mail.google.com/',
  name: 'Gmail',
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
  ...overrides,
});

describe('open app links', () => {
  it('round-trips the id and address, including tricky characters', () => {
    const app = makeApp({id: 'app_1&x=2', url: 'https://a.com/b?c=1&d=2#top'});
    expect(parseOpenAppLink(buildOpenAppLink(app))).toEqual({
      id: 'app_1&x=2',
      url: 'https://a.com/b?c=1&d=2#top',
    });
  });

  it('ignores other links', () => {
    expect(parseOpenAppLink('webnest://add?url=https%3A%2F%2Fa.com')).toBeNull();
    expect(parseOpenAppLink('webnest://open?')).toBeNull();
    expect(parseOpenAppLink('https://a.com')).toBeNull();
    expect(parseOpenAppLink(null)).toBeNull();
  });

  it('accepts a link with only an id', () => {
    expect(parseOpenAppLink('webnest://open?id=app_9')).toEqual({id: 'app_9', url: null});
  });
});

describe('findAppForLink', () => {
  const gmail = makeApp({});
  const notion = makeApp({id: 'app_2', url: 'https://www.notion.so/', name: 'Notion'});

  it('finds the app by id', () => {
    expect(findAppForLink([gmail, notion], {id: 'app_2', url: null})).toBe(notion);
  });

  it('falls back to the address when the id is gone (e.g. after a re-import)', () => {
    expect(findAppForLink([gmail, notion], {id: 'old_id', url: 'https://www.notion.so'})).toBe(notion);
  });

  it('prefers an active app over one in Trash', () => {
    const trashed = makeApp({id: 'app_3', trash: true});
    const active = makeApp({id: 'app_4'});
    expect(findAppForLink([trashed, active], {id: 'app_3', url: gmail.url})).toBe(active);
  });

  it('returns the Trash copy when that is all there is', () => {
    const trashed = makeApp({id: 'app_3', trash: true});
    expect(findAppForLink([trashed], {id: 'app_3', url: null})).toBe(trashed);
  });

  it('returns nothing for a deleted app', () => {
    expect(findAppForLink([gmail], {id: 'nope', url: 'https://other.com'})).toBeUndefined();
  });
});

describe('pickQuickActionApps', () => {
  const apps = [1, 2, 3, 4, 5, 6].map(n => makeApp({id: `app_${n}`, orderIndex: n}));

  it('takes the four most-opened apps, ties broken by recency then order', () => {
    const picked = pickQuickActionApps(
      apps,
      {app_5: 9, app_2: 3, app_3: 3, app_6: 1},
      ['app_3', 'app_2'],
    );
    expect(picked.map(app => app.id)).toEqual(['app_5', 'app_3', 'app_2', 'app_6']);
  });

  it('skips apps in Trash and fills up in Nest order', () => {
    const withTrash = apps.map(app => (app.id === 'app_1' ? {...app, trash: true} : app));
    expect(pickQuickActionApps(withTrash, {}, []).map(app => app.id)).toEqual([
      'app_2',
      'app_3',
      'app_4',
      'app_5',
    ]);
  });
});

describe('buildShortcutApp', () => {
  it('uses the saved icon shape and a letter tile colour', () => {
    const app = makeApp({faviconUrl: 'https://a.com/icon.png'});
    const shortcut = buildShortcutApp(app, {[iconShapeKey('https://a.com/icon.png')]: 'full'});
    expect(shortcut).toMatchObject({
      id: 'app_1',
      name: 'Gmail',
      iconUri: 'https://a.com/icon.png',
      iconShape: 'full',
      letter: 'G',
      trash: false,
    });
    expect(shortcut.link).toBe(buildOpenAppLink(app));
    expect(shortcut.tileColor).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('draws unknown icons padded', () => {
    expect(buildShortcutApp(makeApp({faviconUrl: 'a.com/x.png'}), {}).iconShape).toBe('padded');
  });
});
