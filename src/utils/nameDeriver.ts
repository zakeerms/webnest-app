import {ensureProtocol} from './urlNormalizer';

const COMMON_TLDS = new Set([
  'com',
  'ai',
  'io',
  'ca',
  'net',
  'org',
  'app',
  'dev',
  'co',
  'us',
  'me',
  'info',
  'gov',
  'edu',
  'ac',
]);

const toTitleCase = (value: string): string =>
  value
    .split(/\s+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');

export const deriveNameFromUrl = (input: string): string => {
  try {
    const hostname = new URL(ensureProtocol(input)).hostname
      .replace(/^www\./i, '')
      .toLowerCase();

    const parts = hostname.split('.').filter(Boolean);
    if (!parts.length) {
      return 'Web App';
    }

    // Drop the domain ending (any TLD: .com, .xyz, .so…) and a second-level one such as
    // .co.uk or .com.au, leaving the site's own name as the last remaining part.
    let trimmed = parts.length > 1 ? parts.slice(0, -1) : [...parts];
    const tld = parts[parts.length - 1];
    if (trimmed.length > 1 && tld.length === 2 && COMMON_TLDS.has(trimmed[trimmed.length - 1])) {
      trimmed = trimmed.slice(0, -1);
    }

    const core = trimmed[trimmed.length - 1] ?? parts[0];
    const cleaned = core.replace(/[-_]+/g, ' ').replace(/\d+/g, ' ').trim();

    if (!cleaned) {
      return 'Web App';
    }

    return toTitleCase(cleaned);
  } catch {
    return 'Web App';
  }
};
