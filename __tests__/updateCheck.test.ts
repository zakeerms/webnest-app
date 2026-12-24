import {SNOOZE_MS, compareVersions, shouldOfferUpdate} from '../src/services/updateCheck';

describe('update prompt', () => {
  it('compares versions numerically', () => {
    expect(compareVersions('2.1', '2.0')).toBe(1);
    expect(compareVersions('2.10', '2.9')).toBe(1);
    expect(compareVersions('2.0', '2.0.0')).toBe(0);
    expect(compareVersions('1.9.9', '2.0')).toBe(-1);
  });

  it('offers only newer versions, and respects "Not now" for a few days', () => {
    const release = {version: '2.1', storeUrl: 'x', releaseNotes: null};
    const now = 1_000_000_000_000;
    expect(shouldOfferUpdate(release, '2.1', null, now)).toBe(false);
    expect(shouldOfferUpdate(release, '2.0', null, now)).toBe(true);
    expect(shouldOfferUpdate(null, '2.0', null, now)).toBe(false);
    expect(shouldOfferUpdate(release, '2.0', {version: '2.1', at: now - 1000}, now)).toBe(false);
    expect(shouldOfferUpdate(release, '2.0', {version: '2.1', at: now - SNOOZE_MS - 1}, now)).toBe(true);
    expect(shouldOfferUpdate(release, '2.0', {version: '2.0.5', at: now}, now)).toBe(true);
  });
});
