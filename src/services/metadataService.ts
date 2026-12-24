import {
  extractIconCandidates,
  extractPageTitle,
  getOriginFromUrl,
  pickBestIcon,
} from '../utils/faviconResolver';
import {normalizeImageUri} from '../utils/imageUri';
import {buildRootFaviconUrl, normalizeUrl} from '../utils/urlNormalizer';

export interface WebMetadata {
  title: string | null;
  faviconUrl: string | null;
}

const withTimeout = async (promise: Promise<Response>, timeoutMs = 7000): Promise<Response> => {
  const timeoutPromise = new Promise<Response>((_, reject) => {
    const timeoutId = setTimeout(() => {
      clearTimeout(timeoutId);
      reject(new Error('Metadata request timeout'));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]);
};

export const fetchWebMetadata = async (url: string): Promise<WebMetadata> => {
  const normalized = normalizeUrl(url);
  if (!normalized) {
    return {title: null, faviconUrl: null};
  }

  const rootFavicon = normalizeImageUri(buildRootFaviconUrl(normalized));

  const fetchHtml = async (target: string): Promise<string> => {
    const response = await withTimeout(
      fetch(target, {
        method: 'GET',
        headers: {
          Accept: 'text/html,application/xhtml+xml',
        },
      }),
    );
    return response.text();
  };

  const origin = getOriginFromUrl(normalized);
  let title: string | null = null;
  let iconFromHtml: string | null = null;

  try {
    const body = await fetchHtml(normalized);
    title = extractPageTitle(body);
    iconFromHtml = pickBestIcon(extractIconCandidates(body), normalized);
  } catch {
    // Deep pages can fail (login walls, 404s); the site root is tried next.
  }

  // Sub-folder pages often have no icon tags of their own, so look at the site root.
  if (!iconFromHtml && origin && `${origin}/` !== normalized && origin !== normalized) {
    try {
      const rootBody = await fetchHtml(`${origin}/`);
      title = title ?? extractPageTitle(rootBody);
      iconFromHtml = pickBestIcon(extractIconCandidates(rootBody), origin);
    } catch {
      // Fall back to /favicon.ico below.
    }
  }

  const faviconUrl =
    normalizeImageUri(iconFromHtml) ??
    (origin ? `${origin}/favicon.ico` : null) ??
    rootFavicon;
  return {title, faviconUrl};
};
