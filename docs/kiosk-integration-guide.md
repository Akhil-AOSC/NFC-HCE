# Option 2 Integration Guide: Native `kiosk-android` + `staff-hce-android`

This guide connects your standalone `NFC HCE/` modules to `staff management/kiosk-android/` using **native Android `IsoDep` (`SELECT AID` `F052465449484345`)**—with zero browser/Web NFC limitations and automatic `tag.id` fallback for physical plastic NFC cards.

---

## 1. Drop-In Kiosk IsoDep Reader (`kiosk-android/`)
Copy the two files from `NFC HCE/kiosk-hce-reader/src/` into `staff management/kiosk-android/src/services/`:
- `kiosk-hce-reader/src/apduProtocol.ts` → `kiosk-android/src/services/apduProtocol.ts`
- `kiosk-hce-reader/src/nfcService.ts` → `kiosk-android/src/services/nfcService.ts`

`KioskScreen.tsx` already calls:
```ts
stopNfc = await startNfcTagListener((uid) => {
  void handleScan(uid, 'NFC');
});
```
No signature change is needed in `KioskScreen.tsx`.

---

## 2. Native Android Registration (`staff-hce-android/`)
When assembling the full React Native Android Gradle project for `staff-hce-android/`:
1. Ensure `HceBridgePackage()` is added to `getPackages()` in `MainApplication.kt`:
   ```kotlin
   packages.add(HceBridgePackage())
   ```
2. Ensure `androidx.security:security-crypto:1.1.0-alpha06` (or `1.0.0`) is included in `android/app/build.gradle` for `EncryptedSharedPreferences`.
3. Set your backend API base URL in `staff-hce-android/src/App.tsx` (`DEFAULT_API_URL`) to point to your `staff management` backend (or `http://<LAN-IP>:4000` for physical devices).

---

## 3. Physical Android-to-Android Tap Verification Checklist
1. **Build & Install**:
   - Install `staff-hce-android` APK on **Device A** (staff Android phone with NFC enabled).
   - Install `kiosk-android` APK on **Device B** (reception Android tablet with NFC enabled).
2. **Pair Kiosk (Device B)**:
   - Open `kiosk-android`, enter your backend URL, `KIOSK-SYD-01`, and pairing code `SYD1-2026`.
3. **Provision Staff Badge (Device A)**:
   - Open `staff-hce-android`, sign in (or activate) as a staff user (e.g., `STF_LIAM_1001`).
   - Confirm the status pill on `VirtualBadgeScreen` shows **HCE tap ready** (green).
4. **Tap Test**:
   - Unlock Device A (required by `android:requireDeviceUnlock="true"` in `apduservice.xml`).
   - Hold the back of Device A to Device B's NFC antenna.
   - Verify Device B's `KioskScreen` receives `STF_LIAM_1001` via `HCE_ISODEP` and records `CHECK_IN` (`input_type: 'NFC'`).
5. **Physical Card Fallback Test**:
   - Tap a physical MIFARE/NTAG card on Device B and confirm it falls back to `tag.id` (`PHYSICAL_UID`).
