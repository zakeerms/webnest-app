import {getOriginFromUrl, resolveIconUrl} from '../src/utils/faviconResolver';

// React Native's built-in URL glues relative paths onto the whole page URL,
// so these must resolve without relying on `new URL(href, base)`.
describe('resolveIconUrl ignores sub-folder paths', () => {
  const page = 'https://portal.example.com/app/deep/page?x=1';

  it('resolves root-relative icons against the site root', () => {
    expect(resolveIconUrl('/favicon.png', page)).toBe('https://portal.example.com/favicon.png');
  });

  it('resolves bare relative icons against the site root, not the sub folder', () => {
    expect(resolveIconUrl('assets/icon.png', page)).toBe('https://portal.example.com/assets/icon.png');
    expect(resolveIconUrl('./icon.png', page)).toBe('https://portal.example.com/icon.png');
    expect(resolveIconUrl('../../icon.png', page)).toBe('https://portal.example.com/icon.png');
  });

  it('keeps absolute and protocol-relative icons', () => {
    expect(resolveIconUrl('https://cdn.x.com/i.png', page)).toBe('https://cdn.x.com/i.png');
    expect(resolveIconUrl('//cdn.x.com/i.png', page)).toBe('https://cdn.x.com/i.png');
    expect(resolveIconUrl('data:image/png;base64,AAA', page)).toBe('data:image/png;base64,AAA');
  });

  it('handles ports and urls without a scheme', () => {
    expect(resolveIconUrl('/f.ico', 'http://localhost:8080/a/b')).toBe('http://localhost:8080/f.ico');
    expect(getOriginFromUrl('example.com/sub/folder')).toBe('https://example.com');
  });
});
