> **Superseded (2026-12-09):** `backend-hce-service` was removed. The phone badge now uses the Staff-Management-System backend (`/api/auth/staff-activate`, `/api/auth/my-badge`, `/api/kiosk/scan` with `input_type: 'HCE'`) and a challenge-response protocol. See the root README and `docs/kiosk-integration-guide.md`. This plan is kept for history only.

# Implementation Plan: Standalone Staff NFC HCE System (`NFC HCE/`)

- **Date**: 2026-12-09
- **Workspace**: `c:\Users\DELL\Desktop\NFC HCE`
- **Reference Codebase (Read-Only)**: `c:\Users\DELL\Desktop\staff management`
- **Status**: Awaiting Approval

---

## 1. Existing Reference Analysis (`staff management/`)
- **Backend (`backend/`)**:
  - `users_staff` stores `card_token`, `role` (`SUPER_ADMIN`, `LOCATION_ADMIN`, `RECEPTION`, `STAFF`), `status` (`ACTIVE`, `INACTIVE`), and `password_hash` (`NULL` for standard `STAFF` users by default).
  - `card_credentials` stores `QR`, `RFID`, `NFC` credentials with `normalized_value` and `revoked_at`.
  - `POST /api/auth/login` authenticates via `email` + `password` (+ `mfaCode` for admins) and returns `{ token, user }`.
  - `POST /api/kiosk/scan` accepts `{ card_token, input_type: 'QR' | 'RFID' | 'NFC', client_scan_id, scanned_at }`.
- **Kiosk App (`kiosk-android/`)**:
  - `src/services/nfcService.ts` currently uses `registerTagEvent` with `readerModeFlags: 0x1 | 0x80` (`FLAG_READER_NFC_A | FLAG_READER_SKIP_NDEF_CHECK`) and reads only `tag.id` (UID).
  - It does not send `ISO-DEP` `SELECT AID` APDU commands required by Android Host Card Emulation (HCE), because Android randomizes the hardware UID on every HCE tap.
  - Uses Claymorphism design tokens (`bgCanvas: '#ede6da'`, `surfaceClay: '#faf7f2'`, `inkPrimary: '#1c1917'`, `accentTerracotta: '#c2410c'`, `statusOk: '#15803d'`).

---

## 2. Problem Definition & Desired Outcome
Build a clean, modular, production-ready **Staff NFC HCE System** from scratch in `c:\Users\DELL\Desktop\NFC HCE` that is 100% API- and protocol-compatible with `staff management`:
1. **`staff-hce-android/`**: Standalone React Native + TypeScript + Native Android Kotlin `HostApduService` mobile app.
   - Staff sign in once with work email & password (or activation code), fetch their opaque `card_token` from `GET /api/auth/my-badge`, and store it securely in Android Keystore (`react-native-keychain`) + native `EncryptedSharedPreferences` / `SharedPreferences` via `HceBridgeModule`.
   - `RftiHostApduService.kt` runs in the background when NFC is enabled and responds to `SELECT AID` (`F052465449484345`) with `<UTF-8 card_token> + 90 00` (zero PII transmitted over NFC).
   - Minimal Claymorphism UI (`StaffLoginScreen.tsx`, `VirtualBadgeScreen.tsx`) with staff name, employee ID, active HCE status indicator, and a fallback QR code (`react-native-qrcode-svg`).
2. **`kiosk-hce-reader/`**: Standalone TypeScript/Vitest-tested IsoDep APDU reader module & `nfcService.ts` drop-in replacement for `kiosk-android/`.
   - Attempts `NfcTech.IsoDep` `transceive(SELECT_AID_APDU)` first; parses `90 00` UTF-8 badge token; falls back to `tag.id` for physical plastic NFC cards.
3. **`backend-hce-service/`**: Standalone TypeScript Express + `pg-mem` + Vitest service implementing `GET /api/auth/my-badge`, `POST /api/auth/staff-activate`, and `POST /api/auth/login` + `POST /api/kiosk/scan` verification tests, matching `staff management/backend` contracts.

---

## 3. Proposed Workspace Folder Structure
```text
NFC HCE/
├── .agents/
│   ├── base-rules.md
│   └── requirement-rules.md
├── .gitignore
├── docs/
│   └── implementation-plans/
│       └── 2026-12-09-staff-nfc-hce-system.md
├── backend-hce-service/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── .env.example
│   ├── src/
│   │   ├── app.ts
│   │   ├── server.ts
│   │   ├── db/pool.ts
│   │   ├── middleware/auth.ts
│   │   ├── routes/authRoutes.ts
│   │   └── types/auth.ts
│   └── tests/
│       └── hceAuth.test.ts
├── staff-hce-android/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── app.json
│   ├── android/
│   │   └── app/src/main/
│   │       ├── AndroidManifest.xml
│   │       ├── res/xml/apduservice.xml
│   │       └── java/com/rftihce/
│   │           ├── RftiHostApduService.kt
│   │           ├── HceBridgeModule.kt
│   │           └── HceBridgePackage.kt
│   ├── src/
│   │   ├── App.tsx
│   │   ├── theme/tokens.ts
│   │   ├── services/
│   │   │   ├── apduProtocol.ts
│   │   │   ├── apiClient.ts
│   │   │   └── hceBridge.ts
│   │   └── screens/
│   │       ├── StaffLoginScreen.tsx
│   │       └── VirtualBadgeScreen.tsx
│   └── __tests__/
│       └── apduProtocol.test.ts
└── kiosk-hce-reader/
    ├── package.json
    ├── tsconfig.json
    ├── vitest.config.ts
    ├── src/
    │   ├── apduProtocol.ts
    │   └── nfcService.ts
    └── __tests__/
        └── nfcService.test.ts
```

---

## 4. Cross-Tier APDU Protocol Specification
- **Registered AID**: `F0 52 46 54 49 48 43 45` (8 bytes: `0xF0` proprietary + `"RFTIHCE"` ASCII).
- **Kiosk (`IsoDep`) -> Staff Phone (`HostApduService`)**:
  - Kiosk sends `SELECT AID`: `00 A4 04 00 08 F0 52 46 54 49 48 43 45 00`
- **Staff Phone (`RftiHostApduService.processCommandApdu`)**:
  - Verifies `SELECT AID` header (`00 A4 04 00`) and AID bytes (`F0 52 46 54 49 48 43 45`).
  - Reads the stored opaque `card_token` (e.g., `STF_LIAM_1001`).
  - Returns `<UTF-8 bytes of card_token> + 90 00` (`SW_OK`).
  - If no token is provisioned, returns `6A 82` (`FILE_NOT_FOUND`).
  - If an unsupported INS/CLA is received, returns `6D 00` (`INS_NOT_SUPPORTED`) or `6E 00`.
- **Kiosk Reader**:
  - Checks trailing 2 bytes == `90 00`, extracts UTF-8 `card_token`, and submits to `ScanPipeline` with `inputType: 'NFC'`.
  - On `6A 82`, `6D 00`, missing `IsoDep`, or transceive error, falls back to `tag.id` (physical NFC card UID).

---

## 5. Security & Performance Implications
- **Zero PII in APDU**: Only the opaque `card_token` is transmitted over NFC; no name, email, or employee ID is broadcast.
- **Android Keystore + Encrypted Storage**: Token stored in `react-native-keychain` on JS side and synced via `HceBridgeModule` to `EncryptedSharedPreferences` (with `MODE_PRIVATE` fallback) for background `HostApduService`.
- **Device Unlock Requirement**: `android:requireDeviceUnlock="true"` in `apduservice.xml` so a locked/lost phone cannot be tapped.
- **Deactivation Enforcement**: `POST /api/kiosk/scan` validates `users_staff.status === 'ACTIVE'` and `card_credentials.revoked_at IS NULL`.

---

## 6. Edge Cases & Failure Scenarios
1. **Physical MIFARE/NTAG card tapped on Kiosk**: Lacks `IsoDep` or rejects `SELECT AID` -> `kiosk-hce-reader` catches and falls back to `tag.id`.
2. **Default Payment HCE App (e.g., Google Wallet)**: Proprietary AID `F052465449484345` with `category="other"` routes directly to `RftiHostApduService`.
3. **Offline Staff Phone**: Once provisioned, `RftiHostApduService` operates 100% offline at tap time.
4. **Corrupted / Truncated APDU Response**: `apduProtocol.ts` validates minimum length (>= 2 bytes), `90 00` status word, and non-empty UTF-8 token.

---

## 7. Phased Implementation Roadmap
- **Phase 1 — Workspace Initialization & Governance (`.agents/` + `.gitignore`)**:
  - Initialize `.agents/base-rules.md`, `.agents/requirement-rules.md`, and `.gitignore` (excluding `.agents/`, `node_modules/`, `.env`).
- **Phase 2 — `backend-hce-service/` (Staff Activation, Login & `/api/auth/my-badge`)**:
  - Build Express + TypeScript + `pg-mem` service with `POST /api/auth/staff-activate`, `POST /api/auth/login`, and `GET /api/auth/my-badge`.
  - Add `tests/hceAuth.test.ts` covering activation, login, active badge retrieval, and deactivated-staff rejection.
- **Phase 3 — `staff-hce-android/` (React Native App + Native Kotlin `HostApduService`)**:
  - Scaffold TypeScript app, Claymorphism `theme/tokens.ts`, `apduProtocol.ts`, `apiClient.ts`, `hceBridge.ts`, `StaffLoginScreen.tsx`, `VirtualBadgeScreen.tsx`.
  - Implement Kotlin `RftiHostApduService.kt`, `HceBridgeModule.kt`, `HceBridgePackage.kt`, `apduservice.xml`, `AndroidManifest.xml`.
  - Add `__tests__/apduProtocol.test.ts`.
- **Phase 4 — `kiosk-hce-reader/` (IsoDep APDU Reader + Physical UID Fallback)**:
  - Implement `src/apduProtocol.ts` and `src/nfcService.ts` supporting `NfcTech.IsoDep` `SELECT AID` + `tag.id` fallback.
  - Add `__tests__/nfcService.test.ts` testing `90 00` HCE token extraction, `6A 82` fallback, and physical tag UID fallback.
- **Phase 5 — Verification & Quality Gate**:
  - Run `npm run typecheck` and `npm test` across `backend-hce-service/`, `staff-hce-android/`, and `kiosk-hce-reader/`.
  - Produce physical Android-to-Android tap verification checklist.

---

## 8. Acceptance Criteria
- [ ] `.agents/` rules and `.gitignore` initialized at workspace root.
- [ ] `backend-hce-service/` exposes `POST /api/auth/staff-activate`, `POST /api/auth/login`, and `GET /api/auth/my-badge` with passing tests.
- [ ] `staff-hce-android/` includes native Kotlin `HostApduService` (`apduservice.xml` + `AndroidManifest.xml`), Claymorphism UI with QR fallback, and passing APDU unit tests.
- [ ] `kiosk-hce-reader/` sends `SELECT AID` (`F052465449484345`) via `IsoDep` and falls back to `tag.id` for physical NFC cards with passing unit tests.
- [ ] `npm run typecheck` and `npm test` pass in all three packages.

---

## 9. Testing & Validation Procedures
- Automated: `npm run typecheck && npm test` in `backend-hce-service/`, `staff-hce-android/`, and `kiosk-hce-reader/`.
- Hardware (post-build with Android SDK): Install `staff-hce-android` on a staff Android phone and `kiosk-android` (with `nfcService.ts`) on a reception Android tablet, tap phone to tablet, and verify `CHECK_IN`.
