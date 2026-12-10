/**
 * Client for the Staff-Management-System backend (shared verbatim by staff-hce-android and staff-hce-expo).
 * Endpoints: POST /api/auth/login, POST /api/auth/staff-activate, GET /api/auth/my-badge.
 */

/** Production backend (AWS API Gateway, HTTPS). Override at build time with EXPO_PUBLIC_API_URL; staff can still change it on the sign-in screen. */
export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://zebms891t6.execute-api.ap-southeast-2.amazonaws.com';

export interface AuthUser {
  id: string;
  rftiEmployeeId: string;
  fullName: string;
  email: string;
  role: string;
}

export interface HceBadge {
  credentialId: string;
  badgeId: string;
  /** base64 per-badge secret; stored only in the phone's secure storage */
  secret: string;
  qrStepSeconds: number;
}

export interface BadgeInfo {
  staffId: string;
  rftiEmployeeId: string;
  fullName: string;
  status: 'ACTIVE' | 'INACTIVE';
  hce: HceBadge;
  serverTime: string;
}

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/** True when the server says this session or badge is no longer valid (sign the user out). */
export function isAuthRevoked(err: unknown): boolean {
  return err instanceof ApiClientError && (err.status === 401 || err.status === 403);
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function request<T>(baseUrl: string, path: string, init: RequestInit, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${normalizeBaseUrl(baseUrl)}${path}`, { ...init, signal: controller.signal });
  } catch {
    throw new ApiClientError('NETWORK_ERROR', 'Unable to reach the badge server. Check the URL and your connection.', 0);
  } finally {
    clearTimeout(timer);
  }

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  const body = (json ?? {}) as { error?: { code?: string; message?: string } };
  if (!res.ok || body.error) {
    throw new ApiClientError(
      body.error?.code ?? `HTTP_${res.status}`,
      body.error?.message ?? `Request failed (${res.status})`,
      res.status
    );
  }
  return json as T;
}

interface LoginResponse {
  token?: string;
  user?: AuthUser;
  mfaEnrollmentRequired?: boolean;
  loginRequired?: boolean;
}

function requireSession(res: LoginResponse): { token: string; user: AuthUser } {
  if (res.mfaEnrollmentRequired) {
    throw new ApiClientError(
      'MFA_ENROLLMENT_REQUIRED',
      'Admin accounts must first set up an authenticator on the web portal.',
      403
    );
  }
  if (res.loginRequired) {
    throw new ApiClientError('LOGIN_REQUIRED', 'Password set. Sign in with your new password and authenticator code.', 200);
  }
  if (!res.token || !res.user) {
    throw new ApiClientError('BAD_RESPONSE', 'Unexpected server response', 200);
  }
  return { token: res.token, user: res.user };
}

export async function loginStaff(
  baseUrl: string,
  email: string,
  password: string,
  mfaCode?: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await request<LoginResponse>(baseUrl, '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, ...(mfaCode ? { mfaCode } : {}) })
  });
  return requireSession(res);
}

export async function activateStaff(
  baseUrl: string,
  email: string,
  activationCode: string,
  newPassword: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await request<LoginResponse>(baseUrl, '/api/auth/staff-activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, activationCode, newPassword })
  });
  return requireSession(res);
}

export async function fetchMyBadge(baseUrl: string, jwtToken: string): Promise<BadgeInfo> {
  const badge = await request<BadgeInfo>(baseUrl, '/api/auth/my-badge', {
    method: 'GET',
    headers: { Authorization: `Bearer ${jwtToken}` }
  });
  if (!badge?.hce?.badgeId || !badge.hce.secret) {
    throw new ApiClientError('BAD_RESPONSE', 'Server did not return a phone badge', 200);
  }
  return badge;
}
