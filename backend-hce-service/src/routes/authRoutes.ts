import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getPool } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import type { AuthenticatedRequest, Role } from '../types/auth.js';

export const authRouter = Router();

const activateSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  activationCode: z.string().min(4).max(64).trim(),
  newPassword: z.string().min(8).max(128)
});

const loginSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(1)
});

function signUserToken(userId: string, role: Role): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn']
  };
  return jwt.sign({ sub: userId, role }, env.JWT_SECRET, options);
}

authRouter.post(
  '/staff-activate',
  asyncHandler(async (req, res) => {
    const body = activateSchema.parse(req.body);
    const pool = getPool();

    const userRes = await pool.query<{
      id: string;
      rfti_employee_id: string;
      full_name: string;
      email: string;
      role: Role;
      location_id: string | null;
      status: string;
      activation_code: string | null;
    }>(
      `SELECT id, rfti_employee_id, full_name, email, role, location_id, status, activation_code
       FROM users_staff WHERE LOWER(email) = LOWER($1)`,
      [body.email]
    );

    const user = userRes.rows[0];
    if (!user) {
      throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff account not found');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppError(403, 'STAFF_DEACTIVATED', 'Staff account is deactivated');
    }
    if (!user.activation_code || user.activation_code !== body.activationCode) {
      throw new AppError(401, 'INVALID_ACTIVATION_CODE', 'Invalid or expired activation code');
    }

    const passwordHash = await bcrypt.hash(body.newPassword, 10);
    await pool.query(
      `UPDATE users_staff SET password_hash = $1, activation_code = NULL WHERE id = $2`,
      [passwordHash, user.id]
    );

    const token = signUserToken(user.id, user.role);
    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          rftiEmployeeId: user.rfti_employee_id,
          fullName: user.full_name,
          email: user.email,
          role: user.role,
          locationId: user.location_id
        }
      },
      error: null
    });
  })
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const pool = getPool();

    const userRes = await pool.query<{
      id: string;
      rfti_employee_id: string;
      full_name: string;
      email: string;
      password_hash: string | null;
      role: Role;
      location_id: string | null;
      status: string;
    }>(
      `SELECT id, rfti_employee_id, full_name, email, password_hash, role, location_id, status
       FROM users_staff WHERE LOWER(email) = LOWER($1)`,
      [body.email]
    );

    const user = userRes.rows[0];
    if (!user || !user.password_hash) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppError(403, 'STAFF_DEACTIVATED', 'Staff account is deactivated');
    }

    const valid = await bcrypt.compare(body.password, user.password_hash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = signUserToken(user.id, user.role);
    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          rftiEmployeeId: user.rfti_employee_id,
          fullName: user.full_name,
          email: user.email,
          role: user.role,
          locationId: user.location_id
        }
      },
      error: null
    });
  })
);

authRouter.get(
  '/my-badge',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const pool = getPool();
    const user = req.user!;

    const staffRes = await pool.query<{
      card_token: string;
      status: string;
    }>(`SELECT card_token, status FROM users_staff WHERE id = $1`, [user.id]);

    const staff = staffRes.rows[0];
    if (!staff) {
      throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff record not found');
    }
    if (staff.status !== 'ACTIVE') {
      throw new AppError(403, 'STAFF_DEACTIVATED', 'Staff account is deactivated');
    }

    const credRes = await pool.query<{
      id: string;
      credential_type: string;
      raw_value: string;
      created_at: string;
    }>(
      `SELECT id, credential_type, raw_value, created_at
       FROM card_credentials
       WHERE owner_type = 'STAFF' AND owner_id = $1 AND revoked_at IS NULL
       ORDER BY created_at ASC`,
      [user.id]
    );

    res.json({
      success: true,
      data: {
        staffId: user.id,
        rftiEmployeeId: user.rftiEmployeeId,
        fullName: user.fullName,
        status: staff.status,
        cardToken: staff.card_token,
        credentials: credRes.rows.map((c) => ({
          id: c.id,
          type: c.credential_type,
          value: c.raw_value,
          createdAt: c.created_at
        }))
      },
      error: null
    });
  })
);
