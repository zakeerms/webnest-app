import {parseExportPayload, serializeExportPayload} from '../src/services/exportPayload';

describe('backup text', () => {
  const payload = {
    version: 1 as const,
    exportedAt: '2026-11-11T00:00:00.000Z',
    apps: [],
    settings: {themeMode: 'system'},
  } as any;

  it('round-trips through text', () => {
    expect(parseExportPayload(serializeExportPayload(payload))).toEqual(payload);
  });

  it('accepts pasted text with surrounding whitespace', () => {
    expect(parseExportPayload(`  \n${serializeExportPayload(payload)}\n `).version).toBe(1);
  });

  it('rejects text that is not a WebNest backup', () => {
    expect(() => parseExportPayload('hello')).toThrow();
    expect(() => parseExportPayload('{"version":2,"apps":[],"settings":{}}')).toThrow();
  });
});
