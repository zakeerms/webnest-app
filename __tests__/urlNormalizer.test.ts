import {
  ensureProtocol,
  getHostnameFromUrl,
  normalizeUrl,
  normalizeUrlForComparison,
} from '../src/utils/urlNormalizer';

describe('urlNormalizer', () => {
  it('adds https protocol when missing', () => {
    expect(ensureProtocol('example.com')).toBe('https://example.com');
  });

  it('normalizes host, removes hash and strips trailing slash in non-root path', () => {
    expect(normalizeUrl('HTTP://Example.com:80/path/#section')).toBe('http://example.com/path');
  });

  it('normalizes comparison with and without trailing slash', () => {
    expect(normalizeUrlForComparison('https://example.com/path/')).toBe('https://example.com/path');
    expect(normalizeUrlForComparison('https://example.com/path')).toBe('https://example.com/path');
  });

  it('extracts lowercase hostname', () => {
    expect(getHostnameFromUrl('https://WWW.DPWORLD.CA')).toBe('www.dpworld.ca');
  });
});
