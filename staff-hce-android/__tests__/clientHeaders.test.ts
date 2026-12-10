import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  blockingErrorCode,
  buildClientHeaders,
  configureClientIdentity,
  fetchMyAttendance,
  fetchMyBadge,
  submitDoorScan,
  ApiClientError
} from '../src/services/apiClient';
import { buildDeviceName, createInstallId, isInstallId } from '../src/services/clientIdentity';

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body });
  vi.stubGlobal('fetch', fn);
  return fn;
}

const BADGE = {
  staffId: 'u1',
  rftiEmployeeId: 'E1',
  fullName: 'A',
  status: 'ACTIVE',
  hce: { credentialId: 'c1', badgeId: `HCE_${'0'.repeat(32)}`, secret: 'AAAA', qrStepSeconds: 30 },
  serverTime: '2026-12-09T00:00:00.000Z'
};

describe('client identity headers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    configureClientIdentity(null);
  });

  it('always identifies the staff app, and adds install id + device name when known', () => {
    expect(buildClientHeaders(null)).toEqual({ 'X-Client': 'staff-app' });
    expect(buildClientHeaders({ installId: 'abc', deviceName: 'Google Pixel 8' })).toEqual({
      'X-Client': 'staff-app',
      'X-Install-Id': 'abc',
      'X-Device-Name': 'Google Pixel 8'
    });
  });

  it('keeps header values printable ASCII and bounded', () => {
    const h = buildClientHeaders({ installId: ' id\n', deviceName: `Café  Phone ✓ ${'x'.repeat(200)}` });
    expect(h['X-Install-Id']).toBe('id');
    expect(h['X-Device-Name'].startsWith('Caf Phone x')).toBe(true);
    expect(h['X-Device-Name'].length).toBe(100);
    expect(buildClientHeaders({ installId: '', deviceName: '✓' })).toEqual({ 'X-Client': 'staff-app' });
  });

  it('sends the injected identity on every request, merged with auth headers', async () => {
    configureClientIdentity(async () => ({ installId: 'inst-1', deviceName: 'Samsung SM-S911B' }));
    const fn = mockFetch(200, BADGE);
    await fetchMyBadge('http://h', 'jwt');
    const headers = fn.mock.calls[0][1].headers;
    expect(headers).toMatchObject({
      'X-Client': 'staff-app',
      'X-Install-Id': 'inst-1',
      'X-Device-Name': 'Samsung SM-S911B',
      Authorization: 'Bearer jwt'
    });
  });

  it('still sends X-Client when the identity source fails', async () => {
    configureClientIdentity(() => {
      throw new Error('keychain locked');
    });
    const fn = mockFetch(200, BADGE);
    await fetchMyBadge('http://h', 'jwt');
    expect(fn.mock.calls[0][1].headers['X-Client']).toBe('staff-app');
    expect(fn.mock.calls[0][1].headers['X-Install-Id']).toBeUndefined();
  });

  it('recognises the one-phone and staff-only refusals', async () => {
    mockFetch(403, { error: { code: 'PHONE_NOT_AUTHORISED', message: 'linked to another phone' } });
    const err = await fetchMyBadge('http://h', 'jwt').catch((e) => e);
    expect(blockingErrorCode(err)).toBe('PHONE_NOT_AUTHORISED');
    expect(blockingErrorCode(new ApiClientError('STAFF_APP_STAFF_ONLY', 'x', 403))).toBe('STAFF_APP_STAFF_ONLY');
    expect(blockingErrorCode(new ApiClientError('SESSION_REVOKED', 'x', 401))).toBeNull();
    expect(blockingErrorCode(new Error('x'))).toBeNull();
  });
});

describe('staff self-service endpoints', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads my attendance and fills safe defaults', async () => {
    const fn = mockFetch(200, { today: { status: 'IN', since: '2026-12-09T22:02:00Z', locationName: 'Sydney' } });
    const res = await fetchMyAttendance('http://h/', 'jwt');
    expect(fn.mock.calls[0][0]).toBe('http://h/api/me/attendance');
    expect(res.sessions).toEqual([]);
    expect(res.totals).toEqual({ workedMinutes: 0, days: 0 });

    await fetchMyAttendance('http://h', 'jwt', { from: '2026-12-01', to: '2026-12-09' });
    expect(fn.mock.calls[1][0]).toBe('http://h/api/me/attendance?from=2026-12-01&to=2026-12-09');
  });

  it('posts a door scan with location', async () => {
    const fn = mockFetch(200, { result: 'CHECK_IN', message: 'Checked in at 9:02 am · Sydney Office' });
    const res = await submitDoorScan('http://h', 'jwt', { doorCode: 'TAPSTEAD-DOOR1.l.1.s', latitude: -33.8, longitude: 151.2, accuracyM: 12 });
    expect(res.result).toBe('CHECK_IN');
    expect(fn.mock.calls[0][0]).toBe('http://h/api/me/door-scan');
    expect(fn.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({
      doorCode: 'TAPSTEAD-DOOR1.l.1.s',
      latitude: -33.8,
      longitude: 151.2,
      accuracyM: 12
    });
  });
});

describe('install id and device name', () => {
  it('creates RFC 4122 v4 ids', () => {
    const a = createInstallId();
    const b = createInstallId();
    expect(isInstallId(a)).toBe(true);
    expect(a).not.toBe(b);
    let n = 0;
    const fixed = createInstallId(() => ((n++ * 37) % 256) / 256);
    expect(isInstallId(fixed)).toBe(true);
    expect(isInstallId('not-a-uuid')).toBe(false);
    expect(isInstallId(null)).toBe(false);
  });

  it('builds a readable device name from Platform.constants', () => {
    expect(buildDeviceName({ Brand: 'samsung', Model: 'SM-S911B' })).toBe('Samsung SM-S911B');
    expect(buildDeviceName({ Brand: 'google', Model: 'Pixel 8' })).toBe('Google Pixel 8');
    expect(buildDeviceName({ Brand: 'OnePlus', Model: 'OnePlus 12' })).toBe('OnePlus 12');
    expect(buildDeviceName({ Manufacturer: 'Xiaomi', Model: '' })).toBe('Xiaomi');
    expect(buildDeviceName(undefined)).toBe('Android phone');
  });
});
