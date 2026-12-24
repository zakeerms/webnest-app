import {WebAppItem} from '../types/models';

export const resolvePreferredLaunchUrl = (app: WebAppItem, isConnected: boolean): string => {
  if (isConnected && app.savePageLocationEnabled && app.lastSuccessfulUrl) {
    return app.lastSuccessfulUrl;
  }

  if (!isConnected) {
    if (app.offlineEnabled && app.offlineUrl) {
      return app.offlineUrl;
    }

    if (app.lastSuccessfulUrl) {
      return app.lastSuccessfulUrl;
    }
  }

  return app.url;
};

export const shouldShowOfflineFallback = (
  app: WebAppItem,
  isConnected: boolean,
): boolean => {
  if (isConnected) {
    return false;
  }

  return !(app.offlineEnabled && app.offlineUrl) && !app.lastSuccessfulUrl;
};
