# RDFI Staff NFC phone badge (HCE)

Phone-based staff badge for the RDFI Staff Management System. All accounts, badges and taps are
handled by the **Staff-Management-System backend**; this repository contains only the apps.

| Folder | What it is |
|---|---|
| `staff-hce-android/` | React Native + Kotlin app. `RftiHostApduService` answers kiosk taps (SELECT + HMAC challenge-response); `HceBridgeModule` keeps the badge in Android Keystore-encrypted storage and builds the rotating QR. |
| `staff-hce-expo/` | Expo build of the same app for quick testing. Shows the rotating QR (generated in JS); NFC taps need the native `staff-hce-android` build. |
| `kiosk-hce-reader/` | Reference ISO-DEP reader (SELECT → AUTH → `POST /api/kiosk/scan`). The kiosk app in Staff-Management-System uses the same protocol. |
| `docs/kiosk-integration-guide.md` | Protocol, rotating QR format and a physical tap test. |

There is no seed or demo data. Staff accounts are created by an admin in the portal, who then
issues a one-time activation code.

## Run locally

1. Start the Staff-Management-System backend (default port 4000) with `HCE_MASTER_KEY` set.
2. Staff app on an emulator: server URL `http://10.0.2.2:4000`; on a phone on the same Wi-Fi:
   `http://<your PC's LAN IP>:4000`. The URL is remembered on the phone.

```powershell
cd staff-hce-android; npm ci; npm run typecheck; npm test
cd kiosk-hce-reader; npm ci; npm run typecheck; npm test
cd staff-hce-expo; npm ci; npm run typecheck; npx expo start
```

A debug APK of `staff-hce-android` is built by `.github/workflows/android-apk.yml` (requires
minSdk 26 / Android 8.0+ with NFC for tapping).
