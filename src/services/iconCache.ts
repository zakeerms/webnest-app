import {useEffect, useState} from 'react';
import RNFS from 'react-native-fs';

/**
 * Keeps a copy of every site icon on the phone, so the home screen shows icons straight
 * from disk instead of downloading them again on each launch. The first time an icon is
 * seen it loads from the web as before and is saved in the background; after that the
 * saved copy is used. Copies live in Documents (iOS never clears it on its own).
 *
 * Only file names are remembered, never full paths: the app's folder path can change
 * between updates on iPhone.
 */
const CACHE_DIR_NAME = 'icon-cache';
const DOWNLOAD_TIMEOUT_MS = 15000;
const MIN_ICON_BYTES = 64;

const cacheDir = () => `${RNFS.DocumentDirectoryPath}/${CACHE_DIR_NAME}`;

/** Stable short file name for an icon URL (FNV-1a hash, two rounds for fewer clashes). */
export const iconCacheFileName = (uri: string): string => {
  /* eslint-disable no-bitwise */
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < uri.length; i += 1) {
    const code = uri.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ code, 0x5bd1e995) >>> 0;
  }
  /* eslint-enable no-bitwise */
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}.img`;
};

export const isCacheableIconUri = (uri: string | null | undefined): uri is string =>
  Boolean(uri && /^https?:\/\//i.test(uri));

/** File names already saved. Filled once per launch from the folder listing. */
let known: Set<string> | null = null;
let loading: Promise<Set<string>> | null = null;
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

const loadKnown = (): Promise<Set<string>> => {
  if (known) {
    return Promise.resolve(known);
  }
  if (!loading) {
    loading = RNFS.mkdir(cacheDir())
      .then(() => RNFS.readDir(cacheDir()))
      .then(entries => new Set(entries.filter(e => e.isFile() && e.size >= MIN_ICON_BYTES).map(e => e.name)))
      .catch(() => new Set<string>())
      .then(names => {
        known = names;
        listeners.forEach(listener => listener());
        return names;
      });
  }
  return loading;
};

const localUri = (name: string) => `file://${cacheDir()}/${name}`;

/** The saved copy's file:// URI, or null if it isn't saved yet (or the listing isn't loaded). */
export const cachedIconUri = (uri: string | null | undefined): string | null => {
  if (!isCacheableIconUri(uri) || !known) {
    return null;
  }
  const name = iconCacheFileName(uri);
  return known.has(name) ? localUri(name) : null;
};

/** Saves the icon in the background. Resolves to the saved copy's URI, or null on failure. */
export const cacheIcon = (uri: string): Promise<string | null> => {
  const name = iconCacheFileName(uri);
  const existing = inFlight.get(name);
  if (existing) {
    return existing;
  }
  const job = (async () => {
    const names = await loadKnown();
    if (names.has(name)) {
      return localUri(name);
    }
    const target = `${cacheDir()}/${name}`;
    const partial = `${target}.part`;
    try {
      const {promise} = RNFS.downloadFile({
        fromUrl: uri,
        toFile: partial,
        connectionTimeout: DOWNLOAD_TIMEOUT_MS,
        readTimeout: DOWNLOAD_TIMEOUT_MS,
      });
      const result = await promise;
      const stat = await RNFS.stat(partial);
      if (result.statusCode < 200 || result.statusCode >= 300 || Number(stat.size) < MIN_ICON_BYTES) {
        await RNFS.unlink(partial).catch(() => undefined);
        return null;
      }
      await RNFS.moveFile(partial, target);
      names.add(name);
      return localUri(name);
    } catch {
      await RNFS.unlink(partial).catch(() => undefined);
      return null;
    }
  })().finally(() => inFlight.delete(name));
  inFlight.set(name, job);
  return job;
};

/** Removes saved icons that no site uses any more. Call with every icon URL still in use. */
export const pruneIconCache = async (urisInUse: Array<string | null | undefined>) => {
  const names = await loadKnown();
  const keep = new Set(urisInUse.filter(isCacheableIconUri).map(iconCacheFileName));
  await Promise.all(
    [...names]
      .filter(name => !keep.has(name))
      .map(name => {
        names.delete(name);
        return RNFS.unlink(`${cacheDir()}/${name}`).catch(() => undefined);
      }),
  );
};

/**
 * The URI to draw for an icon: the saved copy when there is one, otherwise the original
 * (which is then saved for next time).
 */
export const useCachedIconUri = (uri: string | null): string | null => {
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!known) {
      const listener = () => setVersion(v => v + 1);
      listeners.add(listener);
      loadKnown();
      return () => {
        listeners.delete(listener);
      };
    }
  }, []);

  const cached = cachedIconUri(uri);

  useEffect(() => {
    if (!isCacheableIconUri(uri) || cached) {
      return;
    }
    // Save it for next launch; this render keeps the web copy so nothing flickers now.
    cacheIcon(uri);
  }, [cached, uri]);

  if (!isCacheableIconUri(uri)) {
    return uri;
  }
  // Before the folder listing is read (a few ms at launch), wait rather than start a download.
  if (!known) {
    return null;
  }
  return cached ?? uri;
};

/** For tests. */
export const resetIconCacheForTests = () => {
  known = null;
  loading = null;
  inFlight.clear();
};
