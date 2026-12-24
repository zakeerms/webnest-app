import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppSettings, DEFAULT_SETTINGS, STORAGE_KEYS, WebAppItem} from '../types/models';

export const readAppsFromStorage = async (): Promise<WebAppItem[]> => {
  try {
    const serialized = await AsyncStorage.getItem(STORAGE_KEYS.APPS);
    if (!serialized) {
      return [];
    }
    const parsed = JSON.parse(serialized) as WebAppItem[];
    return Array.isArray(parsed)
      ? parsed.map(app => ({
          ...app,
          trash: Boolean(app.trash),
        }))
      : [];
  } catch {
    return [];
  }
};

export const writeAppsToStorage = async (apps: WebAppItem[]): Promise<void> => {
  await AsyncStorage.setItem(STORAGE_KEYS.APPS, JSON.stringify(apps));
};

export const readSettingsFromStorage = async (): Promise<AppSettings> => {
  try {
    const serialized = await AsyncStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!serialized) {
      return DEFAULT_SETTINGS;
    }

    const parsed = JSON.parse(serialized) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export const writeSettingsToStorage = async (settings: AppSettings): Promise<void> => {
  await AsyncStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
};
