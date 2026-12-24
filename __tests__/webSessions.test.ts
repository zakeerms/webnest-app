import {NativeModules} from 'react-native';
import {
  createSessionId,
  deleteWebSessions,
  isWebSessionSupported,
  normalizeSessionId,
  prepareWebSession,
} from '../src/services/webSessions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('session ids', () => {
  it('creates distinct version-4 UUIDs', () => {
    const ids = new Set(Array.from({length: 50}, createSessionId));
    expect(ids.size).toBe(50);
    ids.forEach(id => expect(id).toMatch(UUID));
  });

  it('accepts only well-formed ids', () => {
    expect(normalizeSessionId('0F8FAD5B-D9CB-469F-A165-70867728950E')).toBe(
      '0f8fad5b-d9cb-469f-a165-70867728950e',
    );
    expect(normalizeSessionId('../../etc')).toBeNull();
    expect(normalizeSessionId('')).toBeNull();
    expect(normalizeSessionId(undefined)).toBeNull();
    expect(normalizeSessionId(42)).toBeNull();
  });
});

describe('native bridge', () => {
  afterEach(() => {
    delete NativeModules.WebNestShortcuts;
  });

  it('does nothing harmful without the native part', async () => {
    await expect(isWebSessionSupported()).resolves.toBe(false);
    await expect(prepareWebSession('0f8fad5b-d9cb-469f-a165-70867728950e')).resolves.toBeUndefined();
    await expect(deleteWebSessions(['0f8fad5b-d9cb-469f-a165-70867728950e'])).resolves.toBeUndefined();
  });

  it('passes the session, or an empty string for the shared store', async () => {
    const setNextWebSession = jest.fn().mockResolvedValue(undefined);
    NativeModules.WebNestShortcuts = {setNextWebSession};

    await prepareWebSession('0f8fad5b-d9cb-469f-a165-70867728950e');
    await prepareWebSession(null);

    expect(setNextWebSession.mock.calls).toEqual([['0f8fad5b-d9cb-469f-a165-70867728950e'], ['']]);
  });

  it('deletes only valid sessions and survives native errors', async () => {
    const deleteNative = jest.fn().mockRejectedValue(new Error('in use'));
    NativeModules.WebNestShortcuts = {
      deleteWebSessions: deleteNative,
      isWebSessionSupported: jest.fn().mockResolvedValue(true),
    };

    await expect(
      deleteWebSessions([null, 'nope', '0f8fad5b-d9cb-469f-a165-70867728950e']),
    ).resolves.toBeUndefined();
    expect(deleteNative).toHaveBeenCalledWith(['0f8fad5b-d9cb-469f-a165-70867728950e']);

    await deleteWebSessions([null, undefined]);
    expect(deleteNative).toHaveBeenCalledTimes(1);
    await expect(isWebSessionSupported()).resolves.toBe(true);
  });
});
