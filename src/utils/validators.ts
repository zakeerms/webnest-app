import {ensureProtocol, normalizeUrl} from './urlNormalizer';

export interface AddEditValidationErrors {
  url?: string;
  name?: string;
  offlineUrl?: string;
}

const isHttpProtocol = (protocol: string): boolean => protocol === 'https:' || protocol === 'http:';

export const isValidWebUrl = (input: string): boolean => {
  try {
    const parsed = new URL(ensureProtocol(input));
    return isHttpProtocol(parsed.protocol) && Boolean(parsed.hostname);
  } catch {
    return false;
  }
};

export const validateAddEditInputs = (params: {
  url: string;
  name: string;
  offlineEnabled: boolean;
  offlineUrl: string;
}): AddEditValidationErrors => {
  const errors: AddEditValidationErrors = {};

  if (!params.url.trim()) {
    errors.url = 'URL is required.';
  } else if (!isValidWebUrl(params.url)) {
    errors.url = 'Enter a valid website URL.';
  }

  if (params.name.trim().length > 40) {
    errors.name = 'Name must be 40 characters or fewer.';
  }

  if (params.offlineEnabled && params.offlineUrl.trim()) {
    if (!isValidWebUrl(params.offlineUrl)) {
      errors.offlineUrl = 'Offline URL must be a valid URL.';
    }
  }

  return errors;
};

export const normalizeValidatedUrl = (input: string): string => normalizeUrl(input.trim());
