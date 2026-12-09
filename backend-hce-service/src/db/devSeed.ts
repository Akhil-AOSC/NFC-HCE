import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getPool } from './pool.js';

/**
 * Seeds isolated demo staff records into the in-memory database (pg-mem)
 * for local/Expo testing. Never called when DATABASE_URL is configured.
 */
export async function seedInMemoryDemoStaff(): Promise<void> {
  const pool = getPool();

  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM users_staff WHERE LOWER(email) = LOWER($1)`,
    ['staff.demo@rfti.local']
  );
  if (existing.rows.length > 0) {
    return;
  }

  const demoUsers = [
    {
      id: randomUUID(),
      employeeId: 'RFID-2001',
      fullName: 'Maya Patel',
      email: 'staff.demo@rfti.local',
      passwordHash: await bcrypt.hash('DemoUser!2026', 10),
      cardToken: 'STF_MAYA_2001',
      activationCode: null
    },
    {
      id: randomUUID(),
      employeeId: 'RFID-2002',
      fullName: 'Liam Carter',
      email: 'new.staff@rfti.local',
      passwordHash: null,
      cardToken: 'STF_LIAM_2002',
      activationCode: 'ACT-2026'
    }
  ];

  for (const u of demoUsers) {
    await pool.query(
      `INSERT INTO users_staff
         (id, rfti_employee_id, full_name, email, password_hash, role, card_token, status, activation_code)
       VALUES ($1, $2, $3, $4, $5, 'STAFF', $6, 'ACTIVE', $7)`,
      [u.id, u.employeeId, u.fullName, u.email, u.passwordHash, u.cardToken, u.activationCode]
    );

    for (const credType of ['HCE', 'QR'] as const) {
      await pool.query(
        `INSERT INTO card_credentials
           (id, owner_type, owner_id, credential_type, raw_value, normalized_value)
         VALUES ($1, 'STAFF', $2, $3, $4, $5)`,
        [randomUUID(), u.id, credType, u.cardToken, u.cardToken.toUpperCase()]
      );
    }
  }
}
