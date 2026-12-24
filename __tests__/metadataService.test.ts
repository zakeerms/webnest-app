import {fetchWebMetadata} from '../src/services/metadataService';

describe('fetchWebMetadata on sub-folder links', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('uses the site root icon when the deep page has none', async () => {
    const calls: string[] = [];
    globalThis.fetch = jest.fn(async (target: string) => {
      calls.push(target);
      const html = target === 'https://app.example.com/'
        ? '<html><head><link rel="icon" href="assets/logo.png"></head></html>'
        : '<html><head><title>Deep page</title></head></html>';
      return {text: async () => html} as Response;
    }) as unknown as typeof fetch;

    const result = await fetchWebMetadata('app.example.com/team/projects/42');

    expect(calls).toEqual(['https://app.example.com/team/projects/42', 'https://app.example.com/']);
    expect(result.faviconUrl).toBe('https://app.example.com/assets/logo.png');
    expect(result.title).toBe('Deep page');
  });

  it('resolves the deep page icon against the site root', async () => {
    globalThis.fetch = jest.fn(async () => ({
      text: async () => '<link rel="icon" href="favicon.svg">',
    })) as unknown as typeof fetch;

    const result = await fetchWebMetadata('https://example.com/a/b/c');
    expect(result.faviconUrl).toBe('https://example.com/favicon.svg');
  });
});
