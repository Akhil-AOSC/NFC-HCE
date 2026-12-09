import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildAuthApdu,
  buildNonce,
  bytesToHex,
  handleBadgeApdu,
  isSelectAidApdu,
  parseAuthResponse,
  parseSelectResponse,
  SELECT_RFTI_AID_APDU
} from '../src/services/apduProtocol';
import { base64ToBytes, buildRotatingQr, currentRotatingQr, hmacSha256, sha256, toHex, utf8Bytes } from '../src/services/hceCrypto';

const BADGE_ID = `HCE_${'A1'.repeat(16)}`;
const SECRET = crypto.randomBytes(32);

describe('phone badge APDU protocol', () => {
  it('recognises only the RFTI SELECT AID command', () => {
    expect(isSelectAidApdu(SELECT_RFTI_AID_APDU)).toBe(true);
    expect(isSelectAidApdu([0x00, 0xa4, 0x04, 0x00, 0x04, 0x01, 0x02, 0x03, 0x04])).toBe(false);
    expect(isSelectAidApdu([0x00, 0xb0, 0x00, 0x00])).toBe(false);
  });

  it('answers SELECT with the badge id and AUTH with HMAC-SHA256(secret, nonce)', () => {
    const state = { selected: false };
    const badge = { badgeId: BADGE_ID, secret: new Uint8Array(SECRET) };

    const sel = parseSelectResponse(handleBadgeApdu(state, SELECT_RFTI_AID_APDU, badge, hmacSha256));
    expect(sel).toEqual({ ok: true, badgeId: BADGE_ID });

    const nonce = buildNonce(Date.now(), crypto.randomBytes(8));
    const auth = parseAuthResponse(handleBadgeApdu(state, buildAuthApdu(nonce), badge, hmacSha256));
    const expected = crypto.createHmac('sha256', SECRET).update(Buffer.from(nonce)).digest('hex');
    expect(auth).toEqual({ ok: true, macHex: expected });
  });

  it('refuses AUTH before SELECT and malformed AUTH lengths', () => {
    const badge = { badgeId: BADGE_ID, secret: new Uint8Array(SECRET) };
    const nonce = buildNonce(Date.now(), crypto.randomBytes(8));
    const fresh = { selected: false };
    expect(handleBadgeApdu(fresh, buildAuthApdu(nonce), badge, hmacSha256)).toEqual([0x69, 0x85]);

    const selected = { selected: true };
    expect(handleBadgeApdu(selected, [0x80, 0xa1, 0x00, 0x00, 0x04, 1, 2, 3, 4], badge, hmacSha256)).toEqual([0x67, 0x00]);
  });

  it('reports NOT_PROVISIONED (6A82) when the phone has no badge', () => {
    const res = handleBadgeApdu({ selected: false }, SELECT_RFTI_AID_APDU, null, hmacSha256);
    expect(parseSelectResponse(res)).toEqual({ ok: false, statusWord: '6A82', reason: 'NOT_PROVISIONED' });
    expect(parseSelectResponse([])).toEqual({ ok: false, statusWord: '', reason: 'MALFORMED' });
    expect(parseSelectResponse([0x90, 0x00])).toEqual({ ok: false, statusWord: '9000', reason: 'MALFORMED' });
  });

  it('encodes the nonce timestamp big-endian in the first 8 bytes', () => {
    const now = 1_765_000_000_123;
    const nonce = buildNonce(now, new Uint8Array(8).fill(7));
    expect(Number(Buffer.from(nonce).readBigUInt64BE(0))).toBe(now);
    expect(bytesToHex(nonce).length).toBe(32);
  });
});

describe('pure-JS SHA-256 / HMAC and rotating QR', () => {
  it('matches known SHA-256 and RFC 4231 HMAC test vectors', () => {
    expect(toHex(sha256(utf8Bytes('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(toHex(sha256(new Uint8Array(0)))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(toHex(hmacSha256(new Uint8Array(20).fill(0x0b), utf8Bytes('Hi There')))).toBe(
      'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
    );
  });

  it('matches node crypto for random keys and messages of many lengths', () => {
    for (const len of [0, 1, 55, 56, 63, 64, 65, 200]) {
      const key = crypto.randomBytes(len % 2 ? 32 : 100);
      const msg = crypto.randomBytes(len);
      expect(toHex(hmacSha256(new Uint8Array(key), new Uint8Array(msg)))).toBe(
        crypto.createHmac('sha256', key).update(msg).digest('hex')
      );
    }
  });

  it('builds the same rotating QR as the backend formula', () => {
    const window = 58_833_333;
    const mac = crypto
      .createHmac('sha256', SECRET)
      .update(`QR|${BADGE_ID}|${window}`)
      .digest()
      .subarray(0, 10)
      .toString('hex')
      .toUpperCase();
    expect(buildRotatingQr(new Uint8Array(SECRET), BADGE_ID.toLowerCase(), window)).toBe(
      `RFTIQR1.${BADGE_ID}.${window}.${mac}`
    );

    const b64 = SECRET.toString('base64');
    expect(toHex(base64ToBytes(b64))).toBe(SECRET.toString('hex'));

    const now = window * 30_000 + 5_000;
    const qr = currentRotatingQr(new Uint8Array(SECRET), BADGE_ID, 30, 0, now);
    expect(qr.value).toBe(`RFTIQR1.${BADGE_ID}.${window}.${mac}`);
    expect(qr.secondsLeft).toBe(25);
    // A phone clock 60s behind the server still lands in the server window once corrected.
    expect(currentRotatingQr(new Uint8Array(SECRET), BADGE_ID, 30, 60_000, now - 60_000).value).toBe(qr.value);
  });
});
