import {pickTileColor} from '../theme/palette';
import {WebAppItem} from '../types/models';
import {iconShapeKey, IconShape} from '../utils/iconShape';
import {normalizeImageUri} from '../utils/imageUri';
import {normalizeUrlForComparison} from '../utils/urlNormalizer';

/**
 * "webnest://open?id=<app id>&url=<encoded address>" opens one saved app directly. Home
 * screen shortcuts (Android), the WebNest widget, the Shortcuts action and the long-press
 * quick actions on the WebNest icon all use it. The address is a fallback, so a shortcut
 * still works after the Nest was restored from an export on a new install (new ids).
 */
const OPEN_LINK_PREFIX = 'webnest://open?';

export interface OpenAppLink {
  id: string | null;
  url: string | null;
}

export const buildOpenAppLink = (app: Pick<WebAppItem, 'id' | 'url'>): string =>
  `${OPEN_LINK_PREFIX}id=${encodeURIComponent(app.id)}&url=${encodeURIComponent(app.url)}`;

const decode = (value: string): string | null => {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' ')).trim() || null;
  } catch {
    return null;
  }
};

export const parseOpenAppLink = (link: string | null | undefined): OpenAppLink | null => {
  if (!link || !link.toLowerCase().startsWith(OPEN_LINK_PREFIX)) {
    return null;
  }

  const result: OpenAppLink = {id: null, url: null};
  for (const pair of link.slice(OPEN_LINK_PREFIX.length).split('&')) {
    const [key, ...rest] = pair.split('=');
    if (key === 'id' || key === 'url') {
      result[key] = decode(rest.join('='));
    }
  }

  return result.id || result.url ? result : null;
};

/**
 * Finds the app a link points to: by id first, then by address. A match in Trash is still
 * returned (so the caller can offer to restore it) but an active app always wins.
 */
export const findAppForLink = (
  apps: WebAppItem[],
  link: OpenAppLink,
): WebAppItem | undefined => {
  const byId = link.id ? apps.find(app => app.id === link.id) : undefined;
  if (byId && !byId.trash) {
    return byId;
  }

  const target = link.url ? normalizeUrlForComparison(link.url) : '';
  const byUrl = target
    ? apps.filter(app => normalizeUrlForComparison(app.url) === target)
    : [];

  return byUrl.find(app => !app.trash) ?? byId ?? byUrl[0];
};

export const QUICK_ACTION_COUNT = 4;

/** The most-opened apps (ties: most recently opened, then Nest order) for quick actions. */
export const pickQuickActionApps = (
  apps: WebAppItem[],
  launchCounts: Record<string, number>,
  recentAppIds: string[],
  count = QUICK_ACTION_COUNT,
): WebAppItem[] => {
  const recentRank = (id: string) => {
    const index = recentAppIds.indexOf(id);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };

  return apps
    .filter(app => !app.trash)
    .sort(
      (a, b) =>
        (launchCounts[b.id] ?? 0) - (launchCounts[a.id] ?? 0) ||
        recentRank(a.id) - recentRank(b.id) ||
        a.orderIndex - b.orderIndex,
    )
    .slice(0, count);
};

/**
 * What the native side needs to draw an app's shortcut icon the way its tile looks in the
 * Nest: the icon (filling the tile, or padded on white), or the coloured letter tile.
 */
export interface ShortcutApp {
  id: string;
  name: string;
  link: string;
  iconUri: string | null;
  iconShape: IconShape;
  letter: string;
  tileColor: string;
  letterColor: string;
  trash: boolean;
}

export const buildShortcutApp = (
  app: WebAppItem,
  iconShapes: Record<string, IconShape>,
): ShortcutApp => {
  const iconUri = normalizeImageUri(app.faviconUrl);
  const {bg, ink} = pickTileColor(app.name);
  return {
    id: app.id,
    name: app.name,
    link: buildOpenAppLink(app),
    iconUri,
    // Unknown shapes are drawn padded, the same safe default as SiteIcon.
    iconShape: (iconUri && iconShapes[iconShapeKey(iconUri)]) || 'padded',
    letter: app.name.trim().charAt(0).toUpperCase() || 'W',
    tileColor: bg,
    letterColor: ink,
    trash: app.trash,
  };
};
