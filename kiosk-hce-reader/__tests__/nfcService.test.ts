import { describe, expect, it, vi } from 'vitest';
import { parseIsoDepBadgeResponse, SELECT_RFTI_AID_APDU } from '../src/apduProtocol';
import { resolveTagCredential } from '../src/nfcService';

vi.mock('react-native-nfc-manager', () => ({
  default: {},
  NfcEvents: { DiscoverTag: 'DiscoverTag' },
  NfcTech: { IsoDep: 'IsoDep' }
}));

describe('kiosk-hce-reader IsoDep APDU & UID fallback', () => {
  it('extracts card_token from valid HCE IsoDep 90 00 response', async () => {
    const tokenBytes = Array.from(new TextEncoder().encode('STF_LIAM_1001'));
    const transceiver = vi.fn().mockResolvedValue([...tokenBytes, 0x90, 0x00]);

    const result = await resolveTagCredential(
      { id: 'RANDOM_HCE_UID', techTypes: ['android.nfc.tech.IsoDep'] },
      transceiver
    );

    expect(transceiver).toHaveBeenCalledWith(SELECT_RFTI_AID_APDU);
    expect(result).toEqual({
      credential: 'STF_LIAM_1001',
      source: 'HCE_ISODEP'
    });
  });

  it('falls back to physical tag.id when HCE returns 6A 82', async () => {
    const transceiver = vi.fn().mockResolvedValue([0x6a, 0x82]);

    const result = await resolveTagCredential(
      { id: '04A1B2C3D4', techTypes: ['android.nfc.tech.IsoDep'] },
      transceiver
    );

    expect(result).toEqual({
      credential: '04A1B2C3D4',
      source: 'PHYSICAL_UID'
    });
  });

  it('skips IsoDep for physical NfcA/MIFARE tags and returns tag.id directly', async () => {
    const transceiver = vi.fn();

    const result = await resolveTagCredential(
      { id: '04E5F6A7B8', techTypes: ['android.nfc.tech.NfcA', 'android.nfc.tech.MifareClassic'] },
      transceiver
    );

    expect(transceiver).not.toHaveBeenCalled();
    expect(result).toEqual({
      credential: '04E5F6A7B8',
      source: 'PHYSICAL_UID'
    });
  });

  it('falls back to tag.id when IsoDep transceive throws', async () => {
    const transceiver = vi.fn().mockRejectedValue(new Error('TagLostException'));

    const result = await resolveTagCredential(
      { id: '0499887766', techTypes: ['android.nfc.tech.IsoDep'] },
      transceiver
    );

    expect(result).toEqual({
      credential: '0499887766',
      source: 'PHYSICAL_UID'
    });
  });

  it('rejects malformed or non-9000 APDU responses in parser', () => {
    expect(parseIsoDepBadgeResponse([0x6a, 0x82])).toEqual({ ok: false, statusWord: '6A82' });
    expect(parseIsoDepBadgeResponse([0x90, 0x00])).toEqual({ ok: false, statusWord: '9000' });
    expect(parseIsoDepBadgeResponse([])).toEqual({ ok: false, statusWord: '' });
  });
});
