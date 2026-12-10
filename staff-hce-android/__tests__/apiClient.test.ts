import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, activateStaff, fetchMyBadge, isAuthRevoked, loginStaff } from '../src/services/apiClient';

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body });
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('staff app API client (Staff-Management-System backend)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('logs in and sends the MFA code only when given', async () => {
    const fn = mockFetch(200, { token: 'jwt-1', user: { id: 'u1', rftiEmployeeId: 'E1', fullName: 'A', email: 'a@x', role: 'STAFF' } });
    const res = await loginStaff('http://host:4000/', 'a@x', 'pw');
    expect(res.token).toBe('jwt-1');
    expect(fn.mock.calls[0][0]).toBe('http://host:4000/api/auth/login');
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({ email: 'a@x', password: 'pw' });

    await loginStaff('http://host:4000', 'a@x', 'pw', '123456');
    expect(JSON.parse(fn.mock.calls[1][1].body).mfaCode).toBe('123456');
  });

  it('explains when an admin still needs authenticator enrolment', async () => {
    mockFetch(200, { mfaEnrollmentRequired: true, enrollmentToken: 'x' });
    await expect(loginStaff('http://h', 'a@x', 'pw')).rejects.toMatchObject({ code: 'MFA_ENROLLMENT_REQUIRED' });
  });

  it('activates with the admin-issued code', async () => {
    const fn = mockFetch(200, { passwordSet: true, token: 'jwt-2', user: { id: 'u1' } });
    const res = await activateStaff('http://h', 'a@x', 'ABCD-EFGH-JKMN', 'Password123');
    expect(res.token).toBe('jwt-2');
    expect(fn.mock.calls[0][0]).toBe('http://h/api/auth/staff-activate');
  });

  it('shows the server\'s field-level reason instead of the generic validation message', async () => {
    mockFetch(400, {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: { formErrors: [], fieldErrors: { newPassword: ['Password must be at least 10 characters'] } }
      }
    });
    await expect(activateStaff('http://h', 'a@x', 'ABCD-EFGH-JKMN', 'short1')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Password must be at least 10 characters'
    });
  });

  it('parses the my-badge HCE payload', async () => {
    mockFetch(200, {
      staffId: 'u1',
      rftiEmployeeId: 'E1',
      fullName: 'A',
      status: 'ACTIVE',
      hce: { credentialId: 'c1', badgeId: `HCE_${'0'.repeat(32)}`, secret: 'AAAA', qrStepSeconds: 30 },
      serverTime: '2026-12-09T00:00:00.000Z'
    });
    const badge = await fetchMyBadge('http://h', 'jwt');
    expect(badge.hce.qrStepSeconds).toBe(30);
  });

  it('treats 401/403 as a revoked session', async () => {
    mockFetch(401, { error: { code: 'SESSION_REVOKED', message: 'Session revoked' } });
    const err = await fetchMyBadge('http://h', 'jwt').catch((e) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err.code).toBe('SESSION_REVOKED');
    expect(isAuthRevoked(err)).toBe(true);
    expect(isAuthRevoked(new ApiClientError('NETWORK_ERROR', 'x', 0))).toBe(false);
  });

  it('reports network failures without crashing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network request failed')));
    await expect(loginStaff('http://h', 'a@x', 'pw')).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });
});
