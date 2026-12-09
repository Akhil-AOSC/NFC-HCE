import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

export const kioskRouter = Router();

const scanSchema = z.object({
  card_token: z.string().min(3).max(128).trim(),
  input_type: z.enum(['QR', 'RFID', 'NFC', 'HCE']),
  client_scan_id: z.string().uuid(),
  scanned_at: z.string().datetime()
});

kioskRouter.post(
  '/scan',
  asyncHandler(async (req, res) => {
    const body = scanSchema.parse(req.body);
    const pool = getPool();
    const normalized = body.card_token.toUpperCase();

    const existingTap = await pool.query<{ id: string }>(
      `SELECT id FROM card_tap_events WHERE client_scan_id = $1`,
      [body.client_scan_id]
    );

    const credRes = await pool.query<{
      owner_id: string;
      revoked_at: string | null;
    }>(
      `SELECT owner_id, revoked_at
       FROM card_credentials
       WHERE normalized_value = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [normalized]
    );

    let ownerId = credRes.rows[0]?.owner_id ?? null;
    if (credRes.rows[0]?.revoked_at) {
      throw new AppError(403, 'CREDENTIAL_REVOKED', 'Credential has been revoked');
    }

    if (!ownerId) {
      const directStaff = await pool.query<{ id: string }>(
        `SELECT id FROM users_staff WHERE UPPER(card_token) = $1`,
        [normalized]
      );
      ownerId = directStaff.rows[0]?.id ?? null;
    }

    if (!ownerId) {
      throw new AppError(404, 'CREDENTIAL_NOT_FOUND', 'Unknown badge or credential');
    }

    const staffRes = await pool.query<{
      id: string;
      rfti_employee_id: string;
      full_name: string;
      status: string;
    }>(`SELECT id, rfti_employee_id, full_name, status FROM users_staff WHERE id = $1`, [ownerId]);

    const staff = staffRes.rows[0];
    if (!staff) {
      throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found');
    }
    if (staff.status !== 'ACTIVE') {
      throw new AppError(403, 'STAFF_DEACTIVATED', 'Staff account is deactivated');
    }

    if (!existingTap.rows[0]) {
      await pool.query(
        `INSERT INTO card_tap_events (id, owner_id, card_token, input_type, client_scan_id, scanned_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), staff.id, body.card_token, body.input_type, body.client_scan_id, body.scanned_at]
      );
    }

    res.json({
      success: true,
      data: {
        allow_entry: true,
        duplicate: Boolean(existingTap.rows[0]),
        event_type: 'CHECK_IN',
        input_type: body.input_type,
        staff: {
          id: staff.id,
          rftiEmployeeId: staff.rfti_employee_id,
          fullName: staff.full_name
        }
      },
      error: null
    });
  })
);
