import {useEffect} from 'react';
import {Alert, AppState, DeviceEventEmitter, Linking, NativeModules, Platform} from 'react-native';
import {CommonActions} from '@react-navigation/native';
import {useWebNestStore} from '../store/useWebNestStore';
import {WebAppItem} from '../types/models';
import {haptics} from '../utils/haptics';
import {
  buildShortcutApp,
  findAppForLink,
  OpenAppLink,
  parseOpenAppLink,
  pickQuickActionApps,
  ShortcutApp,
} from './appLinks';
import {navigationRef} from './shareIntake';

type PinResult = 'requested' | 'unsupported';

/**
 * Native side, one module on each platform:
 * - Android (WebNestShortcutsModule.kt): pinned home screen shortcuts and the long-press
 *   shortcuts on the WebNest icon.
 * - iPhone (WebNestShortcuts.swift): the saved-apps snapshot read by the WebNest widget and
 *   the Shortcuts action, the long-press quick actions, and links waiting from those.
 */
type ShortcutsModule = {
  sync: (payload: {apps: ShortcutApp[]; quickActionIds: string[]}) => Promise<void>;
  isPinSupported?: () => Promise<boolean>;
  pin?: (app: ShortcutApp) => Promise<PinResult>;
  takePendingOpen?: () => Promise<string | null>;
  saveIconToPhotos?: (app: ShortcutApp) => Promise<boolean>;
};

const native: ShortcutsModule | undefined = NativeModules.WebNestShortcuts;

/** Sent by Android once the person confirms the launcher's "Add to Home screen" prompt. */
const PINNED_EVENT = 'WebNestShortcutPinned';

const SYNC_DELAY_MS = 700;
const DUPLICATE_OPEN_WINDOW_MS = 2000;

// ---------------------------------------------------------------------------------------
// Opening an app from a shortcut, the widget, a Shortcuts action or a quick action
// ---------------------------------------------------------------------------------------

const waitForStore = (): Promise<void> =>
  new Promise(resolve => {
    if (useWebNestStore.persist.hasHydrated()) {
      resolve();
      return;
    }
    const unsubscribe = useWebNestStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });

const waitForNavigation = (): Promise<boolean> =>
  new Promise(resolve => {
    const startedAt = Date.now();
    const check = () => {
      if (navigationRef.isReady()) {
        resolve(true);
      } else if (Date.now() - startedAt > 10000) {
        resolve(false);
      } else {
        setTimeout(check, 50);
      }
    };
    check();
  });

/** Shows the app with the Nest underneath, so Back always returns home. */
const showApp = (app: WebAppItem) => {
  useWebNestStore.getState().markAppLaunched(app.id);
  navigationRef.dispatch(
    CommonActions.reset({
      index: 1,
      routes: [{name: 'Home'}, {name: 'Browser', params: {appId: app.id}}],
    }),
  );
};

let lastOpen = {key: '', at: 0};

export const openAppFromLink = async (link: OpenAppLink): Promise<void> => {
  // The same tap can arrive twice on iPhone (live link + the waiting copy); act once.
  const key = `${link.id}|${link.url}`;
  if (lastOpen.key === key && Date.now() - lastOpen.at < DUPLICATE_OPEN_WINDOW_MS) {
    return;
  }
  lastOpen = {key, at: Date.now()};

  await waitForStore();
  if (!(await waitForNavigation())) {
    return;
  }

  const app = findAppForLink(useWebNestStore.getState().apps, link);
  if (!app) {
    haptics.warning();
    Alert.alert(
      'Not in your Nest anymore',
      'The app this shortcut opens was deleted from WebNest. You can remove the shortcut from your home screen.',
    );
    return;
  }

  if (app.trash) {
    haptics.warning();
    Alert.alert('In Trash', `${app.name} is in WebNest's Trash.`, [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Restore and open',
        onPress: () => {
          useWebNestStore.getState().restoreApp(app.id);
          showApp(app);
        },
      },
    ]);
    return;
  }

  showApp(app);
};

const handleLink = (url: string | null | undefined): boolean => {
  const link = parseOpenAppLink(url);
  if (link) {
    openAppFromLink(link);
  }
  return Boolean(link);
};

/** iPhone: a Shortcuts action or quick action that ran while WebNest was starting up. */
const drainPendingOpen = async () => {
  if (!native?.takePendingOpen) {
    return;
  }
  try {
    handleLink(await native.takePendingOpen());
  } catch {
    // Nothing waiting.
  }
};

// ---------------------------------------------------------------------------------------
// Keeping shortcuts, the widget and quick actions in step with the Nest
// ---------------------------------------------------------------------------------------

const buildSyncPayload = () => {
  const {apps, iconShapes, launchCounts, recentAppIds} = useWebNestStore.getState();
  return {
    apps: apps.map(app => buildShortcutApp(app, iconShapes)),
    quickActionIds: pickQuickActionApps(apps, launchCounts, recentAppIds).map(app => app.id),
  };
};

let lastSynced = '';
let syncTimer: ReturnType<typeof setTimeout> | null = null;

const syncNow = () => {
  syncTimer = null;
  if (!native) {
    return;
  }
  const payload = buildSyncPayload();
  const signature = JSON.stringify(payload);
  if (signature === lastSynced) {
    return;
  }
  lastSynced = signature;
  native.sync(payload).catch(() => {
    lastSynced = ''; // try again on the next change
  });
};

const scheduleSync = () => {
  if (syncTimer) {
    clearTimeout(syncTimer);
  }
  syncTimer = setTimeout(syncNow, SYNC_DELAY_MS);
};

// ---------------------------------------------------------------------------------------
// "Add to Home Screen" from an app's edit screen
// ---------------------------------------------------------------------------------------

export const homeShortcutsAvailable = Boolean(native);

/** The iPhone guide's widget path needs iOS 17 (widgets set up with App Intents). */
export const supportsAppWidget = (): boolean =>
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 17;

export const getShortcutApp = (appId: string): ShortcutApp | null => {
  const {apps, iconShapes} = useWebNestStore.getState();
  const app = apps.find(item => item.id === appId);
  return app ? buildShortcutApp(app, iconShapes) : null;
};

/** Android: asks the launcher to pin a shortcut for this app. */
export const pinAppToHomeScreen = async (appId: string): Promise<PinResult> => {
  const app = getShortcutApp(appId);
  if (!app || !native?.pin || !native.isPinSupported) {
    return 'unsupported';
  }
  if (!(await native.isPinSupported())) {
    return 'unsupported';
  }
  return native.pin(app);
};

/** iPhone: saves the app's tile picture to Photos, to use as a Shortcuts icon. */
export const saveAppIconToPhotos = async (appId: string): Promise<boolean> => {
  const app = getShortcutApp(appId);
  if (!app || !native?.saveIconToPhotos) {
    return false;
  }
  return native.saveIconToPhotos(app);
};

export const onShortcutPinned = (listener: (appId: string) => void) =>
  DeviceEventEmitter.addListener(PINNED_EVENT, (event: {id?: string}) => {
    if (event?.id) {
      listener(event.id);
    }
  });

/**
 * Opens apps from home screen shortcuts, the widget, Shortcuts and quick actions, and keeps
 * all of those up to date as apps are added, renamed, given new icons or moved to Trash.
 */
export const useHomeShortcuts = () => {
  useEffect(() => {
    Linking.getInitialURL()
      .then(handleLink)
      .catch(() => undefined);

    const linkSub = Linking.addEventListener('url', ({url}) => {
      if (handleLink(url)) {
        // Clear the waiting copy of the same link so it doesn't open again later.
        native?.takePendingOpen?.().catch(() => undefined);
      }
    });

    drainPendingOpen();
    const appStateSub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        drainPendingOpen();
      }
    });

    let unsubscribeStore: (() => void) | undefined;
    let cancelled = false;
    waitForStore().then(() => {
      if (cancelled) {
        return;
      }
      scheduleSync();
      unsubscribeStore = useWebNestStore.subscribe((state, previous) => {
        if (
          state.apps !== previous.apps ||
          state.iconShapes !== previous.iconShapes ||
          state.launchCounts !== previous.launchCounts
        ) {
          scheduleSync();
        }
      });
    });

    return () => {
      cancelled = true;
      linkSub.remove();
      appStateSub.remove();
      unsubscribeStore?.();
    };
  }, []);
};
