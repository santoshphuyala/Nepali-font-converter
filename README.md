# Nepali Font Converter

Converts Preeti, Kantipur, Fantasy Himali, Himalb, Sagarmatha and Kanchan text to Unicode and back,
including Word, Excel, PowerPoint and text files. Everything runs on your device; nothing is uploaded.

Nepali fonts differ a lot in size, so a saved file gets text sizes and line spacing to suit its new font (Preeti
14 pt becomes Mangal 10 pt, for example) and lines and pages stay about where they were. Untick **Keep layout**
to keep the original point sizes.

- **Web:** https://santoshphuyala.github.io/Nepali-font-converter/
- **Android (APK) and Windows (setup.exe):** download from [`distribution/`](distribution/), which holds the
  latest build of `main`.

Installing: Android asks you to allow installing apps from your browser or file manager. The Windows
installer is not code-signed, so SmartScreen may warn; choose **More info → Run anyway**.
An APK whose name ends in `-test` is signed with a temporary key: uninstall an older copy before installing it.

## Development

Needs Node.js 24; `.nvmrc` pins the version used by local version managers and CI.

```sh
npm ci
npm test                 # conversion checks and app-shell tests
npm run android          # build the web app and copy it into android/ (then open in Android Studio)
npm run desktop          # run the Windows app (needs Rust)
npm run desktop:build    # build the Windows installer (on Windows)
```

`index.html` is the whole app. `android/` is the [Capacitor](https://capacitorjs.com) project and
`src-tauri/` the [Tauri](https://tauri.app) project; each adds a native "Save as" dialog.

## Builds

The [Build apps](https://github.com/santoshphuyala/Nepali-font-converter/actions/workflows/build.yml) workflow runs the
tests on every push and pull request. Every merge into `main` also builds the APK and setup.exe and replaces the
files in `distribution/`, with no approval step. To build another branch without changing those downloads, press
**Run workflow** on that page. The generic **Build & Sign** workflow is available for manual universal builds, but
does not run on pushes or tags, so it cannot race the project build or publish a duplicate release.

## Signing the Android app (do this before sharing the APK)

Without your own key the workflow signs the APK with a temporary one (the file name ends in `-test`).
That key changes on every build, so a new version cannot be installed over an old one. Create your own
key once and keep it safe: losing it has the same effect.

```sh
keytool -genkeypair -v -keystore release.keystore -alias nepali -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 release.keystore      # macOS: base64 -i release.keystore
```

Then add these under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | output of the `base64` command |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | `nepali` |
| `ANDROID_KEY_PASSWORD` | the keystore password again |

## Releasing

1. Change the version in `package.json` and in the footer of `index.html`, then run `npm install`.
2. Merge to `main`.
3. Push a matching tag: `git tag v4.1.0 && git push origin v4.1.0`. The workflow builds both apps and
   publishes the release.
