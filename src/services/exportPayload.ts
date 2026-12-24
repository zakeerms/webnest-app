import {ExportPayload} from '../types/models';

export const WEBNEST_EXPORT_VERSION = 1;

export const serializeExportPayload = (payload: ExportPayload): string =>
  JSON.stringify(payload, null, 2);

/** Validates backup text from a file or the clipboard. Throws when it isn't a WebNest backup. */
export const parseExportPayload = (rawJson: string): ExportPayload => {
  const parsed = JSON.parse(rawJson.trim()) as Partial<ExportPayload>;

  if (
    !parsed ||
    parsed.version !== WEBNEST_EXPORT_VERSION ||
    !Array.isArray(parsed.apps) ||
    !parsed.settings
  ) {
    throw new Error('Invalid import file format');
  }

  return parsed as ExportPayload;
};
