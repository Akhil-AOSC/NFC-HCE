> **Superseded (2026-12-09):** `backend-hce-service` was removed; the apps now use the Staff-Management-System backend on port 4000 (default emulator URL `http://10.0.2.2:4000`, editable in the app). See the root README. Kept for history only.

# Implementation Plan: GitHub Actions Android APK Build & Local Port Forwarding

**Date**: 2026-12-09  
**Goal**: Enable building a testable Android `.apk` via GitHub Actions and connecting the Android app to the locally running `backend-hce-service` (port `4001`) via a forwarded port (e.g., VS Code / GitHub Dev Tunnels) or LAN IP.

---

## 1. Existing Implementation Analysis
- `backend-hce-service` runs locally on `http://localhost:4001` using `pg-mem` when `DATABASE_URL` is unset.
- `staff-hce-android` has React Native `0.76.6` TypeScript source (`src/App.tsx`, `src/screens/*`, `src/services/*`) and native Kotlin HCE files (`android/app/src/main/java/com/rftihce/HceBridgeModule.kt`, `HceBridgePackage.kt`, `RftiHostApduService.kt`), plus `AndroidManifest.xml` and `res/values/strings.xml`.
- **Gaps identified**:
  1. `staff-hce-android` lacks `index.js` (React Native root entry), `MainActivity.kt`, `MainApplication.kt`, `res/values/styles.xml`, and Android Gradle files (`settings.gradle`, `build.gradle`, `gradle.properties`, `app/build.gradle`).
  2. `App.tsx` hardcodes `DEFAULT_API_URL = 'http://10.0.2.2:4000'`, which cannot reach a forwarded port URL or port `4001` on a physical Android phone without rebuilding.
  3. No `.github/workflows/android-apk.yml` exists yet, and the workspace is not yet initialized as a Git repository.

## 2. Proposed Changes
### Phase 1: Android Native & Gradle Scaffolding (`staff-hce-android`)
- Add `staff-hce-android/index.js` registering `RftiStaffHce` from `app.json`.
- Add `staff-hce-android/android/app/src/main/java/com/rftihce/MainActivity.kt` and `MainApplication.kt` (registering `HceBridgePackage`).
- Add `staff-hce-android/android/app/src/main/res/values/styles.xml` defining `AppTheme`.
- Update `staff-hce-android/android/app/src/main/AndroidManifest.xml` with `android:usesCleartextTraffic="true"` for local HTTP testing.
- Add `staff-hce-android/android/build.gradle`, `settings.gradle`, `gradle.properties`, and `app/build.gradle` compatible with React Native `0.76.6` (`com.facebook.react.rootproject`).

### Phase 2: Configurable Backend URL in App UI (`staff-hce-android/src`)
- Update `staff-hce-android/src/App.tsx` and `staff-hce-android/src/screens/StaffLoginScreen.tsx` so `apiBaseUrl` defaults to `http://10.0.2.2:4001` and can be edited directly in an "API server URL" field on the login screen (e.g., to paste a GitHub/VS Code forwarded port URL like `https://<tunnel>-4001.inc1.devtunnels.ms`).

### Phase 3: GitHub Actions Workflow (`.github/workflows/android-apk.yml`)
- Create `.github/workflows/android-apk.yml` (triggered on `push` to `main` and `workflow_dispatch`):
  - Setup Node.js 20, Java 17 (Temurin), and Android SDK.
  - Install dependencies, run `typecheck` and `test` across `backend-hce-service`, `kiosk-hce-reader`, and `staff-hce-android`.
  - Generate Gradle wrapper (`gradle wrapper --gradle-version 8.10.2`) if not committed, build `./gradlew assembleDebug`, and upload `staff-hce-android/android/app/build/outputs/apk/debug/app-debug.apk` as a workflow artifact (`staff-hce-debug-apk`).

### Phase 4: Local Git Commit & Port Forwarding Instructions
- Initialize Git (`git init`), verify `.gitignore` excludes `node_modules/`, `.agents/`, `.env`, and `android/app/build/`, and create an atomic local commit (without running `git push`).
- Provide exact steps to:
  1. Forward port `4001` using VS Code's **Ports** tab (GitHub Dev Tunnels, visibility = `Public`) or LAN IP.
  2. Push to your GitHub remote (`git remote add origin ...` + `git push -u origin main`) and download the built `.apk` from GitHub Actions.

## 3. Acceptance Criteria & Verification
- `npm.cmd run typecheck` and `npm.cmd test` pass across all 3 packages after edits.
- `.github/workflows/android-apk.yml` is valid YAML and targets `staff-hce-android/android/app/build/outputs/apk/debug/app-debug.apk`.
- `backend-hce-service` remains running on port `4001`.
