import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import CookieManager from '@react-native-cookies/cookies';
import {WebView} from 'react-native-webview';
import {WebViewMessageEvent, WebViewNavigation} from 'react-native-webview/lib/WebViewTypes';
import {useFocusEffect} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {EdgeHomeHandle} from '../components/EdgeHomeHandle';
import {LoadingBar} from '../components/LoadingBar';
import {haptics} from '../utils/haptics';
import {
  ANDROID_DESKTOP_USER_AGENT,
  buildStoreUrl,
  decideNavigation,
  IntentLink,
  isBlockedSignInResponse,
  isBlockedSignInUrl,
  isWebUrl,
  shouldRefreshAfterAway,
  shouldShowHttpErrorScreen,
} from '../services/browserNavigation';
import {downloadAndShare} from '../services/downloads';
import {useConnectivity} from '../services/networkService';
import {PULL_REFRESH_MESSAGE_TYPE, PULL_TO_REFRESH_SCRIPT} from '../services/pullToRefreshScript';
import {prepareWebSession} from '../services/webSessions';
import {useWebNestStore} from '../store/useWebNestStore';
import {useAppTheme} from '../theme/useAppTheme';
import {RootStackParamList} from '../navigation/types';
import {resolvePreferredLaunchUrl, shouldShowOfflineFallback} from '../utils/offlineResolver';

type Props = NativeStackScreenProps<RootStackParamList, 'Browser'>;

// A second web-engine crash this soon after the first means reloading is not helping.
const CRASH_RETRY_WINDOW_MS = 15000;

// Android keeps new cookies in memory for a while. Writing them out when the user leaves
// keeps a fresh sign-in from being lost if the system then kills the app.
const flushCookies = () => {
  if (Platform.OS === 'android') {
    CookieManager.flush().catch(() => null);
  }
};
const WEB_THEME_MESSAGE_TYPE = 'webnest:theme-color';

const isValidColor = (input: string): boolean => {
  const value = input.trim();
  if (!value) {
    return false;
  }

  return (
    /^#([0-9A-Fa-f]{3,8})$/.test(value) ||
    /^rgba?\(([^)]+)\)$/.test(value) ||
    /^hsla?\(([^)]+)\)$/.test(value) ||
    /^[a-zA-Z]+$/.test(value)
  );
};

const parseRgb = (color: string): [number, number, number] | null => {
  const hexMatch = color.match(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      const r = parseInt(`${hex[0]}${hex[0]}`, 16);
      const g = parseInt(`${hex[1]}${hex[1]}`, 16);
      const b = parseInt(`${hex[2]}${hex[2]}`, 16);
      return [r, g, b];
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return [r, g, b];
  }

  const rgbMatch = color.match(/^rgba?\((.+)\)$/);
  if (!rgbMatch) {
    return null;
  }

  const parts = rgbMatch[1]
    .split(',')
    .map(part => Number(part.trim()))
    .filter(part => Number.isFinite(part));
  if (parts.length < 3) {
    return null;
  }

  return [
    Math.max(0, Math.min(255, parts[0])),
    Math.max(0, Math.min(255, parts[1])),
    Math.max(0, Math.min(255, parts[2])),
  ];
};

const getStatusBarStyleFromColor = (color: string): 'light-content' | 'dark-content' => {
  const rgb = parseRgb(color);
  if (!rgb) {
    return 'dark-content';
  }

  const [r, g, b] = rgb;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luma > 0.56 ? 'dark-content' : 'light-content';
};

const THEME_COLOR_BRIDGE_SCRIPT = `
  (function() {
    var LAST = '';
    function getColor() {
      try {
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta && meta.content) { return meta.content.trim(); }

        var body = document.body ? window.getComputedStyle(document.body).backgroundColor : '';
        if (body && body !== 'rgba(0, 0, 0, 0)' && body !== 'transparent') { return body; }

        var root = window.getComputedStyle(document.documentElement).backgroundColor;
        if (root && root !== 'rgba(0, 0, 0, 0)' && root !== 'transparent') { return root; }
      } catch (e) {}
      return '';
    }
    function postColor() {
      var color = getColor();
      if (!color || color === LAST || !window.ReactNativeWebView || !window.ReactNativeWebView.postMessage) {
        return;
      }
      LAST = color;
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: '${WEB_THEME_MESSAGE_TYPE}', color: color }));
    }
    postColor();
    window.addEventListener('load', postColor);
    setTimeout(postColor, 120);
    setTimeout(postColor, 750);
    setTimeout(postColor, 1800);
  })();
  true;
`;

// iPhone has pull-to-refresh built into its WebView; Android gets it from the page script.
const INJECTED_SCRIPT =
  Platform.OS === 'android'
    ? `${THEME_COLOR_BRIDGE_SCRIPT}\n${PULL_TO_REFRESH_SCRIPT}`
    : THEME_COLOR_BRIDGE_SCRIPT;

export const BrowserScreen = ({navigation, route}: Props) => {
  const {palette} = useAppTheme();
  const insets = useSafeAreaInsets();
  const isConnected = useConnectivity();
  const webViewRef = useRef<WebView>(null);

  const app = useWebNestStore(state => state.apps.find(item => item.id === route.params.appId));
  const setLastSuccessfulUrl = useWebNestStore(state => state.setLastSuccessfulUrl);
  const setSavedPageLocation = useWebNestStore(state => state.setSavedPageLocation);
  const cacheResetKey = useWebNestStore(state => state.cacheResetKey);
  const homeHandleRatio = useWebNestStore(state => state.homeHandleRatio);
  const setHomeHandleRatio = useWebNestStore(state => state.setHomeHandleRatio);

  // URL handed to the WebView's `source`. Only changes when a different app is
  // opened or connectivity flips — never from in-page navigation, otherwise the
  // WebView gets told to reload whatever URL it just navigated to (redirect loops).
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [canGoBack, setCanGoBack] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);
  const [signInBlocked, setSignInBlocked] = useState(false);
  // Bumped to throw away a WebView whose web engine died and start a fresh one.
  const [recoveryKey, setRecoveryKey] = useState(0);
  const lastCrashAtRef = useRef(0);
  // The native side must know which cookie store to use before the WebView exists, so
  // the WebView is only mounted once that has been set for this app.
  const sessionId = app?.separateSessionId ?? null;
  const sessionKey = `${app?.id ?? ''}:${sessionId ?? ''}`;
  const [preparedSessionKey, setPreparedSessionKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPreparedSessionKey(null);
    prepareWebSession(sessionId).finally(() => {
      if (!cancelled) {
        setPreparedSessionKey(sessionKey);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, sessionKey]);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [containerHeight, setContainerHeight] = useState(0);
  const [topSafeColor, setTopSafeColor] = useState(palette.background);
  const [isWebScrolling, setIsWebScrolling] = useState(false);
  const scrollIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollYRef = useRef(0);
  const currentUrlRef = useRef('');

  const offlineFallbackNeeded = Boolean(
    app && shouldShowOfflineFallback(app, isConnected),
  );

  const appRef = useRef(app);
  appRef.current = app;
  const appId = app?.id;
  const webSource = useMemo(() => ({uri: sourceUrl}), [sourceUrl]);
  // Android 15+ (targetSdk 35+) forces edge-to-edge, so the WebView would draw
  // under the status bar / nav bar unless we reserve that space ourselves.
  // In immersive mode the status bar is hidden, so only a notch or camera cut-out (which
  // the insets still report) needs space kept clear.
  const immersive = Boolean(app?.immersiveEnabled);
  const safeTopInset =
    Platform.OS === 'ios' || immersive
      ? insets.top
      : Math.max(insets.top, StatusBar.currentHeight ?? 0);
  const safeBottomInset = insets.bottom;
  const topFillHeight = safeTopInset;
  const bottomFillHeight = Platform.OS === 'android' ? safeBottomInset : 0;
  const floatingMinTop = Math.max(88, topFillHeight + 22);
  const floatingMaxTop = Math.max(
    floatingMinTop + 56,
    containerHeight - safeBottomInset - bottomFillHeight - 116,
  );
  const floatingInitialTop = Math.min(
    floatingMaxTop,
    Math.max(floatingMinTop + 40, containerHeight * 0.72),
  );
  const browserStatusBarStyle = useMemo(
    () => getStatusBarStyleFromColor(topSafeColor),
    [topSafeColor],
  );

  const persistSavedLocation = React.useCallback(() => {
    if (!app?.savePageLocationEnabled || !currentUrlRef.current) {
      return;
    }
    setSavedPageLocation(app.id, currentUrlRef.current, lastScrollYRef.current);
  }, [app?.id, app?.savePageLocationEnabled, setSavedPageLocation]);

  useEffect(() => {
    let leftAt: number | null = null;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        flushCookies();
        leftAt = leftAt ?? Date.now();
        return;
      }
      // Back after a long time away: the page is probably out of date.
      if (leftAt !== null && shouldRefreshAfterAway(Date.now() - leftAt)) {
        webViewRef.current?.reload();
      }
      leftAt = null;
    });
    return () => {
      subscription.remove();
      flushCookies();
    };
  }, []);

  useEffect(() => {
    setSignInBlocked(false);
    lastCrashAtRef.current = 0;
  }, [appId]);

  useEffect(() => {
    // Read the app via a ref so store updates made while browsing
    // (lastSuccessfulUrl, scroll position) don't re-point the WebView.
    const current = appRef.current;
    const nextUrl = current ? resolvePreferredLaunchUrl(current, isConnected) : '';
    setSourceUrl(nextUrl);
    currentUrlRef.current = nextUrl;
  }, [appId, isConnected]);

  useEffect(() => {
    setTopSafeColor(palette.background);
  }, [app?.id, palette.background]);

  useEffect(() => {
    return () => {
      if (scrollIdleTimerRef.current) {
        clearTimeout(scrollIdleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    lastScrollYRef.current = app?.lastScrollY ?? 0;
  }, [app?.id, app?.lastScrollY]);

  useEffect(
    () => () => {
      persistSavedLocation();
    },
    [persistSavedLocation],
  );

  useFocusEffect(
    React.useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (canGoBack && webViewRef.current) {
          webViewRef.current.goBack();
          return true;
        }

        navigation.navigate('Home');
        return true;
      });

      return () => {
        subscription.remove();
        persistSavedLocation();
      };
    }, [canGoBack, navigation, persistSavedLocation]),
  );

  const applyWebThemeColor = (rawColor: unknown) => {
    if (typeof rawColor !== 'string') {
      return;
    }

    const nextColor = rawColor.trim();
    if (!isValidColor(nextColor)) {
      return;
    }

    setTopSafeColor(nextColor);
  };

  const handleWebMessage = (event: WebViewMessageEvent) => {
    const payload = event.nativeEvent.data;
    if (!payload) {
      return;
    }

    try {
      const parsed = JSON.parse(payload);
      if (parsed?.type === WEB_THEME_MESSAGE_TYPE) {
        applyWebThemeColor(parsed.color);
      } else if (parsed?.type === PULL_REFRESH_MESSAGE_TYPE) {
        haptics.tap();
        setLoading(true);
        setLoadProgress(0);
        webViewRef.current?.reload();
      }
    } catch {
      applyWebThemeColor(payload);
    }
  };

  const loadInWebView = (url: string) => {
    webViewRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(url)}; true;`);
  };

  const openIntentLink = async (intent: IntentLink) => {
    if (intent.appUrl) {
      try {
        await Linking.openURL(intent.appUrl);
        return;
      } catch {
        // App not installed: fall through to the page or store listing the site offered.
      }
    }
    if (intent.fallbackUrl) {
      loadInWebView(intent.fallbackUrl);
      return;
    }
    if (intent.packageName) {
      Linking.openURL(buildStoreUrl(intent.packageName)).catch(() => null);
    }
  };

  /** Returns true when the WebView should go ahead and load the address itself. */
  const routeNavigation = (url: string): boolean => {
    const decision = decideNavigation(url);
    switch (decision.action) {
      case 'load':
        return true;
      case 'external':
        Linking.openURL(decision.url).catch(() => null);
        return false;
      case 'intent':
        openIntentLink(decision.intent).catch(() => null);
        return false;
      default:
        return false;
    }
  };

  // The web engine was killed (usually by the system, to free memory), which leaves a
  // blank page. Start a fresh WebView on the page the user was on; if it dies again
  // straight away, show the error screen instead of looping.
  const handleWebEngineCrash = () => {
    const now = Date.now();
    const crashedAgain = now - lastCrashAtRef.current < CRASH_RETRY_WINDOW_MS;
    lastCrashAtRef.current = now;
    setLoading(false);

    if (crashedAgain) {
      setWebError('This page keeps closing unexpectedly.');
      return;
    }

    if (isWebUrl(currentUrlRef.current)) {
      setSourceUrl(currentUrlRef.current);
    }
    setRecoveryKey(key => key + 1);
  };

  const handleWebScroll = (event: any) => {
    const nextOffset = event?.nativeEvent?.contentOffset?.y;
    if (typeof nextOffset === 'number' && Number.isFinite(nextOffset)) {
      lastScrollYRef.current = Math.max(0, nextOffset);
    }

    if (!isWebScrolling) {
      setIsWebScrolling(true);
    }

    if (scrollIdleTimerRef.current) {
      clearTimeout(scrollIdleTimerRef.current);
    }

    scrollIdleTimerRef.current = setTimeout(() => {
      setIsWebScrolling(false);
    }, 180);
  };

  if (!app) {
    return (
      <View style={[styles.centerState, {backgroundColor: palette.background}]}> 
        <Text style={[styles.centerTitle, {color: palette.textPrimary}]}>App not found</Text>
        <Pressable style={[styles.primaryButton, {backgroundColor: palette.accent}]} onPress={() => navigation.navigate('Home')}>
          <Text style={styles.primaryButtonText}>Back Home</Text>
        </Pressable>
      </View>
    );
  }

  if (offlineFallbackNeeded) {
    return (
      <View style={[styles.centerState, {backgroundColor: palette.background}]}> 
        <Text style={[styles.centerTitle, {color: palette.textPrimary}]}>{app.name}</Text>
        <Text style={[styles.centerSubtitle, {color: palette.textSecondary}]}>You're offline</Text>
        <Text style={[styles.centerDescription, {color: palette.textSecondary}]}>Check your connection, then come back to this app.</Text>
        <Pressable style={[styles.primaryButton, {backgroundColor: palette.accent}]} onPress={() => navigation.navigate('Home')}>
          <Text style={styles.primaryButtonText}>Return Home</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View
      style={[styles.container, {backgroundColor: palette.background}]}
      onLayout={event => setContainerHeight(event.nativeEvent.layout.height)}>
      <StatusBar
        hidden={immersive}
        barStyle={browserStatusBarStyle}
        backgroundColor={topSafeColor}
      />
      {topFillHeight > 0 ? (
        <View style={[styles.topSafeFill, {height: topFillHeight, backgroundColor: topSafeColor}]} />
      ) : null}
      {webError ? (
        <View style={styles.errorContainer}>
          <Text style={[styles.errorTitle, {color: palette.textPrimary}]}>Could not load this page</Text>
          <Text style={[styles.errorText, {color: palette.textSecondary}]}>{webError}</Text>
          <Pressable
            style={[styles.primaryButton, {backgroundColor: palette.accent}]}
            onPress={() => {
              haptics.tap();
              setWebError(null);
              lastCrashAtRef.current = 0;
              webViewRef.current?.reload();
            }}>
            <Text style={styles.primaryButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {sourceUrl && preparedSessionKey === sessionKey ? (
            <WebView
              key={`${sessionKey}:${cacheResetKey}:${recoveryKey}:${app.desktopSiteEnabled ? 'd' : 'm'}`}
              ref={webViewRef}
              source={webSource}
              style={styles.webview}
              injectedJavaScriptBeforeContentLoaded={INJECTED_SCRIPT}
              onMessage={handleWebMessage}
              onScroll={handleWebScroll}
              javaScriptEnabled
              domStorageEnabled
              // iPhone copies the shared cookies into the WebView when this is on, which
              // would leak the other account into an app with its own session.
              sharedCookiesEnabled={!sessionId}
              cacheEnabled
              incognito={false}
              thirdPartyCookiesEnabled
              allowsBackForwardNavigationGestures
              pullToRefreshEnabled
              contentMode={app.desktopSiteEnabled ? 'desktop' : 'recommended'}
              userAgent={
                app.desktopSiteEnabled && Platform.OS === 'android'
                  ? ANDROID_DESKTOP_USER_AGENT
                  : undefined
              }
              // Video: play in place on iPhone, and allow full screen on Android.
              allowsInlineMediaPlayback
              allowsFullscreenVideo
              // Sites may ask for location, camera or microphone; the system then asks
              // the user, per site on iPhone and per permission on Android.
              geolocationEnabled
              mediaCapturePermissionGrantType="prompt"
              onFileDownload={event => {
                downloadAndShare(event.nativeEvent.downloadUrl, {
                  withSharedCookies: !sessionId,
                }).catch(() => {
                  Alert.alert('Download failed', 'This file could not be downloaded. Try again.');
                });
              }}
              onLoadStart={event => {
                // Android also fires onLoadStart for in-page history changes
                // (SPA pushState/replaceState) with loading=false and never
                // follows up with onLoadEnd — don't show the spinner for those.
                if (event.nativeEvent.loading === false) {
                  return;
                }
                setLoading(true);
                setLoadProgress(0);
                setWebError(null);
              }}
              onLoadProgress={event => {
                setLoadProgress(event.nativeEvent.progress);
                if (event.nativeEvent.progress >= 1) {
                  setLoading(false);
                }
              }}
              onLoadEnd={event => {
                setLoading(false);
                if (isConnected) {
                  setLastSuccessfulUrl(app.id, event.nativeEvent.url || currentUrlRef.current);
                }
                if (app.savePageLocationEnabled && (app.lastScrollY ?? 0) > 0) {
                  const safeScrollY = Math.floor(Math.max(0, app.lastScrollY ?? 0));
                  webViewRef.current?.injectJavaScript(
                    `setTimeout(function(){window.scrollTo(0, ${safeScrollY});}, 120); true;`,
                  );
                }
              }}
              onNavigationStateChange={(state: WebViewNavigation) => {
                setCanGoBack(state.canGoBack);
                if (state.url) {
                  currentUrlRef.current = state.url;
                  // Stay on the notice while the refused page is showing (a 403 can
                  // arrive on an ordinary-looking Google address), clear it on leaving.
                  const stillOnGoogleSignIn = /^https?:\/\/accounts\.google\.com(\/|$)/i.test(state.url);
                  setSignInBlocked(
                    blocked => isBlockedSignInUrl(state.url) || (blocked && stillOnGoogleSignIn),
                  );
                }
                if (!state.loading) {
                  setLoading(false);
                }
              }}
              onHttpError={event => {
                setLoading(false);
                if (isBlockedSignInResponse(event.nativeEvent.url, event.nativeEvent.statusCode)) {
                  setSignInBlocked(true);
                  return;
                }
                if (shouldShowHttpErrorScreen(event.nativeEvent.statusCode)) {
                  setWebError(`HTTP error ${event.nativeEvent.statusCode}.`);
                }
              }}
              onError={event => {
                setLoading(false);
                setWebError(event.nativeEvent.description || 'Unknown browser error.');
              }}
              onShouldStartLoadWithRequest={request => routeNavigation(request.url)}
              // Pop-up windows ("Sign in with…", links that open a new tab) have nowhere
              // to go in a single-page browser, so they open in this same view.
              onOpenWindow={event => {
                const targetUrl = event.nativeEvent.targetUrl;
                if (routeNavigation(targetUrl) && isWebUrl(targetUrl)) {
                  loadInWebView(targetUrl);
                }
              }}
              onRenderProcessGone={handleWebEngineCrash}
              onContentProcessDidTerminate={handleWebEngineCrash}
            />
          ) : null}

          <LoadingBar top={topFillHeight} visible={loading} progress={loadProgress} />

          {signInBlocked ? (
            <View style={[styles.blockedOverlay, {top: topFillHeight, backgroundColor: palette.background}]}>
              <Text style={[styles.errorTitle, {color: palette.textPrimary}]}>
                Google blocked this sign-in
              </Text>
              <Text style={[styles.errorText, {color: palette.textSecondary}]}>
                Google does not allow signing in with a Google account inside apps like WebNest.
                Go back and use the site's email or password sign-in if it has one, or open the
                site in your browser.
              </Text>
              <Pressable
                style={[styles.primaryButton, {backgroundColor: palette.accent}]}
                onPress={() => {
                  haptics.tap();
                  setSignInBlocked(false);
                  if (canGoBack) {
                    webViewRef.current?.goBack();
                  } else {
                    loadInWebView(app.url);
                  }
                }}>
                <Text style={styles.primaryButtonText}>Go back</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => {
                  haptics.tap();
                  Linking.openURL(app.url).catch(() => null);
                }}>
                <Text style={[styles.secondaryButtonText, {color: palette.accent}]}>
                  Open in browser
                </Text>
              </Pressable>
            </View>
          ) : null}
        </>
      )}

      {bottomFillHeight > 0 ? (
        <View style={{height: bottomFillHeight, backgroundColor: topSafeColor}} />
      ) : null}

      {containerHeight > 0 ? (
        <EdgeHomeHandle
          minTop={floatingMinTop}
          maxTop={floatingMaxTop}
          defaultTop={floatingInitialTop}
          savedRatio={homeHandleRatio}
          onPositionChange={setHomeHandleRatio}
          dimmed={isWebScrolling}
          websiteDarkMode={browserStatusBarStyle === 'light-content'}
          onGoHome={() => navigation.navigate('Home')}
          onReload={() => {
            setWebError(null);
            lastCrashAtRef.current = 0;
            webViewRef.current?.reload();
          }}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topSafeFill: {
    width: '100%',
  },
  webview: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 22,
  },
  blockedOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  secondaryButton: {
    marginTop: 12,
    height: 44,
    paddingHorizontal: 22,
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontWeight: '700',
    fontSize: 16,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  centerTitle: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  centerSubtitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  centerDescription: {
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 20,
  },
  primaryButton: {
    borderRadius: 999,
    paddingHorizontal: 22,
    height: 50,
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
});
