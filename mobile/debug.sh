#!/usr/bin/env bash
# Run from the checkout. Only --device SERIAL authorizes installation.
set -euo pipefail
cd "$(dirname "$0")/.."
serial=''
if (( $# )); then
  if [[ $# != 2 || $1 != --device || ! ${2-} =~ ^[[:alnum:]][[:alnum:].:_-]*$ ]]; then
    printf 'Usage: bash mobile/debug.sh [--device SERIAL]\n' >&2; exit 64
  fi
  serial=$2
fi
need() { printf '%s\n' "$1" >&2; exit 2; }
[[ -n ${ANDROID_HOME:-} && -f $ANDROID_HOME/platforms/android-36/android.jar ]] || need 'Set ANDROID_HOME to an Android SDK with platform 36.'
[[ -x ${JAVA_HOME:-}/bin/javac && -n ${JAVA_HOME:-} ]] || need 'Set JAVA_HOME to a JDK 21 installation.'
tools=$ANDROID_HOME/build-tools/35.0.0
[[ -x $tools/apksigner ]] || need 'Install Android Build Tools 35.0.0 first.'
export PATH="$JAVA_HOME/bin:$PATH"
tasks=(':app:assembleDebug')
if [[ -n $serial ]]; then
  adb=("$ANDROID_HOME/platform-tools/adb" -s "$serial")
  [[ $("${adb[@]}" get-state) == device ]] || need 'Select one authorized device using adb devices.'
  tasks+=(':app:assembleDebugAndroidTest')
fi
npm ci --ignore-scripts
npm run mobile:sync
(cd android && ./gradlew -Pandroid.builder.sdkDownload=false "${tasks[@]}")
base=android/app/build/outputs/apk
apk=$base/debug/app-debug.apk
"$tools/apksigner" verify "$apk"
printf 'Verified debug APK: %s\n' "$apk"
if [[ -n $serial ]]; then
  "${adb[@]}" install -r "$apk"
  "${adb[@]}" install -r "$base/androidTest/debug/app-debug-androidTest.apk"
  result=$("${adb[@]}" shell am instrument -w org.opengameshelf.app.test/androidx.test.runner.AndroidJUnitRunner)
  printf '%s\n' "$result"
  [[ $result == *'OK ('* ]] || need 'Device instrumentation did not pass.'
  "${adb[@]}" shell am start -W -n org.opengameshelf.app/.MainActivity
fi
