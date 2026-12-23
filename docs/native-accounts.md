# Fitzen accounts and connected training

## Setup

The two native apps use the same Supabase project as the website. Only a publishable key is packaged. The website reads VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Use schema files 002 through 012, in order, for a fresh Supabase project. Do not replay old migrations on the live database.

Email registration requires a confirmation link and then sign-in. For Google sign-in, create a web OAuth client with the Google Cloud project owner. Use the [Supabase Google provider guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). Set the Google callback to `https://rmaheshfcwbwspgujghe.supabase.co/auth/v1/callback`. Enter the client secret only in the Supabase Google provider settings. Allow these redirects in Supabase.

- `https://fitzen-ai.vercel.app/auth/callback` and its permitted next query
- `fitzenios://auth/callback`
- `fitzenandroid://auth/callback`

Mobile OAuth opens the system browser for Google authorization with PKCE. Training runs natively. A cancelled login returns to guest practice. iOS stores tokens in the Keychain. Android protects them with a Keystore-backed key. Logout removes local credentials. Local records remain in account-specific storage for the next login.

## What syncs

- Camera sets send the derived report, exercise, timestamps, view and integrity metrics. No camera video, raw pose stream, meal photo or native replay trace is in the sync payload. Delayed uploads reuse the original UUID. Guest data is separate and is never silently claimed.
- Native Reports lists the latest 100 account sessions separately from device recordings. Health lists the latest 100 active account readings. The web history cache holds the latest 60 sessions. A refresh reads cloud summaries. Remote sessions are not re-signed as device evidence. Local trends and recovery views still rely on local records. Offline changes retry on app start or Sync now. This is foreground sync, without background polling or a full offline mirror of other devices.
- Wellness sync includes supported measurements in the server ranges. Manual training and water use training_log and stay off the leaderboard. Daily training time and logged days measure activity. There is no general device or browsing telemetry feature.
- A saved athlete profile is required to submit rankings. Public sharing is opt-in and the server applies the existing rules for minors. Mobile submissions use catalog targets and exclude failed, weak or disputed attempts. Device checks are not server-side proof against fabricated clients.
- Approved coaches set informational rates and expertise on the web. Athlete counts are self-reported. No student records are published. A request shares a summary, then acceptance gives the coach access to synced reports. Ending the connection revokes access and deletes that conversation. Refresh to see new mobile messages. Payments, billing timers and paid bookings are not enabled. The report AI action is a placeholder.

## Watch and nutrition limits

On iOS 17+ enable HealthKit in the signing profile. Android uses platform Health Connect on Android 14+. Users can read recent heart rate and oxygen saturation and choose which samples to save. A workout can query overlapping samples on demand. Watch apps must write compatible records. There is no guarantee of live data. On the web, connect a standard Bluetooth heart-rate sensor in Integrations. The optional user-set reminder and report logging last for the connection. Native apps do not issue clinical alerts. Test with physical devices before relying on any readings.

Food photo suggestions use Apple Vision, bundled Android ML Kit image labeling, or the existing web Food-101 classifier. Review the food and adjust the portion before saving. Image labels cannot determine portion weight, cooking oil or recipe. The shared food catalog estimates macros. Selected ingredients have fibre, calcium, iron, potassium, sodium and vitamin C values from [USDA SR Legacy](https://fdc.nal.usda.gov/download-datasets/), April 2018, with FDC IDs in nutrition.ts. Estimates identify coverage and are saved with the meal note. Unmatched foods do not contribute zeros to a complete micronutrient estimate.

## Verification

Run `node --test apps/android-native/engine/account.test.mjs`, `npm run test -w @fitzen/web` and `npm run build`. Rebuild the common JS bundle with `sh apps/android-native/engine/build.sh` after shared engine or nutrition changes. The native database test uses temporary identities and rolls back. Test real sign-in, upload while offline followed by reconnect, sign-out, a second account, actual watch permissions and both camera lenses on physical hardware before distribution.
