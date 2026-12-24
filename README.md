# WebNest

WebNest turns your favourite websites into full-screen apps on iPhone and Android. Add a web address, and it gets a tile on your WebNest home screen. It is built with React Native and TypeScript.

[Website](https://webnest.ing) · [Report a bug or suggest an idea](../../issues)

## What it does

- Saves websites as app tiles that you can group, search and reorder
- Opens each one full screen, with no browser bars
- Adds sites from any browser's share sheet
- Puts a saved site on your phone's own home screen
- Supports light and dark mode, offline addresses, and import and export

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.11 or newer and the [React Native setup](https://reactnative.dev/docs/set-up-your-environment) for the phone you want to test on. Android works on macOS, Windows and Linux. iPhone needs a Mac with Xcode.

No API keys, accounts or `.env` file are needed.

**1. Get the code**

Fork this repo with the **Fork** button, then:

```bash
git clone https://github.com/YOUR_USERNAME/webnest-app.git
cd webnest-app
npm install
```

**2. Start it on Android** (with an emulator open or a phone plugged in)

```bash
npm run android
```

**2. Or start it on iPhone Simulator**

```bash
cd ios
bundle install
bundle exec pod install
cd ..
npm run ios
```

To use a real iPhone, open `ios/WebNestApp.xcworkspace` in Xcode. Under **Signing & Capabilities**, choose your own team and change the bundle IDs and App Group to ones you own, for the app, share extension and widget.

## Make a change

1. Create a branch:
   ```bash
   git checkout -b my-change
   ```
2. Make your change and try it on a phone or simulator.
3. Run the checks:
   ```bash
   npx tsc --noEmit
   npm run lint
   npm test
   ```
4. Commit and push:
   ```bash
   git add .
   git commit -m "Describe your change"
   git push -u origin my-change
   ```
5. Open a pull request. Say what changed and how you tested it, and add a screenshot if it changes how something looks.

Changes that are accepted may be included in a published version of WebNest.

For a big change, please open an issue first so we can agree on the idea. New here? Small fixes and clearer wording are very welcome.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/screens` | The main screens: home, browser, add/edit, settings |
| `src/components` | Shared interface pieces |
| `src/store` | Saved apps and settings |
| `src/services` | Icons, downloads, sharing, import and export |
| `src/utils` | Small helper functions |
| `src/theme` | Colours and light/dark mode |
| `__tests__` | Tests |
| `ios`, `android` | Native code, including the iPhone widget and share extension |

## Keep secrets out

Never commit passwords, API keys, signing keys or `.env` files. Releases to the App Store and Google Play are made by the maintainer, so contributors never need them.

## License

[MIT](LICENSE)
