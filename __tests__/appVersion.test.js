// Plain JS so it can read the native project files with Node's fs.
const {readFileSync} = require('fs');
const {join} = require('path');
const {APP_VERSION} = require('../src/config/appVersion');

describe('APP_VERSION', () => {
  it('matches the Android and iOS version numbers', () => {
    const root = join(__dirname, '..');
    const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
    expect(gradle.match(/versionName "([^"]+)"/)[1]).toBe(APP_VERSION);
    const pbxproj = readFileSync(join(root, 'ios/WebNestApp.xcodeproj/project.pbxproj'), 'utf8');
    const iosVersions = new Set(
      Array.from(pbxproj.matchAll(/MARKETING_VERSION = ([^;]+);/g), match => match[1]),
    );
    expect([...iosVersions]).toEqual([APP_VERSION]);
  });
});
