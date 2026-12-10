import { describe, expect, it } from 'vitest';
import { ApiClientError, type StaffScanResult } from '../src/services/apiClient';
import { looksLikeDoorCode, viewForNonDoorCode, viewForScanError, viewForScanResult } from '../src/services/doorScan';

function result(over: Partial<StaffScanResult>): StaffScanResult {
  return {
    result: 'CHECK_IN',
    person: { id: 'u1', name: 'Ann', employeeId: 'E1' },
    locationName: 'Sydney Office',
    at: '2026-12-09T22:02:00.000Z',
    lateMinutes: null,
    workedMinutes: null,
    earlyLeaveMinutes: null,
    message: 'Checked in at 9:02 am · Sydney Office',
    ...over
  };
}

describe('door QR', () => {
  it('recognises door codes before calling the server', () => {
    expect(looksLikeDoorCode('TAPSTEAD-DOOR1.0b6c.3.0123456789abcdef0123456789abcdef')).toBe(true);
    expect(looksLikeDoorCode('  TAPSTEAD-DOOR1.loc.1.sig  ')).toBe(true);
    expect(looksLikeDoorCode('TAPSTEAD-DOOR1.loc.1')).toBe(false);
    expect(looksLikeDoorCode('HCEQR1.abc')).toBe(false);
    expect(looksLikeDoorCode('')).toBe(false);
    expect(viewForNonDoorCode().tone).toBe('warn');
  });

  it('shows the server message for check-in / check-out with extra detail', () => {
    const inView = viewForScanResult(result({ lateMinutes: 7 }));
    expect(inView).toEqual({
      tone: 'ok',
      title: 'Checked in',
      message: 'Checked in at 9:02 am · Sydney Office',
      detail: 'Late by 7m'
    });
    expect(viewForScanResult(result({})).detail).toBeNull();

    const outView = viewForScanResult(
      result({ result: 'CHECK_OUT', workedMinutes: 465, earlyLeaveMinutes: 30, message: 'Checked out at 4:30 pm · Sydney Office' })
    );
    expect(outView.title).toBe('Checked out');
    expect(outView.detail).toBe('Worked 7h 45m · left 30m early');
  });

  it('treats duplicates and too-soon as warnings, not failures', () => {
    expect(viewForScanResult(result({ result: 'DUPLICATE_IGNORED', message: 'Already checked in' })).tone).toBe('warn');
    expect(viewForScanResult(result({ result: 'TOO_SOON', message: 'Too soon' })).tone).toBe('warn');
  });

  it('explains rejections by reason', () => {
    const geo = viewForScanResult(
      result({ result: 'REJECTED', reason: 'OUTSIDE_GEOFENCE', message: 'You are 420 m from Sydney Office.' })
    );
    expect(geo).toMatchObject({ tone: 'err', title: "You're not at the branch", message: 'You are 420 m from Sydney Office.' });
    expect(viewForScanResult(result({ result: 'REJECTED', reason: 'SOMETHING_NEW', message: 'x' })).title).toBe('Not recorded');
  });

  it('maps door-scan error responses to result screens', () => {
    const view = viewForScanError(new ApiClientError('WRONG_BRANCH', 'You belong to Melbourne.', 403));
    expect(view).toMatchObject({ tone: 'err', title: 'Not your branch', message: 'You belong to Melbourne.' });
    expect(viewForScanError(new ApiClientError('DOOR_CODE_INVALID', 'Old poster', 400))?.title).toBe('Door code not valid');
    expect(viewForScanError(new ApiClientError('NETWORK_ERROR', 'offline', 0))?.title).toBe('No connection');
    expect(viewForScanError(new Error('boom'))?.message).toBe('boom');
  });

  it('leaves session and phone problems to the app', () => {
    expect(viewForScanError(new ApiClientError('PHONE_NOT_AUTHORISED', 'x', 403))).toBeNull();
    expect(viewForScanError(new ApiClientError('STAFF_APP_STAFF_ONLY', 'x', 403))).toBeNull();
    expect(viewForScanError(new ApiClientError('SESSION_REVOKED', 'x', 401))).toBeNull();
  });
});
