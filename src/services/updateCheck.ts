import {useEffect, useRef, useState} from 'react';
import {AppState, Linking, Platform} from 'react-native';
import {APP_VERSION, IOS_APP_STORE_ID, IOS_BUNDLE_ID, ANDROID_PACKAGE} from '../config/appVersion';
import {useWebNestStore} from '../store/useWebNestStore';

export interface StoreRelease {
  version: string;
  storeUrl: string;
  releaseNotes: string | null;
}

/** How often to ask the store, at most. */
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** After "Later", the same version is not offered again for this long. */
export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;

/** Compares dotted versions numerically: 2.10 > 2.9, 2.0 == 2.0.0. */
export const compareVersions = (a: string, b: string): number => {
  const pa = a.split('.').map(part => parseInt(part, 10) || 0);
  const pb = b.split('.').map(part => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff > 0 ? 1 : -1;
    }
  }
  return 0;
};

export const shouldOfferUpdate = (
  release: StoreRelease | null,
  installedVersion: string,
  dismissal: {version: string; at: number} | null,
  now: number = Date.now(),
): boolean => {
  if (!release || compareVersions(release.version, installedVersion) <= 0) {
    return false;
  }
  if (dismissal && dismissal.version === release.version && now - dismissal.at < SNOOZE_MS) {
    return false;
  }
  return true;
};

/** Reads the App Store listing. Returns null when offline or the app isn't listed. */
export const fetchIosRelease = async (): Promise<StoreRelease | null> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://itunes.apple.com/lookup?bundleId=${IOS_BUNDLE_ID}&_=${Date.now()}`,
      {signal: controller.signal, headers: {'Cache-Control': 'no-cache'}},
    );
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as {
      results?: Array<{version?: string; trackViewUrl?: string; releaseNotes?: string}>;
    };
    const listing = body.results?.[0];
    if (!listing?.version) {
      return null;
    }
    return {
      version: listing.version,
      storeUrl: `itms-apps://apps.apple.com/app/id${IOS_APP_STORE_ID}`,
      releaseNotes: listing.releaseNotes?.trim() || null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

// Google Play has no public "latest version" lookup, so Android gets the prompt once a
// version source exists (Play In-App Updates or a hosted file). Until then: no prompt.
const fetchLatestRelease = (): Promise<StoreRelease | null> =>
  Platform.OS === 'ios' ? fetchIosRelease() : Promise.resolve(null);

export const openStoreListing = async (release: StoreRelease) => {
  const fallback =
    Platform.OS === 'ios'
      ? `https://apps.apple.com/app/id${IOS_APP_STORE_ID}`
      : `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
  try {
    await Linking.openURL(release.storeUrl);
  } catch {
    await Linking.openURL(fallback).catch(() => undefined);
  }
};

/**
 * Checks the store when the app opens and when it comes back to the front (at most every
 * few hours) and returns a release to offer, or null.
 */
export const useUpdatePrompt = () => {
  const [release, setRelease] = useState<StoreRelease | null>(null);
  const lastCheckRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      const now = Date.now();
      if (now - lastCheckRef.current < CHECK_INTERVAL_MS) {
        return;
      }
      lastCheckRef.current = now;
      const latest = await fetchLatestRelease();
      if (cancelled) {
        return;
      }
      const {updateDismissal} = useWebNestStore.getState();
      setRelease(shouldOfferUpdate(latest, APP_VERSION, updateDismissal) ? latest : null);
    };

    const start = () => {
      check();
    };
    let unsubscribeHydration: (() => void) | undefined;
    if (useWebNestStore.persist.hasHydrated()) {
      start();
    } else {
      unsubscribeHydration = useWebNestStore.persist.onFinishHydration(start);
    }

    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        check();
      }
    });

    return () => {
      cancelled = true;
      unsubscribeHydration?.();
      subscription.remove();
    };
  }, []);

  const dismiss = () => {
    if (release) {
      useWebNestStore.getState().dismissUpdate(release.version);
    }
    setRelease(null);
  };

  return {release, dismiss};
};
