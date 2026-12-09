export const RFTI_AID_BYTES = [0xf0, 0x52, 0x46, 0x54, 0x49, 0x48, 0x43, 0x45] as const;

export const SELECT_RFTI_AID_APDU: number[] = [
  0x00,
  0xa4,
  0x04,
  0x00,
  RFTI_AID_BYTES.length,
  ...RFTI_AID_BYTES,
  0x00
];

export type ParsedApduBadge =
  | { ok: true; cardToken: string }
  | { ok: false; statusWord: string };

export function parseIsoDepBadgeResponse(response: readonly number[]): ParsedApduBadge {
  if (response.length < 2) {
    return { ok: false, statusWord: '' };
  }

  const sw1 = response[response.length - 2];
  const sw2 = response[response.length - 1];
  const statusWord = `${sw1.toString(16).padStart(2, '0')}${sw2.toString(16).padStart(2, '0')}`.toUpperCase();

  if (sw1 !== 0x90 || sw2 !== 0x00) {
    return { ok: false, statusWord };
  }

  const token = new TextDecoder().decode(new Uint8Array(response.slice(0, -2))).trim();
  if (!token) {
    return { ok: false, statusWord };
  }

  return { ok: true, cardToken: token };
}
