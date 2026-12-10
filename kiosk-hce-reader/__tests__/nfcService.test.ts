import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { SELECT_RFTI_AID_APDU } from '../src/apduProtocol';
import { resolveTagCredential, toScanRequest } from '../src/nfcService';

vi.mock('react-native-nfc-manager', () => ({
  default: {},
  NfcEvents: { DiscoverTag: 'DiscoverTag' },
  NfcTech: { IsoDep: 'IsoDep' }
}));

const BADGE_ID = `HCE_${'B2'.repeat(16)}`;
const SECRET = crypto.randomBytes(32);
const fixedRandom = () => new Uint8Array(8).fill(0x42);

/** Simulates the phone's HCE service (RftiHostApduService.kt). */
function phone() {
  let selected = false;
  return vi.fn(async (apdu: number[]) => {
    if (apdu[1] === 0xa4) {
      selected = true;
      return [...Buffer.from(BADGE_ID, 'ascii'), 0x90, 0x00];
    }
    if (apdu[0] === 0x80 && apdu[1] === 0xa1) {
      if (!selected) return [0x69, 0x85];
      const nonce = Buffer.from(apdu.slice(5, 21));
      return [...crypto.createHmac('sha256', SECRET).update(nonce).digest(), 0x90, 0x00];
    }
    return [0x6d, 0x00];
  });
}

describe('kiosk-hce-reader challenge-response', () => {
  it('sends SELECT then AUTH with a timestamped nonce and returns a verifiable proof', async () => {
    const transceiver = phone();
    const now = 1_765_000_000_000;
    const result = await resolveTagCredential(
      { id: 'RANDOM_UID', techTypes: ['android.nfc.tech.IsoDep'] },
      transceiver,
      fixedRandom,
      () => now
    );

    expect(transceiver.mock.calls[0][0]).toEqual([...SELECT_RFTI_AID_APDU]);
    const auth = transceiver.mock.calls[1][0];
    expect(auth.slice(0, 5)).toEqual([0x80, 0xa1, 0x00, 0x00, 0x10]);
    expect(auth.length).toBe(22);

    expect(result?.source).toBe('HCE_ISODEP');
    if (result?.source !== 'HCE_ISODEP') throw new Error('unreachable');
    expect(result.badgeId).toBe(BADGE_ID);
    expect(Number(Buffer.from(result.nonceHex, 'hex').readBigUInt64BE(0))).toBe(now);
    expect(result.macHex).toBe(
      crypto.createHmac('sha256', SECRET).update(Buffer.from(result.nonceHex, 'hex')).digest('hex')
    );

    expect(toScanRequest(result, new Date(now))).toEqual({
      card_token: BADGE_ID,
      input_type: 'HCE',
      hce_nonce: result.nonceHex,
      hce_mac: result.macHex,
      scanned_at: new Date(now).toISOString()
    });
  });

  it('does not fall back to the random phone UID when AUTH fails', async () => {
    const transceiver = vi
      .fn()
      .mockResolvedValueOnce([...Buffer.from(BADGE_ID, 'ascii'), 0x90, 0x00])
      .mockResolvedValueOnce([0x69, 0x85]);
    const result = await resolveTagCredential({ id: 'PHONE_UID', techTypes: ['IsoDep'] }, transceiver, fixedRandom);
    expect(result).toBeNull();
  });

  it('falls back to the tag UID for IsoDep cards that are not RFTI phones (6A 82 / errors)', async () => {
    expect(
      await resolveTagCredential({ id: '04A1B2C3D4', techTypes: ['IsoDep'] }, vi.fn().mockResolvedValue([0x6a, 0x82]), fixedRandom)
    ).toEqual({ source: 'PHYSICAL_UID', credential: '04A1B2C3D4' });
    expect(
      await resolveTagCredential(
        { id: '0499887766', techTypes: ['IsoDep'] },
        vi.fn().mockRejectedValue(new Error('TagLostException')),
        fixedRandom
      )
    ).toEqual({ source: 'PHYSICAL_UID', credential: '0499887766' });
  });

  it('skips IsoDep for NfcA/MIFARE cards and posts them as NFC', async () => {
    const transceiver = vi.fn();
    const result = await resolveTagCredential(
      { id: '04E5F6A7B8', techTypes: ['android.nfc.tech.NfcA', 'android.nfc.tech.MifareClassic'] },
      transceiver
    );
    expect(transceiver).not.toHaveBeenCalled();
    expect(result).toEqual({ source: 'PHYSICAL_UID', credential: '04E5F6A7B8' });
    expect(toScanRequest(result!).input_type).toBe('NFC');
  });
});
