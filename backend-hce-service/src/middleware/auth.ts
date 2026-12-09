import type { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getPool } from '../db/pool.js';
import type { AuthenticatedRequest, Role } from '../types/auth.js';
import { AppError, asyncHandler } from './errorHandler.js';

interface JwtPayload {
  sub: string;
  role: Role;
}

export const authenticate = asyncHandler(
  async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing bearer token');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired token');
    }

    const pool = getPool();
    const userRes = await pool.query<{
      id: string;
      rfti_employee_id: string;
      full_name: string;
      email: string;
      role: Role;
      location_id: string | null;
      status: string;
    }>(
      `SELECT id, rfti_employee_id, full_name, email, role, location_id, status
       FROM users_staff WHERE id = $1`,
      [decoded.sub]
    );

    const user = userRes.rows[0];
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'User not found');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppError(403, 'STAFF_DEACTIVATED', 'Staff account is deactivated');
    }

    req.user = {
      id: user.id,
      rftiEmployeeId: user.rfti_employee_id,
      fullName: user.full_name,
      email: user.email,
      role: user.role,
      locationId: user.location_id
    };

    next();
  }
);
