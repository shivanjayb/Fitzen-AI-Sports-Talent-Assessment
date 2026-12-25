# Fitzen | Camera-Based Movement Assessment

Fitzen turns a phone or laptop camera into a training and movement-assessment tool. Athletes can check form, count reps and review the evidence behind a session without specialized motion-capture equipment.

**[Open the website](https://fitzen-ai.vercel.app)**

## Fitzen 6.0

[Continue on web](https://fitzen-ai.vercel.app/home) · [Download the Android APK](https://github.com/shivanjayb/Fitzen-AI-Sports-Talent-Assessment/releases/download/v6.0.0/Fitzen-6.0.0-Android.apk) · [All downloads](https://github.com/shivanjayb/Fitzen-AI-Sports-Talent-Assessment/releases/tag/v6.0.0)

Android requires Android 7 or later. The release APK uses a dedicated signing key. If you previously installed a debug build, back up your local records before removing it. Uninstalling removes guest data and device-only replays.

On iPhone, open the website in Safari and use Share → Add to Home Screen. The native iOS download is for the iOS Simulator on an Apple silicon Mac. To build for a device, open the [iOS project](apps/ios-native/README.md) in Xcode and configure signing and HealthKit. No App Store or TestFlight build is included.

See the [Android guide](apps/android-native/README.md) and [sync limits and privacy notes](docs/native-accounts.md). The landing page poses are illustrations, not live measurements.

## Features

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
