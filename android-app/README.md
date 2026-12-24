# SecureX — Android App (User Mode)

Native Kotlin app. This is **User Mode**: it reads notification text on-device
(with your permission) and asks the backend to judge whether it's a scam.

Developer Mode is intentionally NOT part of this app — the "Open Developer
Portal" button just opens a website in the browser. That website is a
separate project you build next.

## Requirements

- **Android Studio** (Hedgehog/2023.1 or newer) — download from
  https://developer.android.com/studio. VS Code cannot run the emulator or
  preview these layouts; use Android Studio for the app, VS Code for the
  backend.
- JDK 17 (Android Studio bundles this automatically).

## First-time setup

1. Open Android Studio → **Open** → select the `android-app` folder.
2. Let Gradle sync. If it asks to create a Gradle wrapper, accept — Android
   Studio will generate `gradlew`/`gradlew.bat` for you automatically since
   this project doesn't ship one.
3. Make sure your backend is running first (see `../backend/README.md`):
   ```
   cd ../backend
   npm install
   npm start
   ```
4. Click the green **Run ▶** button, choose an emulator (create one via
   *Device Manager* if you don't have one yet).

## Why the backend URL matters

The app talks to `http://10.0.2.2:3000` by default — that's a special
address that only works **inside the Android emulator** and means "the
computer the emulator is running on." It will NOT work on a real phone.

If you run on a real device over USB or Wi-Fi:
1. Find your computer's LAN IP (Windows: `ipconfig`, Mac/Linux: `ifconfig`),
   e.g. `192.168.1.5`.
2. Open the app → tap the gear icon (Settings) → set Backend URL to
   `http://192.168.1.5:3000`.
3. Your phone and computer must be on the same Wi-Fi network.

## Trying it out

1. In the app, tap **Enable User Mode** → you'll land on the system
   "Notification access" settings screen → turn SecureX **on**.
2. Send yourself a test message (SMS, WhatsApp, email — any app that posts a
   notification) with obviously scammy wording, e.g. *"Your account will be
   suspended, share OTP to verify immediately."*
3. Within a couple seconds it'll appear under "Recent scans" on the SecureX
   home screen, and if the risk score is high enough you'll get a red
   SecureX warning notification.

## Going to production

- Remove `android:usesCleartextTraffic="true"` from `AndroidManifest.xml`
  once your backend is deployed behind HTTPS (e.g. Render, Railway, a VPS
  with a real TLS cert) — cleartext HTTP is only acceptable for local dev.
- Update `DEFAULT_BACKEND_URL` in `app/build.gradle` to your real backend
  URL so new installs work without opening Settings first.

## File map

```
app/src/main/java/com/securex/app/
├── MainActivity.kt                 Home screen: mode toggle, history list
├── SettingsActivity.kt             Configure backend / dev portal URLs
├── SecureXNotificationListener.kt  Core of User Mode — reads + analyzes notifications
├── network/
│   ├── ApiClient.kt                All HTTP calls to the backend live here
│   └── AnalysisResult.kt           Data model matching the backend's JSON response
├── data/
│   └── ScanHistoryStore.kt         Local on-device history (SharedPreferences)
└── ui/
    └── HistoryAdapter.kt           RecyclerView adapter for the history list
```
