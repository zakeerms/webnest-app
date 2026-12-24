const URI_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:/;
const HOSTLIKE_PATTERN = /^(?:[a-zA-Z\d-]+\.)+[a-zA-Z]{2,}(?::\d+)?(?:\/.*)?$/;

export const normalizeImageUri = (value: string | null | undefined): string | null => {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  if (URI_SCHEME_PATTERN.test(trimmed)) {
    return trimmed;
  }

  if (HOSTLIKE_PATTERN.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return null;
};
