# Fitzen Native for Android

Open this folder in Android Studio and select a JDK 21 Gradle runtime. Install Android SDK 36 and use an Android 7.0 or later device. The launcher name is **Fitzen Native** and the application ID is `app.fitzen.nativeandroid`. It can coexist with the Capacitor client.

The project uses Kotlin and Jetpack Compose. The catalog, exercise photos, dashboard artwork and Manrope font are bundled. No JavaScript runtime, browser, web server, login or network connection is required to use it. The catalog is a snapshot of the 90 Fitzen movements.

Build with `./gradlew :app:assembleDebug`. The local testing APK is in `app/build/outputs/apk/debug/app-debug.apk`. Run device tests with `./gradlew :app:connectedDebugAndroidTest` on a disposable emulator.

This first version tracks sets and readings entered by hand. The weekly goal counts distinct local training days over the last seven days. Health bars show the latest ten entries per metric. Data stays in app-private preferences and is removed on uninstall. There is no account sync, camera scoring, Health Connect, coach dashboard or administration yet.
