import {Platform} from 'react-native';
import {keepLocalCopy, pick, types} from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import {ExportPayload} from '../types/models';
import {parseExportPayload, serializeExportPayload} from './exportPayload';

const readImportedFileContent = async (uri: string, fallbackPath?: string): Promise<string> => {
  if (fallbackPath) {
    return RNFS.readFile(fallbackPath, 'utf8');
  }

  if (uri.startsWith('file://')) {
    return RNFS.readFile(decodeURI(uri.replace('file://', '')), 'utf8');
  }

  const response = await fetch(uri);
  return response.text();
};

export const exportPayloadToJsonFile = async (payload: ExportPayload): Promise<string> => {
  // On Android, react-native-share can only hand out files from the cache folder (or
  // Download/) through its FileProvider; the app's private Documents folder is refused.
  const directory =
    Platform.OS === 'android' ? RNFS.CachesDirectoryPath : RNFS.DocumentDirectoryPath;
  const stamp = new Date().toISOString().slice(0, 10);
  const exportPath = `${directory}/webnest-backup-${stamp}.json`;
  await RNFS.writeFile(exportPath, serializeExportPayload(payload), 'utf8');

  await Share.open({
    url: `file://${exportPath}`,
    type: 'application/json',
    filename: `webnest-backup-${stamp}`,
    failOnCancel: false,
    title: 'Export WebNest data',
  });

  return exportPath;
};

export const importPayloadFromJsonFile = async (): Promise<ExportPayload> => {
  const [file] = await pick({
    presentationStyle: 'fullScreen',
    type: [types.allFiles],
  });

  // Copy it into the app's cache so it can be read as a plain file (Android gives content:// links).
  const [copy] = await keepLocalCopy({
    files: [{uri: file.uri, fileName: file.name ?? 'webnest-backup.json'}],
    destination: 'cachesDirectory',
  });

  const rawJson = await readImportedFileContent(
    file.uri,
    copy.status === 'success' ? decodeURI(copy.localUri.replace('file://', '')) : undefined,
  );

  return parseExportPayload(rawJson);
};
