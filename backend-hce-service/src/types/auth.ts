import type { Request } from 'express';

export type Role = 'SUPER_ADMIN' | 'LOCATION_ADMIN' | 'RECEPTION' | 'STAFF';

export interface AuthUser {
  id: string;
  rftiEmployeeId: string;
  fullName: string;
  email: string;
  role: Role;
  locationId: string | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
