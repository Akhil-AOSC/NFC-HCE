# Phone badge (HCE) ↔ kiosk integration

The staff phone app (`staff-hce-android`) emulates a contactless card with Android Host Card
Emulation. The kiosk (`Staff-Management-System/kiosk-android`) reads it over ISO-DEP and the
Staff-Management-System backend verifies every tap. There is no separate badge backend.

## Protocol

| Step | Kiosk sends | Phone answers |
|---|---|---|
| SELECT | `00 A4 04 00 08 F0 52 46 54 49 48 43 45 00` | badge id (ASCII `HCE_` + 32 hex) `90 00`, or `6A 82` if no badge |
| AUTH | `80 A1 00 00 10 <16-byte nonce> 20` | `HMAC-SHA256(secret, nonce)` (32 bytes) `90 00`; `69 85` if not selected, `67 00` bad length |

- nonce = 8-byte big-endian Unix ms timestamp + 8 bytes from a secure random source.
- The kiosk posts `POST /api/kiosk/scan` with headers `X-Device-Id` / `X-Device-Token` and body
  `{ card_token: <badgeId>, input_type: 'HCE', hce_nonce: <32 hex>, hce_mac: <64 hex>, scanned_at }`.
- The backend recomputes the MAC from the per-badge secret, rejects nonces older than
  `HCE_NONCE_MAX_SKEW_SECONDS` (default 120 s) and rejects any nonce it has seen before (replay).
- A bare badge id without a proof is rejected (`HCE_AUTH_REQUIRED`), so copying the id is useless.
- Plastic NFC/RFID cards are not affected: if SELECT fails the kiosk falls back to the tag UID.
  If SELECT succeeds but AUTH fails, the tap is refused (phone UIDs are random, never trusted).

### Rotating QR (fallback when NFC is off or unavailable)

`RFTIQR1.<BADGEID>.<window>.<MAC>` where `window = floor(serverUnixSeconds / 30)` and
`MAC = first 10 bytes of HMAC-SHA256(secret, "QR|<BADGEID>|<window>")` in upper-case hex.
The backend accepts the current window ±1 and each window only once, so screenshots expire.
The phone corrects its clock with `serverTime` from `GET /api/auth/my-badge`.

## Shared source files

`kiosk-hce-reader/src/apduProtocol.ts` is a verbatim copy of
`staff-hce-android/src/services/apduProtocol.ts`; `hceCrypto.ts` and `apiClient.ts` are shared by
`staff-hce-android` and `staff-hce-expo`. CI fails if the copies drift.

## How a staff member gets a badge

1. An admin creates the staff member in the admin portal (Staff page) and clicks
   **Activation code** (or **Email code**).
2. On the phone: open **Tapstead Badge** → **First-time activation** → enter the server URL
   (emulator `http://10.0.2.2:4000`, physical phone `http://<PC LAN IP>:4000`), work email,
   activation code and a new password.
3. The app calls `GET /api/auth/my-badge`; the backend creates an `HCE` credential and returns
   the badge id and secret, which are stored only in Android Keystore-encrypted storage.
4. Revoking the HCE credential, deactivating the staff member or **Sign out devices** signs the
   phone out on its next sync and the old badge stops working at the kiosk immediately.

## Physical tap test

1. Install the kiosk APK on a tablet with NFC and pair it from the admin portal (Devices page).
2. Install `staff-hce-android` on a phone with NFC, activate it as above, unlock the phone
   (`requireDeviceUnlock` is on) and hold it to the tablet's antenna.
3. The kiosk shows CHECK-IN; the admin portal's Attendance page shows the session and the
   Tap Reports page shows `input_type = HCE`.
4. Tap again within the duplicate window → ignored; tap later → CHECK-OUT.
