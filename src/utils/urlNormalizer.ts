const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//;
const MULTIPART_TLDS = new Set(['co', 'com', 'net', 'org', 'gov', 'edu']);

export const ensureProtocol = (input: string): string => {
  const trimmed = input.trim();
  if (!trimmed) {
    return '';
  }

  if (SCHEME_PATTERN.test(trimmed)) {
    return trimmed;
  }

  return `https://${trimmed}`;
};

export const normalizeUrl = (input: string): string => {
  const candidate = ensureProtocol(input);
  if (!candidate) {
    return '';
  }

  const parsed = new URL(candidate);
  const protocol = parsed.protocol.toLowerCase();
  const username = parsed.username;
  const password = parsed.password;
  const authPrefix = username
    ? `${username}${password ? `:${password}` : ''}@`
    : '';
  const hostname = parsed.hostname.toLowerCase();

  const isDefaultPort =
    (protocol === 'https:' && parsed.port === '443') ||
    (protocol === 'http:' && parsed.port === '80');
  const portSuffix = parsed.port && !isDefaultPort ? `:${parsed.port}` : '';

  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  const search = parsed.search || '';

  return `${protocol}//${authPrefix}${hostname}${portSuffix}${pathname}${search}`;
};

export const normalizeUrlForComparison = (input: string): string => {
  const normalized = normalizeUrl(input);
  if (!normalized) {
    return '';
  }

  return normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
};

export const getHostnameFromUrl = (input: string): string => {
  try {
    return new URL(ensureProtocol(input)).hostname.toLowerCase();
  } catch {
    return '';
  }
};

export const getBaseDomainHost = (input: string): string => {
  const hostname = getHostnameFromUrl(input).replace(/^www\./i, '');
  if (!hostname) {
    return '';
  }

  const segments = hostname.split('.').filter(Boolean);
  if (segments.length <= 2) {
    return hostname;
  }

  const last = segments[segments.length - 1];
  const secondLast = segments[segments.length - 2];
  const hasCountryTld = last.length === 2;
  const useThreePartDomain =
    hasCountryTld &&
    segments.length >= 3 &&
    MULTIPART_TLDS.has(secondLast.toLowerCase());

  return useThreePartDomain
    ? segments.slice(-3).join('.')
    : segments.slice(-2).join('.');
};

export const buildRootFaviconUrl = (input: string): string => {
  try {
    const parsed = new URL(ensureProtocol(input));
    const baseDomain = getBaseDomainHost(input);
    if (!baseDomain) {
      return '';
    }
    return `${parsed.protocol}//${baseDomain}/favicon.ico`;
  } catch {
    return '';
  }
};
