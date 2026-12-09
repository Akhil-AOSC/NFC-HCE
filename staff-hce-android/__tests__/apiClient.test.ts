import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, fetchMyBadge, loginStaff } from '../src/services/apiClient';

describe('staff-hce-android apiClient compatibility', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses flat { token, user } login response from staff management backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          token: 'jwt-flat-123',
          user: {
            id: 'u1',
            rftiEmployeeId: 'RFTI-1001',
            fullName: 'Liam Carter',
            email: 'liam@rfti.example',
            role: 'STAFF',
            locationId: null
          }
        })
      })
    );

    const res = await loginStaff('http://localhost:4000', 'liam@rfti.example', 'secret');
    expect(res.token).toBe('jwt-flat-123');
    expect(res.user.rftiEmployeeId).toBe('RFTI-1001');
  });

  it('parses enveloped { success, data } response from backend-hce-service', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            staffId: 'u1',
            rftiEmployeeId: 'RFTI-1001',
            fullName: 'Liam Carter',
            status: 'ACTIVE',
            cardToken: 'STF_LIAM_1001'
          },
          error: null
        })
      })
    );

    const badge = await fetchMyBadge('http://localhost:4000', 'jwt-123');
    expect(badge.cardToken).toBe('STF_LIAM_1001');
  });

  it('throws ApiClientError on staff management { error: { code, message } } responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' }
        })
      })
    );

    await expect(
      loginStaff('http://localhost:4000', 'liam@rfti.example', 'wrong')
    ).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'INVALID_CREDENTIALS',
      status: 401
    } satisfies Partial<ApiClientError>);
  });
});
