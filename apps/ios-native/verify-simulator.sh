#!/bin/bash
# Use an already booted simulator, optionally selected by UDID.
set -eu
cd "$(dirname "$0")"
sim="${1:-booted}"
if [[ "$sim" == booted ]]; then
    sim="$(xcrun simctl list devices booted | sed -nE 's/.*iPhone.*\(([A-F0-9-]+)\) \(Booted\).*/\1/p' | head -1)"
    [[ -n "$sim" ]] || { echo "Boot an iPhone simulator first" >&2; exit 1; }
fi
id=app.fitzen.nativeios
xcodebuild -quiet -project Fitzen.xcodeproj -scheme Fitzen -configuration Debug -sdk iphonesimulator \
  -destination "id=$sim" -derivedDataPath .build build
xcrun simctl install "$sim" .build/Build/Products/Debug-iphonesimulator/Fitzen.app
cache="$(xcrun simctl get_app_container "$sim" "$id" data)/Library/Caches"
mkdir -p "$cache"
gzip -dc ../android-native/app/src/androidTest/assets/replay.json.bin > "$cache/samples.json"
: > "$cache/checks.txt"
xcrun simctl launch --terminate-running-process "$sim" "$id" -checkMotion
for _ in {1..60}; do
    if [[ -s "$cache/checks.txt" ]]; then
        cat "$cache/checks.txt"
        echo
        grep -qx 'Initialized 90 exercises, matched 7 samples, 33 points, protection true' "$cache/checks.txt"
        exit
    fi
    sleep 1
done
echo "Timed out waiting for the motion checks" >&2
exit 1
