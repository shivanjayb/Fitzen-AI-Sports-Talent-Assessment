# Fitzen Native for Android

Open this folder in Android Studio with JDK 21 and Android SDK 36. The launcher name is **Fitzen Native** and the app ID is `app.fitzen.nativeandroid`. The app targets Android 7.0 and newer. Test on a physical device before distributing it.

## Camera workflow

1. Pick a movement on Home or search all 90 in Train. Choose **Start camera assessment**. Camera access is requested on first use.
2. Face the camera and follow the randomized hand prompts, or skip them for practice. Move into the indicated front or side view. The three-second countdown starts when tracking is ready.
3. Follow live cues, then finish the set to view the report. Each set ends at two minutes or 3,600 analyzed frames, whichever comes first. Switching away from live capture discards the attempt.
4. Drag across the angle trace to review a simplified joint animation. Open Reports to compare eligible sets of the same movement and unit. The full-body check tracks the day's jump, squat, push-up and plank.

## Exploring the Android interface

- On Home, drag across the seven dates to see set counts. Swipe the exercise cards and tap the information button to turn a card over for a setup cue. Tap Start exercise to continue.
- Tap a tab or drag across the bottom bar and release over the destination. Tapping the current tab returns to the top.
- Health shows progress until a seven-day baseline exists. Tap How it works to see the calculation. The change column uses the original units. Points show how much each eligible reading adds to or subtracts from 50 before rounding.
- Scrub the daily timeline or use its arrows for entries close together. The water slider only previews an amount until Save reading is pressed.

## Local processing and storage

- The UI is Kotlin and Jetpack Compose. CameraX uses a single analysis worker with keep-only-latest backpressure. The bundled [MediaPipe Pose Landmarker Lite model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) supplies image and world landmarks.
- QuickJS evaluates a bundled copy of Fitzen's motion engine. There is no WebView or remote execution. Account sync and coach messages use the internet. Training and meal estimates work offline. Node is only needed to update the engine and reference fixtures.
- The app stores no camera images or video. The report includes a downsampled body-relative joint trace, angles, counts and evidence. Position is normalized independently per frame for display. Use the measured report values for distance and height.
- Android Keystore authenticates local report files. The app excludes records that fail verification. Manual logs are separate. These checks do not prevent deletion or establish who performed a movement.
- The gesture prompt, motion plausibility flags and frame quality checks can miss replays and can flag genuine attempts. Practice, disputed and weak results are excluded from comparisons. For rep sets of 15–1,200 frames, the app cross-checks the live result against the existing offline filter. Neither estimator is ground truth.
- Guest records stay local. Signed-in sets and supported health records sync to Supabase. Uninstalling clears local copies. See [account and privacy notes](../../docs/native-accounts.md).

## Development

Build with `./gradlew :app:assembleDebug`. The test APK is in `app/build/outputs/apk/debug/app-debug.apk`. Run `./gradlew :app:connectedDebugAndroidTest` on an emulator with a virtual camera. The camera test grants camera permission to the test app.

After installing workspace dependencies and building the engines package, run these commands from this folder.

- `sh engine/build.sh` regenerates the bundled scoring code from the shared sources.
- `node engine/fixtures.mjs` regenerates the Android test inputs from the workspace engine.
- `node engine/parity.mjs` checks the live bridge against the reference implementation for every catalog movement.

Synthetic replay agreement checks implementation consistency. It does not measure real-athlete accuracy. The existing engine tests expose errors with noise, lost frames, visibility and camera position. Validate against independently counted real sets and profile sustained performance on budget phones before using this for official results.

## Release checks still open

- Repeat the portrait curl and push jerk tests with athlete footage and independent rep labels. In the 24 fps synthetic portrait curl fixture, the live pass counts five of six reps and the second pass counts six. The Android test requires a review flag and exclusion from comparisons. The two passes can also agree on an incorrect count.
- Check front and rear camera alignment and measure frame rate, memory and time to display a report across multiple consecutive two-minute sessions on a budget phone. Include poor light, interrupted tracking and changes of camera angle.
- Test genuine and replayed attempts separately. Measure false alarms as well as missed replays before enabling any competitive use.
- The standalone build covers local workouts, reports and health logging. Online accounts, coach messaging, administration, rankings, wearable connections and video import remain outside this build.
