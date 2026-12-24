import {extractSharedUrl, parseAddDeepLink} from '../src/services/shareLinks';

describe('extractSharedUrl', () => {
  it('reads a plain link', () => {
    expect(extractSharedUrl('https://www.mio.xyz/')).toBe('https://www.mio.xyz/');
  });

  it('finds the link inside "title + link" text that Android browsers share', () => {
    expect(extractSharedUrl('Slack-Native AI Employee - Mio\nhttps://www.mio.xyz/pricing?x=1')).toBe(
      'https://www.mio.xyz/pricing?x=1',
    );
  });

  it('drops trailing punctuation', () => {
    expect(extractSharedUrl('look at (https://ploid.com).')).toBe('https://ploid.com');
  });

  it('accepts a bare domain', () => {
    expect(extractSharedUrl('ploid.com')).toBe('https://ploid.com');
  });

  it('returns null when there is no link', () => {
    expect(extractSharedUrl('just some words')).toBeNull();
    expect(extractSharedUrl('')).toBeNull();
  });
});

describe('parseAddDeepLink', () => {
  it('reads webnest://add?url=', () => {
    expect(parseAddDeepLink(`webnest://add?url=${encodeURIComponent('https://a.com/b?c=1&d=2')}`)).toBe(
      'https://a.com/b?c=1&d=2',
    );
  });

  it('ignores other links', () => {
    expect(parseAddDeepLink('webnest://open')).toBeNull();
    expect(parseAddDeepLink('https://a.com')).toBeNull();
    expect(parseAddDeepLink(null)).toBeNull();
  });
});
