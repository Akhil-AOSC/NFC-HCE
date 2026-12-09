import { describe, expect, it } from 'vitest';
import {
  buildBadgeApduResponse,
  isSelectAidApdu,
  parseBadgeApduResponse,
  SELECT_RFTI_AID_APDU,
  SW_FILE_NOT_FOUND
} from '../src/services/apduProtocol';

describe('staff-hce-android APDU protocol', () => {
  it('recognizes the RFTI SELECT AID APDU command', () => {
    expect(isSelectAidApdu(SELECT_RFTI_AID_APDU)).toBe(true);
    expect(isSelectAidApdu([0x00, 0xa4, 0x04, 0x00, 0x04, 0x01, 0x02, 0x03, 0x04])).toBe(false);
    expect(isSelectAidApdu([0x00, 0xb0, 0x00, 0x00])).toBe(false);
  });

  it('frames card_token + 90 00 and parses it back cleanly', () => {
    const response = buildBadgeApduResponse('STF_LIAM_1001');
    expect(response.slice(-2)).toEqual([0x90, 0x00]);

    const parsed = parseBadgeApduResponse(response);
    expect(parsed).toEqual({ ok: true, cardToken: 'STF_LIAM_1001' });
  });

  it('returns 6A 82 when no token is provisioned and reports NOT_PROVISIONED', () => {
    const response = buildBadgeApduResponse(null);
    expect(response).toEqual([...SW_FILE_NOT_FOUND]);

    const parsed = parseBadgeApduResponse(response);
    expect(parsed).toEqual({
      ok: false,
      statusWord: '6A82',
      reason: 'NOT_PROVISIONED'
    });
  });

  it('handles malformed empty or truncated APDU responses', () => {
    expect(parseBadgeApduResponse([])).toEqual({
      ok: false,
      statusWord: '',
      reason: 'MALFORMED'
    });
    expect(parseBadgeApduResponse([0x90, 0x00])).toEqual({
      ok: false,
      statusWord: '9000',
      reason: 'MALFORMED'
    });
  });
});
