jest.mock('@react-native-cookies/cookies', () => ({get: jest.fn()}));
jest.mock('react-native-fs', () => ({CachesDirectoryPath: '/cache', downloadFile: jest.fn()}));
jest.mock('react-native-share', () => ({open: jest.fn()}));

import CookieManager from '@react-native-cookies/cookies';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import {downloadAndShare, fileNameFromUrl} from '../src/services/downloads';

describe('fileNameFromUrl', () => {
  it('uses the last path segment', () => {
    expect(fileNameFromUrl('https://example.com/files/report.pdf?token=1#x')).toBe('report.pdf');
    expect(fileNameFromUrl('https://example.com/a/My%20File.csv')).toBe('My File.csv');
  });

  it('falls back when there is no usable name', () => {
    expect(fileNameFromUrl('https://example.com/')).toBe('download');
    expect(fileNameFromUrl('https://example.com/files/')).toBe('download');
  });

  it('cannot escape the folder', () => {
    expect(fileNameFromUrl('https://example.com/..%2F..%2Fsecret.txt')).toBe('_.._secret.txt');
    expect(fileNameFromUrl('https://example.com/.hidden')).toBe('hidden');
  });
});

describe('downloadAndShare', () => {
  beforeEach(() => jest.clearAllMocks());

  it('downloads with the site cookies and opens the share sheet', async () => {
    (CookieManager.get as jest.Mock).mockResolvedValue({
      sid: {name: 'sid', value: 'abc'},
      t: {name: 't', value: '1'},
    });
    (RNFS.downloadFile as jest.Mock).mockReturnValue({promise: Promise.resolve({statusCode: 200})});

    await downloadAndShare('https://example.com/files/report.pdf');

    expect(RNFS.downloadFile).toHaveBeenCalledWith({
      fromUrl: 'https://example.com/files/report.pdf',
      toFile: '/cache/report.pdf',
      headers: {Cookie: 'sid=abc; t=1'},
    });
    expect(Share.open).toHaveBeenCalledWith({url: 'file:///cache/report.pdf', failOnCancel: false});
  });

  it('fails without sharing when the server refuses', async () => {
    (CookieManager.get as jest.Mock).mockRejectedValue(new Error('no cookies'));
    (RNFS.downloadFile as jest.Mock).mockReturnValue({promise: Promise.resolve({statusCode: 403})});

    await expect(downloadAndShare('https://example.com/a.zip')).rejects.toThrow('403');
    expect(Share.open).not.toHaveBeenCalled();
  });
});
