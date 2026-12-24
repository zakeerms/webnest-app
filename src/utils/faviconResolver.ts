export interface LinkIconCandidate {
  href: string;
  rel: string;
  sizes?: string;
}

const ATTRIBUTE_PATTERN = /([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;

const parseAttributes = (tag: string): Record<string, string> => {
  const attributes: Record<string, string> = {};
  ATTRIBUTE_PATTERN.lastIndex = 0;
  let match = ATTRIBUTE_PATTERN.exec(tag);

  while (match) {
    const key = match[1].toLowerCase();
    const value = (match[2] ?? match[3] ?? match[4] ?? '').trim();
    attributes[key] = value;
    match = ATTRIBUTE_PATTERN.exec(tag);
  }

  return attributes;
};

export const extractPageTitle = (html: string): string | null => {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1]?.trim() || null;
};

export const extractIconCandidates = (html: string): LinkIconCandidate[] => {
  const candidates: LinkIconCandidate[] = [];
  const links = html.match(/<link\b[^>]*>/gi) ?? [];

  for (const linkTag of links) {
    const attrs = parseAttributes(linkTag);
    const rel = attrs.rel?.toLowerCase() ?? '';
    const href = attrs.href;

    if (!href || !rel.includes('icon')) {
      continue;
    }

    candidates.push({
      href,
      rel,
      sizes: attrs.sizes,
    });
  }

  return candidates;
};

const ORIGIN_PATTERN = /^([a-zA-Z][a-zA-Z\d+.-]*:)\/\/([^/?#]+)/;
const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:/;

/** "https://site.com:8080/a/b?x" -> "https://site.com:8080". Adds https:// when missing. */
export const getOriginFromUrl = (url: string): string | null => {
  const trimmed = url.trim();
  const withScheme = SCHEME_PATTERN.test(trimmed) ? trimmed : `https://${trimmed}`;
  const match = withScheme.match(ORIGIN_PATTERN);
  return match ? `${match[1].toLowerCase()}//${match[2].toLowerCase()}` : null;
};

/**
 * Turns an icon href into a full URL. Relative icons are always resolved against the
 * site root, never the page's sub folder: single-page apps serve the same HTML on every
 * path, so "favicon.ico" on /app/page really lives at /favicon.ico. This deliberately
 * avoids `new URL(href, base)`, which in React Native just appends href to the full page URL.
 */
export const resolveIconUrl = (href: string, baseUrl: string): string | null => {
  const trimmed = href.trim();
  if (!trimmed) {
    return null;
  }

  const origin = getOriginFromUrl(baseUrl);
  if (trimmed.startsWith('//')) {
    const protocol = origin ? origin.split('//')[0] : 'https:';
    return `${protocol}${trimmed}`;
  }

  if (SCHEME_PATTERN.test(trimmed)) {
    return trimmed;
  }

  if (!origin) {
    return null;
  }

  const path = trimmed.replace(/^(?:\.{1,2}\/)+/, '').replace(/^\/+/, '');
  return `${origin}/${path}`;
};

const parseSizeScore = (sizes?: string): number => {
  if (!sizes) {
    return 0;
  }

  const normalized = sizes.trim().toLowerCase();
  if (normalized === 'any') {
    return 48;
  }

  const tokens = normalized.split(/\s+/);
  let maxArea = 0;

  for (const token of tokens) {
    const match = token.match(/^(\d+)x(\d+)$/);
    if (!match) {
      continue;
    }

    const width = Number(match[1]);
    const height = Number(match[2]);
    const area = width * height;
    if (area > maxArea) {
      maxArea = area;
    }
  }

  if (!maxArea) {
    return 0;
  }

  const maxSide = Math.sqrt(maxArea);
  return Math.min(Math.round(maxSide), 256);
};

const scoreIconCandidate = (candidate: LinkIconCandidate): number => {
  const rel = candidate.rel.toLowerCase();
  const href = candidate.href.toLowerCase();
  const relTokens = rel.split(/\s+/);

  let score = 0;

  if (rel.includes('apple-touch-icon')) {
    score += 500;
  }

  if (relTokens.includes('icon')) {
    score += 220;
  } else if (rel.includes('icon')) {
    score += 170;
  }

  if (rel.includes('mask-icon')) {
    score += 120;
  }

  if (rel.includes('shortcut')) {
    score += 20;
  }

  score += parseSizeScore(candidate.sizes);

  if (href.endsWith('.svg')) {
    score += 90;
  } else if (href.endsWith('.png')) {
    score += 70;
  } else if (href.endsWith('.webp')) {
    score += 50;
  } else if (href.endsWith('.jpg') || href.endsWith('.jpeg')) {
    score += 25;
  } else if (href.endsWith('.ico')) {
    score -= 25;
  }

  if (href.includes('favicon.ico')) {
    score -= 20;
  }

  return score;
};

export const pickBestIcon = (
  iconCandidates: LinkIconCandidate[],
  baseUrl: string,
): string | null => {
  const rankedIcons = iconCandidates
    .map((candidate, index) => ({
      candidate,
      index,
      score: scoreIconCandidate(candidate),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);

  for (const ranked of rankedIcons) {
    const resolved = resolveIconUrl(ranked.candidate.href, baseUrl);
    if (resolved) {
      return resolved;
    }
  }

  return null;
};
