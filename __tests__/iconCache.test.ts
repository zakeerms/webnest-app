const mockFiles = new Map<string, number>();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  mkdir: jest.fn(() => Promise.resolve()),
  readDir: jest.fn(() =>
    Promise.resolve(
      [...mockFiles.entries()].map(([path, size]) => ({
        name: path.split('/').pop(),
        size,
        isFile: () => true,
      })),
    ),
  ),
  downloadFile: jest.fn(({toFile}: {toFile: string}) => {
    mockFiles.set(toFile, 500);
    return {promise: Promise.resolve({statusCode: 200})};
  }),
  stat: jest.fn((path: string) => Promise.resolve({size: mockFiles.get(path) ?? 0})),
  moveFile: jest.fn((from: string, to: string) => {
    mockFiles.set(to, mockFiles.get(from) ?? 0);
    mockFiles.delete(from);
    return Promise.resolve();
  }),
  unlink: jest.fn((path: string) => {
    mockFiles.delete(path);
    return Promise.resolve();
  }),
}));

import RNFS from 'react-native-fs';
import {
  cacheIcon,
  cachedIconUri,
  iconCacheFileName,
  isCacheableIconUri,
  pruneIconCache,
  resetIconCacheForTests,
} from '../src/services/iconCache';

describe('icon cache', () => {
  beforeEach(() => {
    mockFiles.clear();
    resetIconCacheForTests();
    jest.clearAllMocks();
  });

  it('names files stably and only caches web icons', () => {
    expect(iconCacheFileName('https://a.com/icon.png')).toBe(iconCacheFileName('https://a.com/icon.png'));
    expect(iconCacheFileName('https://a.com/icon.png')).not.toBe(iconCacheFileName('https://b.com/icon.png'));
    expect(isCacheableIconUri('https://a.com/x.png')).toBe(true);
    expect(isCacheableIconUri('file:///docs/icons/x.png')).toBe(false);
    expect(isCacheableIconUri(null)).toBe(false);
  });

  it('downloads once and then serves the saved copy', async () => {
    const uri = 'https://a.com/icon.png';
    expect(cachedIconUri(uri)).toBeNull();
    const local = await cacheIcon(uri);
    expect(local).toBe(`file:///docs/icon-cache/${iconCacheFileName(uri)}`);
    expect(cachedIconUri(uri)).toBe(local);
    await cacheIcon(uri);
    expect(RNFS.downloadFile).toHaveBeenCalledTimes(1);
  });

  it('finds icons saved on an earlier launch', async () => {
    const uri = 'https://a.com/icon.png';
    mockFiles.set(`/docs/icon-cache/${iconCacheFileName(uri)}`, 800);
    expect(await cacheIcon(uri)).toContain(iconCacheFileName(uri));
    expect(RNFS.downloadFile).not.toHaveBeenCalled();
  });

  it('does not keep failed downloads', async () => {
    (RNFS.downloadFile as jest.Mock).mockImplementationOnce(({toFile}: {toFile: string}) => {
      mockFiles.set(toFile, 10);
      return {promise: Promise.resolve({statusCode: 404})};
    });
    expect(await cacheIcon('https://a.com/missing.png')).toBeNull();
    expect(mockFiles.size).toBe(0);
  });

  it('prunes icons no site uses', async () => {
    await cacheIcon('https://a.com/keep.png');
    await cacheIcon('https://a.com/drop.png');
    await pruneIconCache(['https://a.com/keep.png', null]);
    expect(cachedIconUri('https://a.com/keep.png')).not.toBeNull();
    expect(cachedIconUri('https://a.com/drop.png')).toBeNull();
    expect(mockFiles.size).toBe(1);
  });
});
