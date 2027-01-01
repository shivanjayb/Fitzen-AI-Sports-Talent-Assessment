# Fitzen for iPhone

Open Fitzen.xcodeproj and choose the Fitzen scheme. The deployment target is iOS 17. Use an Apple silicon Mac for simulator testing. Select your development team under Signing & Capabilities to install on an iPhone. Xcode needs network access on the first build to resolve the pinned MediaPipe binary dependencies.

## Explore Demo

Choose **Explore Demo** during onboarding or from a guest Profile. Sign in from the welcome screen, guest Home, Profile or the demo banner. A signed-in account always takes precedence over the sample journal. The account badge on Home distinguishes guest and signed-in activity. Google authentication uses the registered `fitzenios://auth/callback` URL. Login requires a network connection.

Try the squat replay, pause and scrub the angle curve, then use **Next** to cycle through four sample reports. Health shows a week of simulated readings. Demo entries live in memory and disappear on exit. Live capture, account sync and HealthKit reads are disabled in this mode.

Choose **Get started** to set a first name and a weekly training goal. Both can be changed in Profile.

## Training on device

1. Choose an exercise in Train, then Start camera assessment. Set the iPhone upright and choose the front or rear camera.
2. Face the camera with your wrists and shoulders visible. Follow the two random hand prompts, returning to neutral in between. Skipping creates a practice attempt.
3. Move into the requested view. The three-second countdown restarts if tracking or the camera angle fails. Setup frames are excluded from scoring.
4. Finish the set to see the report. Sets end automatically at two minutes or 3,600 analysed frames. Backgrounding the camera discards the attempt.
5. Play the simplified joint replay or scrub its angle curve. Replays start at the first invalid rep when available. The head marker follows the torso. Each pose is centred and scaled independently, so use the report for measured heights.
6. In Reports, compare up to eight eligible attempts per movement and unit. Manual entries stay separate. Home tracks today's jump, squat, push-up and plank. Health includes readings, recovery, water, calories, protein, notes and a daily timeline.

## Architecture and limits

SwiftUI uses system Liquid Glass on iOS 26 or newer and material panels on older systems. AVFoundation sends portrait BGRA frames to one serial worker and discards late frames. The local PoseRuntime package pins the vision subset of Google's MediaPipe Tasks 1.5.0 distribution. It includes the upstream privacy manifest, which declares performance data. On-device assessment does not require a server or WebView.

Build within this repository. Xcode copies the pose model, exercise catalog, imagery and motion.js from the Android resources without modifying them. JavaScriptCore runs the same bundled scoring engine locally on 33 image and 33 world landmarks. Rebuild that shared bundle with ../android-native/engine/build.sh when the shared scoring source changes.

The app saves results and a sparse body-relative trace, without video, face coordinates or raw landmark streams. Reports use file protection and HMAC-SHA256 with a device-only Keychain key. Changed or unreadable reports are excluded. This cannot prevent deletion or guarantee verification after transferring devices. Guest records stay local. Signed-in sets and supported readings sync to Supabase. See [account and privacy notes](../../docs/native-accounts.md).

Practice, interrupted, disputed and weak-evidence attempts are excluded from comparisons. Rep sets of 15–1,200 frames with a measured frame rate get an independent filtering pass through the shared engine. Agreement cannot guarantee accuracy. Motion and gesture signals can flag genuine attempts or miss replays. They do not prove identity.

## Verification

Boot one iPhone simulator and run `./verify-simulator.sh` or pass its UDID. The debug checks initialise 90 movements, compare seven synthetic landmark sequences with Android expectations, run a bundled exercise image through a BGRA video sample buffer and the pose detector, and exercise gesture sequencing, comparison exclusions and report authentication. After verification, run `xcrun simctl launch --terminate-running-process booted app.fitzen.nativeios -previewReplay` to inspect the cached example without saving it in the journal. The verification script also checks the four sample replays and demo journal isolation. Use `-tour -tourReplay` for the demo report in debug builds. Release builds include the four processed sample reports. To refresh them after regenerating the Android samples, run `gzip -dc ../android-native/app/src/main/assets/demo.bin > Fitzen/demo.json` from this folder.

Before distribution, test both lenses in airplane mode on physical iPhones. Confirm left/right prompts, overlay alignment, lighting and tracking interruptions. Compare counts and cues with independently labelled footage for each exercise. Measure missed replays and false positives, memory, frame rate and report latency over consecutive two-minute sessions on older devices.
