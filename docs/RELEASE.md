# Release Signing & Universal Links Guide

This document covers Android Play Store and iOS App Store release signing, App Links / Universal Links verification, and optional TURN relay build configuration for **Open Game Shelf** (`org.opengameshelf.app`).

---

## 1. Web Build & Capacitor Sync

```bash
npm run build
npm run mobile:sync
npm run mobile:verify
```

If you deploy the Cloudflare TURN worker (`workers/turn-worker/`), pass its HTTPS URL at build time for zero-setup Live P2P relay fallback:

```bash
VITE_OGS_TURN_URL="https://<your-turn-worker>.workers.dev" npm run build
```

---

## 2. Android Play Store Release Signing

### 2.1 Generate an Upload Keystore (one-time)

Store the keystore outside the repository (never commit `.jks`/`.keystore` files or passwords):

```bash
keytool -genkeypair \
  -v \
  -keystore ~/keys/opengameshelf-upload.jks \
  -alias opengameshelf \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

### 2.2 Configure Gradle Environment-Variable Signing

In `android/app/build.gradle`, wire `signingConfigs.release` to read signing credentials from environment variables (so CI and local builds remain secret-free):

```groovy
android {
    signingConfigs {
        release {
            def ksPath = System.getenv("OGS_KEYSTORE_FILE")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("OGS_KEYSTORE_PASSWORD")
                keyAlias System.getenv("OGS_KEY_ALIAS")
                keyPassword System.getenv("OGS_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            if (System.getenv("OGS_KEYSTORE_FILE")) {
                signingConfig signingConfigs.release
            }
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }
}
```

Build the signed Android App Bundle (`.aab`) or release APK:

```bash
export OGS_KEYSTORE_FILE="$HOME/keys/opengameshelf-upload.jks"
export OGS_KEYSTORE_PASSWORD="<keystore-password>"
export OGS_KEY_ALIAS="opengameshelf"
export OGS_KEY_PASSWORD="<key-password>"

(cd android && ./gradlew bundleRelease -Pandroid.aapt2FromMavenOverride="$ANDROID_HOME/build-tools/35.0.0/aapt2")
```

### 2.3 Verify `assetlinks.json` SHA-256 Certificate Fingerprint

Android App Links verify ownership via `https://opengameshelf.org/.well-known/assetlinks.json` (`public/.well-known/assetlinks.json`).

1. Extract the SHA-256 fingerprint from your signing keystore (or copy the **App signing key certificate** SHA-256 from Google Play Console -> **Setup -> App integrity**, if Play App Signing is enabled):

   ```bash
   keytool -list -v \
     -keystore ~/keys/opengameshelf-upload.jks \
     -alias opengameshelf | grep SHA256
   ```

   Or inspect a built APK directly:

   ```bash
   "$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --print-certs android/app/build/outputs/apk/release/app-release.apk
   ```

2. Ensure the uppercase colon-separated SHA-256 hex digest in `public/.well-known/assetlinks.json` matches the Play App Signing certificate (add both the Play App Signing fingerprint and local release fingerprint if testing sideloaded release builds).
3. After deploying the website, confirm `https://opengameshelf.org/.well-known/assetlinks.json` returns HTTP `200` with `Content-Type: application/json` and verify on a connected device:

   ```bash
   adb shell pm get-app-links org.opengameshelf.app
   ```

---

## 3. iOS App Store Release Signing & Universal Links

### 3.1 Replace `<TEAM_ID>` in `apple-app-site-association`

Edit `public/.well-known/apple-app-site-association` and replace `<TEAM_ID>` with your 10-character Apple Developer Team ID (found in Apple Developer Portal -> **Membership details**):

```json
{
  "applinks": {
    "apps": [],
    "details": [
      {
        "appID": "YOURTEAMID.org.opengameshelf.app",
        "paths": ["/", "/carjam/*", "/*"]
      }
    ]
  }
}
```

Requirements for iOS Universal Links:
- Serve `https://opengameshelf.org/.well-known/apple-app-site-association` directly with HTTP `200` and `Content-Type: application/json` (extensionless file, no HTTP redirects).
- Validate JSON syntax (`python3 -m json.tool public/.well-known/apple-app-site-association`) and Apple CDN cache via `curl -s https://app-site-association.cdn-apple.com/a/v1/opengameshelf.org`.

### 3.2 Associated Domains Entitlement & Xcode Signing

- `ios/App/App/App.entitlements` declares `com.apple.developer.associated-domains` = `["applinks:opengameshelf.org"]`.
- Enable the **Associated Domains** capability on the `org.opengameshelf.app` App ID in the Apple Developer Portal before generating distribution provisioning profiles.
- In Xcode (`ios/App/App.xcodeproj`), select your Team and Distribution signing certificate/profile for the `App` target, then archive and upload to App Store Connect:

  ```bash
  xcodebuild \
    -project ios/App/App.xcodeproj \
    -scheme App \
    -configuration Release \
    -archivePath build/OpenGameShelf.xcarchive \
    archive
  ```

  *(Note: `.github/workflows/ios-ipa.yml` builds an unsigned verification IPA with `CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`.)*
