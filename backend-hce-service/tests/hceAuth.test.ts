import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getPool, initDatabase, resetInMemoryDb } from '../src/db/pool.js';

describe('backend-hce-service auth & HCE badge flow', () => {
  const staffId = randomUUID();
  const cardToken = 'STF_LIAM_1001';
  const email = 'liam@rfti.example';
  const activationCode = 'ACT-9482';

  beforeEach(async () => {
    await initDatabase(true);
    const pool = getPool();

    await pool.query(
      `INSERT INTO users_staff (id, rfti_employee_id, full_name, email, role, card_token, status, activation_code)
       VALUES ($1, $2, $3, $4, 'STAFF', $5, 'ACTIVE', $6)`,
      [staffId, 'RFTI-1001', 'Liam Carter', email, cardToken, activationCode]
    );

    await pool.query(
      `INSERT INTO card_credentials (id, owner_type, owner_id, credential_type, raw_value, normalized_value)
       VALUES ($1, 'STAFF', $2, 'HCE', $3, $4)`,
      [randomUUID(), staffId, cardToken, cardToken.toUpperCase()]
    );
  });

  afterEach(() => {
    resetInMemoryDb();
  });

  it('rejects invalid activation code', async () => {
    const app = createApp();
    const res = await request(app).post('/api/auth/staff-activate').send({
      email,
      activationCode: 'WRONG-CODE',
      newPassword: 'StrongPassword!2026'
    });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_ACTIVATION_CODE');
  });

  it('activates staff, logs in, fetches my-badge, and verifies kiosk NFC scan', async () => {
    const app = createApp();
    const password = 'StrongPassword!2026';

    const actRes = await request(app).post('/api/auth/staff-activate').send({
      email,
      activationCode,
      newPassword: password
    });
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.token).toBeTruthy();

    const loginRes = await request(app).post('/api/auth/login').send({
      email,
      password
    });
    expect(loginRes.status).toBe(200);
    const jwtToken = loginRes.body.data.token as string;

    const badgeRes = await request(app)
      .get('/api/auth/my-badge')
      .set('Authorization', `Bearer ${jwtToken}`);

    expect(badgeRes.status).toBe(200);
    expect(badgeRes.body.data.cardToken).toBe(cardToken);
    expect(badgeRes.body.data.rftiEmployeeId).toBe('RFTI-1001');
    expect(badgeRes.body.data.credentials).toHaveLength(1);
    expect(badgeRes.body.data.credentials[0].type).toBe('HCE');

    const scanId = randomUUID();
    const scanRes = await request(app).post('/api/kiosk/scan').send({
      card_token: cardToken,
      input_type: 'NFC',
      client_scan_id: scanId,
      scanned_at: new Date().toISOString()
    });
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.data.allow_entry).toBe(true);
    expect(scanRes.body.data.duplicate).toBe(false);

    // Idempotent replay
    const replayRes = await request(app).post('/api/kiosk/scan').send({
      card_token: cardToken,
      input_type: 'NFC',
      client_scan_id: scanId,
      scanned_at: new Date().toISOString()
    });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.duplicate).toBe(true);
  });

  it('blocks deactivated staff on my-badge and kiosk scan', async () => {
    const app = createApp();
    const password = 'StrongPassword!2026';

    const actRes = await request(app).post('/api/auth/staff-activate').send({
      email,
      activationCode,
      newPassword: password
    });
    const jwtToken = actRes.body.data.token as string;

    const pool = getPool();
    await pool.query(`UPDATE users_staff SET status = 'INACTIVE' WHERE id = $1`, [staffId]);

    const badgeRes = await request(app)
      .get('/api/auth/my-badge')
      .set('Authorization', `Bearer ${jwtToken}`);
    expect(badgeRes.status).toBe(403);
    expect(badgeRes.body.error.code).toBe('STAFF_DEACTIVATED');

    const scanRes = await request(app).post('/api/kiosk/scan').send({
      card_token: cardToken,
      input_type: 'NFC',
      client_scan_id: randomUUID(),
      scanned_at: new Date().toISOString()
    });
    expect(scanRes.status).toBe(403);
    expect(scanRes.body.error.code).toBe('STAFF_DEACTIVATED');
  });
});
