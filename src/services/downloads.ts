import CookieManager from '@react-native-cookies/cookies';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';

const MAX_NAME_LENGTH = 120;

/**
 * A safe file name for a download address: the last path segment, without anything that
 * could point outside the folder it is saved to. Falls back to "download".
 */
export const fileNameFromUrl = (url: string): string => {
  const path = url.split(/[?#]/)[0];
  const segment = path.slice(path.lastIndexOf('/') + 1);
  let name = segment;
  try {
    name = decodeURIComponent(segment);
  } catch {
    // Keep the raw segment.
  }

  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  if (name.length > MAX_NAME_LENGTH) {
    name = name.slice(name.length - MAX_NAME_LENGTH);
  }
  return name || 'download';
};

const cookieHeaderFor = async (url: string): Promise<string | null> => {
  try {
    const cookies = await CookieManager.get(url, true);
    const header = Object.values(cookies)
      .map(cookie => `${cookie.name}=${cookie.value}`)
      .join('; ');
    return header || null;
  } catch {
    return null;
  }
};

/**
 * iPhone only: the WebView cannot save files itself, so fetch the file (signed in as the
 * site's session, so private files work) and hand it to the share sheet, which offers
 * "Save to Files". Android downloads go through the system download manager instead.
 */
export const downloadAndShare = async (
  url: string,
  // Off for apps with their own session: the shared cookies belong to a different account.
  {withSharedCookies = true}: {withSharedCookies?: boolean} = {},
): Promise<void> => {
  const target = `${RNFS.CachesDirectoryPath}/${fileNameFromUrl(url)}`;
  const cookie = withSharedCookies ? await cookieHeaderFor(url) : null;

  const {promise} = RNFS.downloadFile({
    fromUrl: url,
    toFile: target,
    headers: cookie ? {Cookie: cookie} : undefined,
  });
  const result = await promise;
  if (result.statusCode < 200 || result.statusCode >= 300) {
    throw new Error(`Download failed (${result.statusCode}).`);
  }

  await Share.open({url: `file://${target}`, failOnCancel: false});
};
