import {
  extractIconCandidates,
  extractPageTitle,
  pickBestIcon,
} from '../src/utils/faviconResolver';

describe('faviconResolver', () => {
  const html = `
    <html>
      <head>
        <title>DP World Portal</title>
        <link rel="icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" href="/apple-touch.png" />
      </head>
    </html>
  `;

  it('extracts page title', () => {
    expect(extractPageTitle(html)).toBe('DP World Portal');
  });

  it('collects icon candidates from link tags', () => {
    const icons = extractIconCandidates(html);
    expect(icons).toHaveLength(2);
    expect(icons[0].href).toBe('/favicon.ico');
  });

  it('picks apple touch icon first when present', () => {
    const icons = extractIconCandidates(html);
    const best = pickBestIcon(icons, 'https://portal.dpworld.ca');
    expect(best).toBe('https://portal.dpworld.ca/apple-touch.png');
  });

  it('prefers larger declared icon over favicon.ico', () => {
    const source = `
      <html>
        <head>
          <link rel="icon" href="/favicon.ico" />
          <link rel="icon" sizes="512x512" href="/android-chrome-512x512.png" />
        </head>
      </html>
    `;

    const icons = extractIconCandidates(source);
    const best = pickBestIcon(icons, 'https://example.com');
    expect(best).toBe('https://example.com/android-chrome-512x512.png');
  });
});
