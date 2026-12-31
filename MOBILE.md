# Native packaging

Open Game Shelf uses Capacitor 8.7.2 for Android and iOS. Both projects use `org.opengameshelf.app` and load the same local production `dist/`; there is no remote WebView server, account requirement, or embedded signing credential.

## Build and sync the web bundle

From the repository root with Node.js 22 or newer:

```sh
npm ci
npm run mobile:sync
```

This builds the web app, syncs both projects, and checks the native application IDs and the bundled files against `dist/` byte for byte. It works on Linux without the native SDKs. After a separate `npx cap sync`, rerun just the bundle check with `npm run mobile:verify`. Repeat the sync after changing web code; copied assets and local build outputs are intentionally ignored. Asset verification is not an Android or iOS compilation or a device test.

## Android debug APK

On a configured development machine, from a disposable checkout (the script runs `npm ci`), use `bash mobile/debug.sh` to sync, build and verify the APK signature. To also install the debug app and its test package, run `bash mobile/debug.sh --device SERIAL` with one authorized serial from `adb devices`. This runs the package-ID instrumentation test and opens the app; it is not automated gameplay verification. A different debug signing key may prevent updates. Do not uninstall a prior copy without first preserving any needed local data.

On the phone, start a local four-player High Five match, hold two dice and force-close. Reopen offline and confirm the dice and holds resume. Check touch controls, portrait/landscape rotation, Car Jam, and a private Veil Run handoff. Verify live play with two devices on the same LAN. Record device, OS, commit and failures. Use browser profiles for message games; Tide Vault cannot receive a reply into a native WebView yet.


Use an installed Android SDK with Android 16 (API 36) and SDK Build Tools 35.0.0, and a JDK 21. For terminal builds, set `JAVA_HOME` and `ANDROID_HOME` to the installed paths. Install any missing SDK components and review their licenses yourself in Android Studio's SDK Manager first; the commands below do not accept licenses. The app's minimum platform is Android 7 (API 24); use a current Android System WebView for the game's browser APIs.

```sh
npm run mobile:sync
cd android
./gradlew :app:assembleDebug -Pandroid.builder.sdkDownload=false
```

On Windows use `gradlew.bat` instead of `./gradlew`. The APK should be at `android/app/build/outputs/apk/debug/app-debug.apk` (from the repository root). With an emulator or a device you own ready, use `adb install -r android/app/build/outputs/apk/debug/app-debug.apk` from the root. This is a debug build, not a Play Store release.

## iOS

Use macOS with Xcode 26 or newer and an installed iOS Simulator runtime. The project uses Swift Package Manager and targets iOS 15 or newer. From the repository root:

```sh
npm run mobile:sync
npx cap open ios
```

In Xcode, choose the `App` scheme and an iOS Simulator, then run. For a physical device, configure your own signing team; no team or provisioning profile is included. To compile for a generic simulator without signing:

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ios/DerivedData CODE_SIGNING_ALLOWED=NO build
```

## Device acceptance

Start the installed app in airplane mode and open the shelf and a local game. Test persistence by quitting and reopening; test camera permissions with QR scanning on a physical device, and verify share/import and live play separately where networking is needed. This wrapper does not register universal links or Android App Links. A URL with the WebView's local origin is not a shareable public app URL. Device permissions, shared links, printing, and WebRTC should not be treated as verified by the asset check.

The native projects have been synced and checked on Linux. This host did not have a user-authorized Android SDK/JDK available or Xcode, so neither an APK nor an iOS binary was produced here.

## Deep links (Universal Links & Android App Links)

`src/platform.ts` already includes `initNativeLinks()` to handle incoming `https://opengameshelf.org/...#...` links inside Capacitor when the `@capacitor/app` plugin is present. To enable OS-level deep linking for release builds:

1. **iOS Universal Links**: Publish `public/.well-known/apple-app-site-association` (with `Content-Type: application/json`) referencing your `<TEAM_ID>.org.opengameshelf.app` and enable Associated Domains (`applinks:opengameshelf.org`) in Xcode.
2. **Android App Links**: Publish `public/.well-known/assetlinks.json` referencing package `org.opengameshelf.app` and your release signing key's SHA-256 fingerprint, then add `android:autoVerify="true"` intent filters for `https://opengameshelf.org` in `android/app/src/main/AndroidManifest.xml`.
