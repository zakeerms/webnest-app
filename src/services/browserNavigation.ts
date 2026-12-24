/**
 * Decides what the in-app browser does with an address: load it, hand it to another app,
 * or (for Android "intent://" links) work out which app or fallback page it means.
 * Pure functions only, so the routing can be unit tested without a WebView.
 */

/** Schemes the WebView renders itself. Everything else belongs to another app. */
const WEBVIEW_SCHEMES = new Set(['http', 'https', 'about', 'blob', 'data', 'javascript', 'file']);

const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i;

export const getUrlScheme = (url: string): string | null => {
  const match = url.trim().match(SCHEME_PATTERN);
  return match ? match[1].toLowerCase() : null;
};

export const isWebUrl = (url: string | null | undefined): url is string => {
  const scheme = url ? getUrlScheme(url) : null;
  return scheme === 'http' || scheme === 'https';
};

export interface IntentLink {
  /** The same link in its plain "scheme://…" form, which the system can open directly. */
  appUrl: string | null;
  /** Web page the site wants shown when the app is not installed. */
  fallbackUrl: string | null;
  /** Android package of the app the link is meant for. */
  packageName: string | null;
}

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Parses Chrome's "intent://host/path#Intent;scheme=x;package=y;S.browser_fallback_url=z;end"
 * format. Returns null when the address is not an intent link.
 */
export const parseIntentUrl = (url: string): IntentLink | null => {
  const trimmed = url.trim();
  if (getUrlScheme(trimmed) !== 'intent') {
    return null;
  }

  const marker = trimmed.indexOf('#Intent;');
  const target = (marker === -1 ? trimmed : trimmed.slice(0, marker)).replace(/^intent:(\/\/)?/i, '');
  const params: Record<string, string> = {};
  if (marker !== -1) {
    for (const part of trimmed.slice(marker + '#Intent;'.length).split(';')) {
      const separator = part.indexOf('=');
      if (separator > 0) {
        params[part.slice(0, separator)] = safeDecode(part.slice(separator + 1));
      }
    }
  }

  const scheme = params.scheme && /^[a-z][a-z0-9+.-]*$/i.test(params.scheme) ? params.scheme : null;
  const fallback = params['S.browser_fallback_url'];

  return {
    appUrl: scheme ? `${scheme}://${target}` : null,
    fallbackUrl: isWebUrl(fallback) ? fallback : null,
    packageName: params.package && /^[\w.]+$/.test(params.package) ? params.package : null,
  };
};

export type NavigationDecision =
  /** Let the WebView load it. */
  | {action: 'load'}
  /** Not for the WebView: open it with whichever app handles the scheme (mail, phone, maps…). */
  | {action: 'external'; url: string}
  /** Android intent link: try the app, then the fallback page, then the app's store page. */
  | {action: 'intent'; intent: IntentLink}
  /** Nothing sensible to do with it. */
  | {action: 'block'};

export const decideNavigation = (url: string | null | undefined): NavigationDecision => {
  const trimmed = (url ?? '').trim();
  if (!trimmed) {
    return {action: 'block'};
  }

  const scheme = getUrlScheme(trimmed);
  if (!scheme || WEBVIEW_SCHEMES.has(scheme)) {
    return {action: 'load'};
  }

  if (scheme === 'intent') {
    const intent = parseIntentUrl(trimmed);
    return intent ? {action: 'intent', intent} : {action: 'block'};
  }

  return {action: 'external', url: trimmed};
};

/**
 * Pages Google shows instead of its sign-in form when it refuses to sign in inside an
 * embedded WebView ("Error 403: disallowed_useragent", "This browser or app may not be
 * secure"). The block is on Google's servers, so the app can only explain it.
 */
export const isBlockedSignInUrl = (url: string | null | undefined): boolean => {
  if (!isWebUrl(url)) {
    return false;
  }

  const match = url.match(/^https?:\/\/([^/?#]+)([^?#]*)(.*)$/i);
  if (!match || match[1].toLowerCase() !== 'accounts.google.com') {
    return false;
  }

  const path = match[2].toLowerCase();
  const rest = match[3].toLowerCase();
  return (
    path.startsWith('/signin/oauth/error') ||
    path.includes('/signin/rejected') ||
    rest.includes('disallowed_useragent')
  );
};

/** True when a failed request (HTTP status) on this address means sign-in was refused. */
export const isBlockedSignInResponse = (url: string | null | undefined, statusCode: number): boolean =>
  statusCode === 403 && isWebUrl(url) && /^https?:\/\/accounts\.google\.com(\/|$)/i.test(url);

/**
 * What Android sends for an app with "Desktop site" on. It names a desktop system so
 * sites serve their computer layout, and keeps the "wv" marker so the app still says
 * honestly that it is an embedded WebView. iPhone uses WKWebView's own desktop mode.
 */
export const ANDROID_DESKTOP_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Safari/537.36';

/** Only a failing server replaces the page; a site's own "not found" page stays visible. */
export const shouldShowHttpErrorScreen = (statusCode: number): boolean => statusCode >= 500;

/** A page left in the background this long is reloaded when the user comes back to it. */
export const STALE_AFTER_MS = 30 * 60 * 1000;

export const shouldRefreshAfterAway = (awayMs: number): boolean => awayMs >= STALE_AFTER_MS;

export const buildStoreUrl = (packageName: string): string =>
  `market://details?id=${encodeURIComponent(packageName)}`;
