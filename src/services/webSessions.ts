import {NativeModules} from 'react-native';

/**
 * Separate sign-ins per app. Normally every saved app shares one set of cookies and site
 * data, so adding the same site twice shows the same account twice. An app with a session
 * id gets its own private store instead: a WebView profile on Android, a website data
 * store on iPhone (iOS 17 and later).
 *
 * The store has to be chosen at the moment the native WebView is created, before any
 * property reaches it, so the id is handed to the native side first (prepareWebSession)
 * and the patched react-native-webview picks it up when it builds the next WebView.
 * See patches/react-native-webview+*.patch.
 */
type SessionsModule = {
  isWebSessionSupported?: () => Promise<boolean>;
  setNextWebSession?: (id: string) => Promise<void>;
  deleteWebSessions?: (ids: string[]) => Promise<void>;
};

const native = (): SessionsModule | undefined => NativeModules.WebNestShortcuts;

const hex = (length: number): string => {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
};

/** A random id in UUID form, which is what iPhone's data stores are keyed by. */
export const createSessionId = (): string =>
  `${hex(8)}-${hex(4)}-4${hex(3)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex(3)}-${hex(12)}`;

const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only well-formed ids are ever passed to the native side or kept from an import. */
export const normalizeSessionId = (value: unknown): string | null =>
  typeof value === 'string' && SESSION_ID_PATTERN.test(value) ? value.toLowerCase() : null;

/** False on phones whose system WebView is too old, and in builds without the native part. */
export const isWebSessionSupported = async (): Promise<boolean> => {
  try {
    return Boolean(await native()?.isWebSessionSupported?.());
  } catch {
    return false;
  }
};

/**
 * Says which store the next WebView should use: a session id, or null for the shared one.
 * Must finish before that WebView is mounted.
 */
export const prepareWebSession = async (sessionId: string | null): Promise<void> => {
  try {
    await native()?.setNextWebSession?.(sessionId ?? '');
  } catch {
    // Without the native part every app simply uses the shared store.
  }
};

/** Erases the cookies and site data of sessions that are no longer wanted. */
export const deleteWebSessions = async (sessionIds: (string | null | undefined)[]): Promise<void> => {
  const ids = sessionIds.map(normalizeSessionId).filter((id): id is string => id !== null);
  if (ids.length === 0) {
    return;
  }
  try {
    await native()?.deleteWebSessions?.(ids);
  } catch {
    // Best effort: leftover data is unreachable without its id.
  }
};
