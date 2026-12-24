import {
  buildStoreUrl,
  decideNavigation,
  isBlockedSignInResponse,
  isBlockedSignInUrl,
  isWebUrl,
  parseIntentUrl,
} from '../src/services/browserNavigation';

describe('decideNavigation', () => {
  it('lets the WebView load web pages and its own internal schemes', () => {
    for (const url of [
      'https://example.com/a?b=1',
      'http://example.com',
      'about:blank',
      'about:srcdoc',
      'blob:https://example.com/123',
      'data:text/html,hi',
      '/relative/path',
    ]) {
      expect(decideNavigation(url)).toEqual({action: 'load'});
    }
  });

  it('hands app schemes to the system', () => {
    for (const url of [
      'mailto:a@example.com',
      'tel:+15550100',
      'sms:+15550100',
      'market://details?id=com.example',
      'geo:49.28,-123.12',
      'whatsapp://send?text=hi',
    ]) {
      expect(decideNavigation(url)).toEqual({action: 'external', url});
    }
  });

  it('blocks empty addresses', () => {
    expect(decideNavigation('')).toEqual({action: 'block'});
    expect(decideNavigation(null)).toEqual({action: 'block'});
  });

  it('parses intent links', () => {
    const decision = decideNavigation(
      'intent://maps.app.goo.gl/abc?x=1#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=https%3A%2F%2Fmaps.google.com%2F%3Fq%3D1;end',
    );
    expect(decision).toEqual({
      action: 'intent',
      intent: {
        appUrl: 'https://maps.app.goo.gl/abc?x=1',
        fallbackUrl: 'https://maps.google.com/?q=1',
        packageName: 'com.google.android.apps.maps',
      },
    });
  });
});

describe('parseIntentUrl', () => {
  it('returns null for other addresses', () => {
    expect(parseIntentUrl('https://example.com')).toBeNull();
  });

  it('handles intents with no scheme or fallback', () => {
    expect(parseIntentUrl('intent://scan/#Intent;package=com.example.app;end')).toEqual({
      appUrl: null,
      fallbackUrl: null,
      packageName: 'com.example.app',
    });
  });

  it('ignores fallbacks that are not web pages and odd package names', () => {
    expect(
      parseIntentUrl(
        'intent://x#Intent;scheme=myapp;package=bad name;S.browser_fallback_url=javascript%3Aalert(1);end',
      ),
    ).toEqual({appUrl: 'myapp://x', fallbackUrl: null, packageName: null});
  });
});

describe('blocked sign-in detection', () => {
  it('spots the pages Google shows when it refuses a WebView', () => {
    expect(
      isBlockedSignInUrl('https://accounts.google.com/signin/oauth/error?authError=abc&client_id=1'),
    ).toBe(true);
    expect(isBlockedSignInUrl('https://accounts.google.com/signin/oauth/error/v2?authError=abc')).toBe(true);
    expect(isBlockedSignInUrl('https://accounts.google.com/v3/signin/rejected?rrk=46')).toBe(true);
    expect(isBlockedSignInUrl('https://accounts.google.com/x?error=disallowed_useragent')).toBe(true);
  });

  it('leaves normal sign-in and other sites alone', () => {
    expect(isBlockedSignInUrl('https://accounts.google.com/v3/signin/identifier?continue=x')).toBe(false);
    expect(isBlockedSignInUrl('https://example.com/signin/oauth/error')).toBe(false);
    expect(isBlockedSignInUrl('mailto:a@example.com')).toBe(false);
    expect(isBlockedSignInUrl(null)).toBe(false);
  });

  it('treats a 403 from Google accounts as a refusal', () => {
    expect(isBlockedSignInResponse('https://accounts.google.com/o/oauth2/v2/auth?x=1', 403)).toBe(true);
    expect(isBlockedSignInResponse('https://accounts.google.com/o/oauth2/v2/auth?x=1', 500)).toBe(false);
    expect(isBlockedSignInResponse('https://example.com/', 403)).toBe(false);
  });
});

describe('helpers', () => {
  it('recognises web addresses', () => {
    expect(isWebUrl('https://example.com')).toBe(true);
    expect(isWebUrl('HTTP://example.com')).toBe(true);
    expect(isWebUrl('ftp://example.com')).toBe(false);
    expect(isWebUrl(undefined)).toBe(false);
  });

  it('builds a store link', () => {
    expect(buildStoreUrl('com.example.app')).toBe('market://details?id=com.example.app');
  });
});

describe('desktop site and HTTP errors', () => {
  const {ANDROID_DESKTOP_USER_AGENT, shouldShowHttpErrorScreen} = require('../src/services/browserNavigation');

  it('asks for a desktop layout while still saying it is a WebView', () => {
    expect(ANDROID_DESKTOP_USER_AGENT).toContain('X11; Linux x86_64');
    expect(ANDROID_DESKTOP_USER_AGENT).toContain('; wv)');
    expect(ANDROID_DESKTOP_USER_AGENT).not.toContain('Mobile');
  });

  it("keeps a site's own error pages and replaces only server failures", () => {
    expect(shouldShowHttpErrorScreen(404)).toBe(false);
    expect(shouldShowHttpErrorScreen(403)).toBe(false);
    expect(shouldShowHttpErrorScreen(500)).toBe(true);
    expect(shouldShowHttpErrorScreen(503)).toBe(true);
  });
});

describe('refresh after time away', () => {
  const {shouldRefreshAfterAway, STALE_AFTER_MS} = require('../src/services/browserNavigation');

  it('reloads only after a long absence', () => {
    expect(shouldRefreshAfterAway(5 * 60 * 1000)).toBe(false);
    expect(shouldRefreshAfterAway(STALE_AFTER_MS)).toBe(true);
  });
});
