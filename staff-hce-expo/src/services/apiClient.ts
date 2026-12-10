/**
 * Client for the Staff-Management-System backend (shared verbatim by staff-hce-android and staff-hce-expo).
 * Endpoints: POST /api/auth/login, POST /api/auth/staff-activate, GET /api/auth/my-badge,
 * GET /api/me/attendance, POST /api/me/door-scan.
 *
 * Every request carries `X-Client: staff-app`, `X-Install-Id` and `X-Device-Name` (one phone per person).
 * Each app supplies its own install id / device name through `configureClientIdentity`, so this file
 * stays identical in both apps.
 */

/** Production backend (AWS API Gateway, HTTPS). Staff can still change it on the sign-in screen. */
export const DEFAULT_API_URL = 'https://zebms891t6.execute-api.ap-southeast-2.amazonaws.com';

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

/** This phone's identity, sent with every request so the server can bind the account to one phone. */
export interface ClientIdentity {
  installId: string;
  deviceName: string;
}

export type ClientIdentityProvider = () => ClientIdentity | null | Promise<ClientIdentity | null>;

let identityProvider: ClientIdentityProvider | null = null;

/** Called once at app start-up by each app with its own install id / device name source. */
export function configureClientIdentity(provider: ClientIdentityProvider | null): void {
  identityProvider = provider;
}

/** Header values must be printable ASCII; device names can contain anything, so clean them up. */
function headerSafe(value: string, maxLength: number): string {
  return value
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function buildClientHeaders(identity: ClientIdentity | null): Record<string, string> {
  const headers: Record<string, string> = { 'X-Client': 'staff-app' };
  const installId = identity ? headerSafe(identity.installId, 64) : '';
  const deviceName = identity ? headerSafe(identity.deviceName, 100) : '';
  if (installId) headers['X-Install-Id'] = installId;
  if (deviceName) headers['X-Device-Name'] = deviceName;
  return headers;
}

async function currentClientHeaders(): Promise<Record<string, string>> {
  let identity: ClientIdentity | null = null;
  if (identityProvider) {
    try {
      identity = await identityProvider();
    } catch {
      identity = null;
    }
  }
  return buildClientHeaders(identity);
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

/** Server refusals that need their own full screen in the app (not just "sign in again"). */
export type BlockingErrorCode = 'PHONE_NOT_AUTHORISED' | 'STAFF_APP_STAFF_ONLY';

export const BLOCKING_ERROR_MESSAGES: Record<BlockingErrorCode, string> = {
  PHONE_NOT_AUTHORISED: 'This account is linked to another phone. Ask your admin to reset it.',
  STAFF_APP_STAFF_ONLY: 'The Tapstead Badge app is for staff accounts only. Admins and reception use the web portal.'
};

export function blockingErrorCode(err: unknown): BlockingErrorCode | null {
  if (!(err instanceof ApiClientError)) return null;
  return err.code === 'PHONE_NOT_AUTHORISED' || err.code === 'STAFF_APP_STAFF_ONLY' ? err.code : null;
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
    const headers = { ...(await currentClientHeaders()), ...((init.headers as Record<string, string> | undefined) ?? {}) };
    res = await fetch(`${normalizeBaseUrl(baseUrl)}${path}`, { ...init, headers, signal: controller.signal });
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
  const body = (json ?? {}) as {
    error?: { code?: string; message?: string; details?: { fieldErrors?: Record<string, string[] | undefined> } };
  };
  if (!res.ok || body.error) {
    // Validation errors carry the real reason per field (e.g. password rules): show that instead of the generic text.
    const fieldErrors = body.error?.details?.fieldErrors ?? {};
    const firstFieldError = Object.values(fieldErrors).find((list) => list && list.length > 0)?.[0];
    throw new ApiClientError(
      body.error?.code ?? `HTTP_${res.status}`,
      firstFieldError ?? body.error?.message ?? `Request failed (${res.status})`,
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

// ---- Staff self-service (spec 2.4 / 2.6) ----

export type ScanResultKind = 'CHECK_IN' | 'CHECK_OUT' | 'DUPLICATE_IGNORED' | 'TOO_SOON' | 'REJECTED';

export interface StaffScanResult {
  result: ScanResultKind;
  person: { id: string; name: string; employeeId: string } | null;
  locationName: string;
  /** ISO timestamp */
  at: string;
  lateMinutes: number | null;
  workedMinutes: number | null;
  earlyLeaveMinutes: number | null;
  /** Human sentence, e.g. "Checked in at 9:02 am · Sydney Office" */
  message: string;
  /** Machine code when REJECTED */
  reason?: string;
}

export type TodayStatus = 'IN' | 'OUT' | 'NOT_STARTED';

export interface AttendanceToday {
  status: TodayStatus;
  since: string | null;
  locationName: string | null;
}

export interface AttendanceSession {
  id: string;
  locationName: string;
  checkInAt: string;
  checkOutAt: string | null;
  checkInMethod: string | null;
  checkOutMethod: string | null;
  status: string;
  workedMinutes: number | null;
  lateMinutes: number | null;
  earlyLeaveMinutes: number | null;
  needsReview: boolean;
}

export interface MyAttendance {
  today: AttendanceToday;
  sessions: AttendanceSession[];
  totals: { workedMinutes: number; days: number };
}

export async function fetchMyAttendance(
  baseUrl: string,
  jwtToken: string,
  range?: { from: string; to: string }
): Promise<MyAttendance> {
  const query = range ? `?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}` : '';
  const res = await request<Partial<MyAttendance>>(baseUrl, `/api/me/attendance${query}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${jwtToken}` }
  });
  if (!res?.today?.status) {
    throw new ApiClientError('BAD_RESPONSE', 'Unexpected server response', 200);
  }
  return {
    today: res.today,
    sessions: Array.isArray(res.sessions) ? res.sessions : [],
    totals: res.totals ?? { workedMinutes: 0, days: 0 }
  };
}

export interface DoorScanRequest {
  doorCode: string;
  latitude?: number;
  longitude?: number;
  accuracyM?: number;
}

export async function submitDoorScan(baseUrl: string, jwtToken: string, body: DoorScanRequest): Promise<StaffScanResult> {
  const res = await request<StaffScanResult>(baseUrl, '/api/me/door-scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
    body: JSON.stringify(body)
  });
  if (!res?.result) {
    throw new ApiClientError('BAD_RESPONSE', 'Unexpected server response', 200);
  }
  return res;
}
