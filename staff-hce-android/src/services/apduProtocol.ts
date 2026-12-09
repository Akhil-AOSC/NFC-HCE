export const RFTI_AID_HEX = 'F052465449484345';
export const RFTI_AID_BYTES = [0xf0, 0x52, 0x46, 0x54, 0x49, 0x48, 0x43, 0x45] as const;

export const SW_OK = [0x90, 0x00] as const;
export const SW_FILE_NOT_FOUND = [0x6a, 0x82] as const;
export const SW_INS_NOT_SUPPORTED = [0x6d, 0x00] as const;

/**
 * ISO 7816-4 SELECT AID APDU: 00 A4 04 00 08 F0 52 46 54 49 48 43 45 00
 */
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
  if (apdu[0] !== 0x00 || apdu[1] !== 0xa4 || apdu[2] !== 0x04 || apdu[3] !== 0x00) {
    return false;
  }
  const aidLen = apdu[4];
  if (aidLen !== RFTI_AID_BYTES.length) return false;
  if (apdu.length < 5 + aidLen) return false;
  for (let i = 0; i < RFTI_AID_BYTES.length; i++) {
    if (apdu[5 + i] !== RFTI_AID_BYTES[i]) return false;
  }
  return true;
}

export function buildBadgeApduResponse(cardToken: string | null | undefined): number[] {
  const trimmed = cardToken?.trim();
  if (!trimmed) {
    return [...SW_FILE_NOT_FOUND];
  }
  const encoded = Array.from(new TextEncoder().encode(trimmed));
  return [...encoded, ...SW_OK];
}

export type ParsedBadgeResponse =
  | { ok: true; cardToken: string }
  | { ok: false; statusWord: string; reason: 'NOT_PROVISIONED' | 'UNSUPPORTED' | 'MALFORMED' };

export function parseBadgeApduResponse(response: readonly number[]): ParsedBadgeResponse {
  if (response.length < 2) {
    return { ok: false, statusWord: '', reason: 'MALFORMED' };
  }

  const sw1 = response[response.length - 2];
  const sw2 = response[response.length - 1];
  const statusWord = `${sw1.toString(16).padStart(2, '0')}${sw2.toString(16).padStart(2, '0')}`.toUpperCase();

  if (sw1 !== SW_OK[0] || sw2 !== SW_OK[1]) {
    const reason =
      sw1 === SW_FILE_NOT_FOUND[0] && sw2 === SW_FILE_NOT_FOUND[1]
        ? 'NOT_PROVISIONED'
        : 'UNSUPPORTED';
    return { ok: false, statusWord, reason };
  }

  const payloadBytes = new Uint8Array(response.slice(0, -2));
  const cardToken = new TextDecoder().decode(payloadBytes).trim();
  if (!cardToken) {
    return { ok: false, statusWord, reason: 'MALFORMED' };
  }

  return { ok: true, cardToken };
}
