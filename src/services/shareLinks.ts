const LINK_PATTERN = /https?:\/\/[^\s<>"']+/i;
const BARE_DOMAIN_PATTERN = /^(?:[a-z\d-]+\.)+[a-z]{2,}(?:\/[^\s]*)?$/i;
const TRAILING_PUNCTUATION = /[)\]}>.,;:!?'"]+$/;
const ADD_LINK_PREFIX = 'webnest://add?';

/**
 * Pulls the web link out of whatever a browser shared. Android browsers often send
 * "Page title\nhttps://link", iOS sends the link itself.
 */
export const extractSharedUrl = (text: string | null | undefined): string | null => {
  const trimmed = (text ?? '').trim();
  if (!trimmed) {
    return null;
  }

  const match = trimmed.match(LINK_PATTERN);
  if (match) {
    return match[0].replace(TRAILING_PUNCTUATION, '');
  }

  if (BARE_DOMAIN_PATTERN.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return null;
};

/** Reads the link from "webnest://add?url=<encoded link>". */
export const parseAddDeepLink = (link: string | null | undefined): string | null => {
  if (!link || !link.toLowerCase().startsWith(ADD_LINK_PREFIX)) {
    return null;
  }

  const query = link.slice(ADD_LINK_PREFIX.length);
  for (const pair of query.split('&')) {
    const [key, ...rest] = pair.split('=');
    if (key === 'url') {
      try {
        return extractSharedUrl(decodeURIComponent(rest.join('=').replace(/\+/g, ' ')));
      } catch {
        return null;
      }
    }
  }

  return null;
};
