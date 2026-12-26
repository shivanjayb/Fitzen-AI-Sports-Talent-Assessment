<div align="center">

# FITZEN

**See how you move.**

Three squats. Two on target. Watch how FITZEN uses your phone camera to spot the difference.

**Watch the 60-second Android demo with sound**

</div>

https://github.com/user-attachments/assets/93470d47-2685-49c5-8219-6d039832c3d0

<div align="center">

[Open video](https://github.com/user-attachments/assets/93470d47-2685-49c5-8219-6d039832c3d0) · [Download 1080p MP4](https://github.com/shivanjayb/Fitzen-AI-Sports-Talent-Assessment/releases/download/android-v6.2.0/FITZEN-Android-Demo.mp4) · [Transcript and captions](docs/android-demo.md)

*The demo uses sample data. The AI review and international coaching screens at 0:40 are design previews.*

### [Download the Android APK · 6.2.0](https://github.com/shivanjayb/Fitzen-AI-Sports-Talent-Assessment/releases/download/android-v6.2.0/FITZEN-6.2.0-Portfolio.apk)

[Open the web app](https://fitzen-ai.vercel.app/home) · [Release notes](https://github.com/shivanjayb/Fitzen-AI-Sports-Talent-Assessment/releases/tag/android-v6.2.0) · [Android source](apps/android-native) · [iOS source](apps/ios-native)

<img src="docs/images/android-6.2/welcome.png" width="30%" alt="FITZEN welcome screen with Explore Demo" /> &nbsp; <img src="docs/images/android-6.2/home.png" width="30%" alt="Weekly activity, squat replay and sample watch vitals" /> &nbsp; <img src="docs/images/android-6.2/replay.png" width="30%" alt="Squat report with an animated skeleton and knee angle timeline" />

*Android 6.2 · Onboarding, weekly activity and motion replay with sample data*

</div>

## Try it in one minute

1. Open **Explore Demo** on the welcome screen or **Demo** on Home. Explore a week of sample activity offline without signing in or granting camera access.
2. Tap **Motion replay**. The squat report shows three completed reps but only two at target. Pause and drag across the curve to see how the knee angle changes through each rep.
3. Tap **Next replay** to compare four sample movements. Visit **Health** to explore meals, sleep and recovery. **Exit demo** discards your changes and returns to your own data.

> **Installation** · Android 7.0+ · 107 MB · Development-signed portfolio APK. If Android reports a signing conflict with an earlier build, protect your local records before uninstalling. Uninstalling deletes guest data and device-only replays.

## What FITZEN tracks

| Feature | What you can do on Android |
| --- | --- |
| Live assessment | Choose from 90 exercises, check camera positioning and get live feedback on reps and holds. |
| Movement quality | Review form scores, joint angles and tracking gaps. Randomized hand prompts provide a liveness check for camera assessments. |
| Training history | Log sets with weight and reps, set a weekly goal and compare sessions for the same exercise. |
| Nutrition and recovery | Search foods, estimate portions and track meals, water and sleep. View watch readings shared through Health Connect when available. |

## Tech stack

| Layer | Implementation |
| --- | --- |
| [Native Android](apps/android-native/README.md) | Kotlin, Jetpack Compose, CameraX and Health Connect |
| [Movement engine](packages/engines) | MediaPipe Pose Landmarker tracks 33 body landmarks. Android runs shared TypeScript exercise rules locally through QuickJS. |
| [Web](apps/web) | React, TypeScript and Vite with installable PWA support |
| [Native iOS](apps/ios-native/README.md) | Swift, SwiftUI and HealthKit |
| [Backend](apps/server) | Node.js API for signed assessments, Supabase Auth and PostgreSQL |

[Account sync and privacy](docs/native-accounts.md) · [Validation and project status](docs/PROJECT_STATE.md)

<details>
<summary><strong>Web features, coaching and other platforms</strong></summary>

On iPhone, open the website in Safari and use Share → Add to Home Screen. The native iOS download is for the iOS Simulator on an Apple silicon Mac. To build for a device, open the [iOS project](apps/ios-native/README.md) in Xcode and configure signing and HealthKit. No App Store or TestFlight build is included.

- **Live camera coaching** — angle chips, rep/hold/attempt counter, running form score, spoken cues,
  background view-angle detection and wrong-exercise detection.
- **Offline video analysis** — upload a clip; the same engine reads it locally, with authenticity checks.
- **Reports** — reps (correct / partial / rejected), tempo, range of motion, time under tension,
  fatigue drift, symmetry, jump height, release angle, and an evidence level for every number.
- **Talent assessment** — guided four-test battery, jumps, sprints, throws and the SAI battery,
  compared against age-group norms only when the protocol matches.
- **Wellness** — sleep schedule, Bluetooth heart-rate watches (resting HR, HRV), Apple Health /
  Fitbit / Garmin / CSV import, and food-photo nutrition estimates (on-device model).
- **Session review** — an AI coach (Google Gemini, numbers only, adults only, with an on-device
  fallback) and **Ask a coach**: pick a coach, send a request, then chat while the coach reads your
  reports.
- **Leaderboards and friends** — per-exercise boards plus consistency, stamina and technique over
  30 days; city / state / country / world scopes; an optional size class (10 kg and 10 cm bands);
  friend groups with join requests the owner accepts.
- **History and streak** — day streak on Home and a progress graph for every exercise.
- **Coaches** — temporary 14-day coach access for any adult, talent boards (leader of every
  exercise), athlete requests and chat, squads, verdicts and API keys; admin portal.
- **Accounts** — email + password (Supabase), per-user data with offline queue, demo mode.
- **Web, Android and iOS** — installable PWA plus Capacitor projects for both stores; safe-area
  and keyboard aware, works offline; English, Hindi, Marathi, Tamil and Telugu athlete flows.

</details>

## How it works

| Step | Method |
|---|---|
| Pose | MediaPipe Pose Landmarker, on-device (GPU, CPU fallback) |
| Angles | 2D joint angles in the image plane, x scaled by aspect ratio |
| Smoothing | One Euro filter per landmark |
| Reps | Schmitt-trigger counter on a driver angle, minimum rep time and depth check |
| Holds | Timer runs while every hold check is green/amber |
| Throws | Release = peak wrist speed; release angle from raw landmarks |
| Jumps | Toe-off → toe-contact flight time, h = g·t²/8 |
| Evidence | Tracking gaps become missing evidence, never zeros |

Every exercise is data, not code: angles, bands, rep rule, cues and rationale live in
`packages/engines/src/motion/catalog/*.ts`. Single-camera numbers are screening estimates, not
clinical measurements.

## Repository

```
packages/engines/   motion engine (MotionSession, 90-exercise catalog, evidence, view angle), tests
apps/android-native/ Kotlin and Compose app, offline engine bundle and Android tests
apps/ios-native/    SwiftUI app and device setup
apps/web/           React + Vite PWA
  src/x/            app shell and pages (home, train, wellness, food, wearables, auth, landing)
  src/app/          exercise, session, results, review, history, compete, messages, coach/admin, i18n
  src/pose/         camera and video pose sources
  ios/, android/    Capacitor native projects
apps/server/        Node API for signed assessments (served via api/[...path].ts)
supabase/           migrations 001–010, SQL tests, edge function ai-coach
docs/               architecture, API, auth, validation, project state and log
```

Design notes: `apps/web/PRODUCT.md`, `apps/web/DESIGN.md`. Project status and roadmap:
`docs/PROJECT_STATE.md`. Credits: `THIRD_PARTY_NOTICES.md`.

## Measurement limits

The movement engine documents gaps in pose tracking so reviewers can distinguish missing evidence from a measured result. Single-camera estimates depend on viewpoint and frame rate. See [validation and project status](docs/PROJECT_STATE.md) for known limits and open device checks.

## Run and test locally

### Native Android

Use JDK 21 and Android SDK 36. See the [Android guide](apps/android-native/README.md) for device setup and camera testing.

```bash
cd apps/android-native
./gradlew :app:assemblePortfolio
```

### Web and shared engine

Requires **Node ≥ 22.5**.

```bash
npm install
npm run dev:web      # http://localhost:5174
```

The camera needs `localhost` or HTTPS. No camera? Every exercise has **Watch demo** (a synthetic
athlete run through the real engine) and **Analyse video**.

Accounts are optional locally. To enable them, copy `apps/web/.env.example` to `apps/web/.env.local` and set
`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`, then apply `supabase/migrations/*.sql` in
order (see `docs/AUTHENTICATION.md`). The AI coach also needs the `ai-coach` edge function deployed
with a `GEMINI_API_KEY` secret; without it the app shows the on-device summary.

```bash
npm test             # engines + server + web
npm run build        # production build → dist/
```

For native packaging, run `npm run mobile:sync -w @fitzen/web`, then open the [iOS](apps/web/ios) or [Android](apps/web/android) project with `npm run mobile:ios -w @fitzen/web` or `npm run mobile:android -w @fitzen/web`. Device builds require the corresponding native toolchain and signing setup.

## Team

M. P. Deshmukh (guide) · Shivanjay Bajpai · Deepasha Sakhare · Aryan Sukhwal · Kadamb Sonawane

## License

MIT. Third-party notices in `THIRD_PARTY_NOTICES.md`.
