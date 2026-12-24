import {Alert, AppState, Linking, NativeModules, Platform} from 'react-native';
import {useEffect} from 'react';
import {createNavigationContainerRef} from '@react-navigation/native';
import {RootStackParamList} from '../navigation/types';
import {useWebNestStore} from '../store/useWebNestStore';
import {haptics} from '../utils/haptics';
import {deriveNameFromUrl} from '../utils/nameDeriver';
import {normalizeUrl, normalizeUrlForComparison} from '../utils/urlNormalizer';
import {fetchWebMetadata} from './metadataService';
import {extractSharedUrl, parseAddDeepLink} from './shareLinks';

export {extractSharedUrl, parseAddDeepLink};

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

type ShareInboxModule = {takePending: () => Promise<string[]>};
const shareInbox: ShareInboxModule | undefined = NativeModules.WebNestShareInbox;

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

const openApp = (appId: string) => {
  if (navigationRef.isReady()) {
    navigationRef.navigate('Browser', {appId});
  }
};

let queue: Promise<void> = Promise.resolve();

/** Adds a shared link to the Nest (name and icon looked up automatically) and confirms it. */
export const addSharedLink = (rawLink: string): Promise<void> => {
  queue = queue.then(async () => {
    const link = extractSharedUrl(rawLink);
    const url = link ? normalizeUrl(link) : '';
    if (!url) {
      return;
    }

    await waitForStore();
    const store = useWebNestStore.getState();
    const existing = store.apps.find(
      app => !app.trash && normalizeUrlForComparison(app.url) === normalizeUrlForComparison(url),
    );

    if (existing) {
      haptics.tap();
      Alert.alert('Already in your Nest', `${existing.name} is already on your home screen.`, [
        {text: 'OK', style: 'cancel'},
        {text: 'Open it', onPress: () => openApp(existing.id)},
      ]);
      return;
    }

    // Same naming as the Add screen: the site's name from its address, e.g. "Mio".
    // Add straight away (letter tile) so the confirmation is instant on slow networks;
    // the real icon is filled in as soon as it's found.
    const app = useWebNestStore.getState().addApp({
      url,
      name: deriveNameFromUrl(url),
      faviconUrl: null,
      offlineUrl: null,
      offlineEnabled: false,
      savePageLocationEnabled: false, // same default as the Add screen
    });
    useWebNestStore.getState().setOnboardingCompleted(true);

    haptics.success();
    Alert.alert('Added to WebNest', `${app.name} is now on your home screen.`, [
      {text: 'Done', style: 'cancel'},
      {text: 'Open it', onPress: () => openApp(app.id)},
    ]);

    fetchWebMetadata(url)
      .then(({faviconUrl}) => {
        const stillThere = useWebNestStore.getState().apps.find(item => item.id === app.id);
        if (faviconUrl && stillThere && !stillThere.faviconUrl) {
          useWebNestStore.getState().updateApp(app.id, {faviconUrl});
        }
      })
      .catch(() => undefined);
  });
  return queue;
};

const drainShareInbox = async () => {
  if (Platform.OS !== 'ios' || !shareInbox) {
    return;
  }
  try {
    const pending = await shareInbox.takePending();
    for (const link of pending) {
      await addSharedLink(link);
    }
  } catch {
    // Nothing waiting.
  }
};

/**
 * Picks up links shared to WebNest from any browser:
 * - Android: the share sheet opens WebNest with "webnest://add?url=…" (see MainActivity).
 * - iPhone: the Share Extension saves links to a shared inbox, read here whenever the app
 *   comes to the front, and its "Open WebNest" button opens the same deep link.
 */
export const useShareIntake = () => {
  useEffect(() => {
    Linking.getInitialURL()
      .then(link => {
        const shared = parseAddDeepLink(link);
        if (shared) {
          addSharedLink(shared);
        }
      })
      .catch(() => undefined);

    const linkSub = Linking.addEventListener('url', ({url}) => {
      const shared = parseAddDeepLink(url);
      if (shared) {
        addSharedLink(shared);
      } else {
        drainShareInbox();
      }
    });

    drainShareInbox();
    const appStateSub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        drainShareInbox();
      }
    });

    return () => {
      linkSub.remove();
      appStateSub.remove();
    };
  }, []);
};
