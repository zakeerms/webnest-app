import {deriveNameFromUrl} from '../src/utils/nameDeriver';

describe('deriveNameFromUrl', () => {
  it('builds app name from hostname', () => {
    expect(deriveNameFromUrl('https://www.stayeasy.ai')).toBe('Stayeasy');
  });

  it('prefers root site name for multi-part hostnames', () => {
    expect(deriveNameFromUrl('https://ecms.dpworld.ca/VesselSchedule.aspx')).toBe('Dpworld');
  });

  it('drops any domain ending, not only common ones', () => {
    expect(deriveNameFromUrl('https://www.mio.xyz/')).toBe('Mio');
    expect(deriveNameFromUrl('notion.so')).toBe('Notion');
    expect(deriveNameFromUrl('bbc.co.uk')).toBe('Bbc');
    expect(deriveNameFromUrl('app.ploid.com')).toBe('Ploid');
  });

  it('falls back to default for invalid values', () => {
    expect(deriveNameFromUrl('not a real url')).toBe('Web App');
  });
});
