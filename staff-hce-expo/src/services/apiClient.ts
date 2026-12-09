export interface AuthUser {
  id: string;
  rftiEmployeeId: string;
  fullName: string;
  email: string;
  role: string;
  locationId: string | null;
}

export interface BadgeInfo {
  staffId: string;
  rftiEmployeeId: string;
  fullName: string;
  status: 'ACTIVE' | 'INACTIVE';
  cardToken: string;
}

interface ApiEnvelope<T> {
  success?: boolean;
  data?: T | null;
  error?: { code?: string; message?: string } | null;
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

function unwrapPayload<T>(
  resOk: boolean,
  status: number,
  json: ApiEnvelope<T> & Partial<T>,
  fallbackCode: string
): T {
  if (!resOk || json.success === false || json.error) {
    throw new ApiClientError(
      json.error?.code ?? fallbackCode,
      json.error?.message ?? 'Request failed',
      status
    );
  }
  if (json.data !== undefined && json.data !== null) {
    return json.data;
  }
  return json as unknown as T;
}

async function postJson<T>(
  baseUrl: string,
  path: string,
  body: Record<string, unknown>
): Promise<T> {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  const json = (await res.json()) as ApiEnvelope<T> & Partial<T>;
  return unwrapPayload<T>(res.ok, res.status, json, 'REQUEST_FAILED');
}

export async function loginStaff(
  baseUrl: string,
  email: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  return postJson(baseUrl, '/api/auth/login', { email, password });
}

export async function activateStaff(
  baseUrl: string,
  email: string,
  activationCode: string,
  newPassword: string
): Promise<{ token: string; user: AuthUser }> {
  return postJson(baseUrl, '/api/auth/staff-activate', {
    email,
    activationCode,
    newPassword
  });
}

export async function fetchMyBadge(baseUrl: string, jwtToken: string): Promise<BadgeInfo> {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/auth/my-badge`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${jwtToken}` }
  });

  const json = (await res.json()) as ApiEnvelope<BadgeInfo> & Partial<BadgeInfo>;
  return unwrapPayload<BadgeInfo>(res.ok, res.status, json, 'BADGE_FETCH_FAILED');
}
