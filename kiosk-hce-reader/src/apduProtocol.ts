// Copied verbatim from staff-hce-android/src/services/apduProtocol.ts. Keep both in sync.
/**
 * RDFI phone-badge APDU protocol (shared verbatim by staff-hce-android and kiosk-hce-reader).
 * Must match RftiHostApduService.kt and Staff-Management-System backend/src/utils/hce.ts.
 *
 *  SELECT  00 A4 04 00 08 F0 52 46 54 49 48 43 45 00      -> badgeId (ASCII "HCE_" + 32 hex) 90 00
 *  AUTH    80 A1 00 00 10 <16-byte nonce> 20               -> HMAC-SHA256(secret, nonce) (32 bytes) 90 00
 *  nonce = 8-byte big-endian unix ms timestamp + 8 random bytes (the backend rejects stale nonces)
 */

export const RFTI_AID_HEX = 'F052465449484345';
export const RFTI_AID_BYTES = [0xf0, 0x52, 0x46, 0x54, 0x49, 0x48, 0x43, 0x45] as const;

export const AUTH_CLA = 0x80;
export const AUTH_INS = 0xa1;
export const NONCE_LENGTH = 16;
export const MAC_LENGTH = 32;

export const SW_OK = [0x90, 0x00] as const;
export const SW_WRONG_LENGTH = [0x67, 0x00] as const;
export const SW_CONDITIONS_NOT_SATISFIED = [0x69, 0x85] as const;
export const SW_FILE_NOT_FOUND = [0x6a, 0x82] as const;
export const SW_INS_NOT_SUPPORTED = [0x6d, 0x00] as const;

const BADGE_ID_RE = /^HCE_[0-9A-F]{32}$/;

export const SELECT_RFTI_AID_APDU: readonly number[] = [
  0x00,
  0xa4,
  0x04,
  0x00,
  RFTI_AID_BYTES.length,
  ...RFTI_AID_BYTES,
  0x00
];

export function isSelectAidApdu(apdu: readonly number[]): boolean {
  if (apdu.length < 5 + RFTI_AID_BYTES.length) return false;
  if (apdu[0] !== 0x00 || apdu[1] !== 0xa4 || apdu[2] !== 0x04 || apdu[3] !== 0x00) return false;
  if (apdu[4] !== RFTI_AID_BYTES.length) return false;
  for (let i = 0; i < RFTI_AID_BYTES.length; i++) {
    if (apdu[5 + i] !== RFTI_AID_BYTES[i]) return false;
  }
  return true;
}

/** Builds a challenge nonce: 8-byte big-endian ms timestamp + 8 random bytes. */
export function buildNonce(nowMs: number, randomBytes: Uint8Array): number[] {
  if (randomBytes.length < 8) throw new Error('Need 8 random bytes');
  const out: number[] = [];
  let t = BigInt(Math.floor(nowMs));
  const ts: number[] = [];
  for (let i = 0; i < 8; i++) {
    ts.unshift(Number(t & 0xffn));
    t >>= 8n;
  }
  out.push(...ts, ...Array.from(randomBytes.subarray(0, 8)));
  return out;
}

export function buildAuthApdu(nonce: readonly number[]): number[] {
  if (nonce.length !== NONCE_LENGTH) throw new Error('Nonce must be 16 bytes');
  return [AUTH_CLA, AUTH_INS, 0x00, 0x00, NONCE_LENGTH, ...nonce, MAC_LENGTH];
}

export function bytesToHex(bytes: readonly number[] | Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function statusWordOf(response: readonly number[]): string {
  if (response.length < 2) return '';
  const sw1 = response[response.length - 2];
  const sw2 = response[response.length - 1];
  return `${sw1.toString(16).padStart(2, '0')}${sw2.toString(16).padStart(2, '0')}`.toUpperCase();
}

export type ParsedBadgeResponse =
  | { ok: true; badgeId: string }
  | { ok: false; statusWord: string; reason: 'NOT_PROVISIONED' | 'UNSUPPORTED' | 'MALFORMED' };

export function parseSelectResponse(response: readonly number[]): ParsedBadgeResponse {
  const statusWord = statusWordOf(response);
  if (!statusWord) return { ok: false, statusWord, reason: 'MALFORMED' };
  if (statusWord !== '9000') {
    return { ok: false, statusWord, reason: statusWord === '6A82' ? 'NOT_PROVISIONED' : 'UNSUPPORTED' };
  }
  const badgeId = new TextDecoder().decode(new Uint8Array(response.slice(0, -2))).trim().toUpperCase();
  if (!BADGE_ID_RE.test(badgeId)) return { ok: false, statusWord, reason: 'MALFORMED' };
  return { ok: true, badgeId };
}

export type ParsedAuthResponse = { ok: true; macHex: string } | { ok: false; statusWord: string };

export function parseAuthResponse(response: readonly number[]): ParsedAuthResponse {
  const statusWord = statusWordOf(response);
  if (statusWord !== '9000' || response.length !== MAC_LENGTH + 2) {
    return { ok: false, statusWord };
  }
  return { ok: true, macHex: bytesToHex(response.slice(0, -2)) };
}

/**
 * Phone-side APDU handler, mirroring RftiHostApduService.kt (used for protocol tests).
 * `state.selected` must be reset when the NFC field is lost.
 */
export function handleBadgeApdu(
  state: { selected: boolean },
  apdu: readonly number[],
  badge: { badgeId: string; secret: Uint8Array } | null,
  hmac: (key: Uint8Array, msg: Uint8Array) => Uint8Array
): number[] {
  if (apdu.length < 4) return [...SW_INS_NOT_SUPPORTED];
  if (isSelectAidApdu(apdu)) {
    if (!badge) {
      state.selected = false;
      return [...SW_FILE_NOT_FOUND];
    }
    state.selected = true;
    return [...Array.from(new TextEncoder().encode(badge.badgeId)), ...SW_OK];
  }
  if (apdu[0] === AUTH_CLA && apdu[1] === AUTH_INS) {
    if (!state.selected) return [...SW_CONDITIONS_NOT_SATISFIED];
    if (apdu.length < 5 + NONCE_LENGTH || apdu[4] !== NONCE_LENGTH) return [...SW_WRONG_LENGTH];
    if (!badge) return [...SW_FILE_NOT_FOUND];
    const nonce = new Uint8Array(apdu.slice(5, 5 + NONCE_LENGTH));
    return [...Array.from(hmac(badge.secret, nonce)), ...SW_OK];
  }
  return [...SW_INS_NOT_SUPPORTED];
}
