# Fitzen for iPhone

Open Fitzen.xcodeproj in Xcode and choose Fitzen on an iOS 17 or newer iPhone simulator. For a physical device, choose your development team under Signing & Capabilities. A signed distribution build has not been produced.

This native SwiftUI app runs without a server, WebView or Android installation. Build from within the repository. Xcode copies the catalog, photos and scoring bundle from the existing Android resource directory without modifying those files. The scoring bundle is the shared engine built by ../android-native/engine/build.sh. JavaScriptCore runs it inside the app.

## Verification

Boot an iPhone simulator, then run `./verify-simulator.sh` with its optional device UDID. The debug launch checks catalog initialization and compares seven synthetic landmark sequences with the shared reference values. These checks bypass Vision and do not establish camera accuracy. Sample data stays in simulator cache and is excluded from release builds.

## Current limitations

- Live practice uses the front camera in portrait and Apple's Vision 2D pose detector. Seventeen joint positions map to the shared engine, with zero visibility for missing landmarks. There is no depth or world-space view check. Movement types requiring feet, hand detail, multiple planes or precise jump timing need validation. The app labels all camera results as unverified practice.
- A physical iPhone is required to validate camera geometry, rep accuracy and sustained performance. No gesture challenge, signed comparison results or interactive replay yet.
- Health readings, meal calories and training summaries stay in the app's local journal. The first version does not include account sync, coaching chat, admin, competitions or wearable integrations.
