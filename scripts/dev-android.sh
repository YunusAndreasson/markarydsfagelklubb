#!/usr/bin/env bash
#
# Android dev flow (Expo agent CLI): boots the emulator, builds the dev
# client, installs it, wires up `adb reverse`, and starts Metro.
#
# Two machine-specific fixes are baked in:
#   1. JDK is pinned to 17. The `java` on PATH is newer (26) and breaks AGP.
#   2. Select an AVD by name only when no device is already connected.
set -euo pipefail

# 1. Pin JDK 17 for the Gradle/AGP build.
java_is_17() { [ -n "${1:-}" ] && [ -x "$1/bin/java" ] && "$1/bin/java" -version 2>&1 | grep -q 'version "17'; }
if ! java_is_17 "${JAVA_HOME:-}"; then
  for cand in \
    /usr/lib/jvm/java-17-openjdk \
    /usr/lib/jvm/java-17-openjdk-amd64 \
    /usr/lib/jvm/temurin-17-jdk \
    "${HOME}/.sdkman/candidates/java/17"*; do
    if java_is_17 "$cand"; then export JAVA_HOME="$cand"; break; fi
  done
fi
if ! java_is_17 "${JAVA_HOME:-}"; then
  echo "error: JDK 17 not found. Install it or set JAVA_HOME to a JDK 17 path." >&2
  exit 1
fi
echo "▸ JAVA_HOME=${JAVA_HOME}"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
ADB="${SDK}/platform-tools/adb"
EMULATOR="${SDK}/emulator/emulator"

# 2. Bind a device by serial. The agent CLI no longer boots an AVD by name
#    ("No device uniquely matches"), and with nothing named it re-binds the last
#    device it used. A windowed emulator dies here (no Qt platform plugin), so
#    an AVD is booted headless with the software renderer (`-gpu host` cannot
#    start its renderer without a window) and a gRPC port for Argent's gestures.
serial="$("$ADB" devices | awk 'NR>1 && $2=="device"{print $1; exit}')"
if [ -n "$serial" ]; then
  echo "▸ using already-connected device: ${serial}"
else
  avd="${MAFK_AVD:-$("$EMULATOR" -list-avds | head -n1)}"
  if [ -z "$avd" ]; then
    echo "error: no running device and no AVD to boot. Create one with avdmanager / Android Studio." >&2
    exit 1
  fi
  echo "▸ no device connected — booting AVD headless: ${avd}"
  setsid "$EMULATOR" -avd "$avd" -port 5554 -grpc 8554 -grpc-use-token -no-window -no-audio \
    -gpu swiftshader_indirect -no-snapshot-save >"${TMPDIR:-/tmp}/mafk-emulator.log" 2>&1 &
  serial=emulator-5554
  "$ADB" -s "$serial" wait-for-device
  until [ "$("$ADB" -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do sleep 2; done
  echo "▸ booted ${serial} (stop it with: adb -s ${serial} emu kill)"
fi

# 3. Hand off to Expo.
exec npx @expo/agent-cli dev --android --device "$serial" "$@"
