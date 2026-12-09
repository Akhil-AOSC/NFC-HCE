import { newDb, type IMemoryDb } from 'pg-mem';
import { Pool } from 'pg';
import { env } from '../config/env.js';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface DbClient {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users_staff (
  id UUID PRIMARY KEY,
  rfti_employee_id TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'LOCATION_ADMIN', 'RECEPTION', 'STAFF')),
  location_id UUID,
  card_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  activation_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS card_credentials (
  id UUID PRIMARY KEY,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('STAFF', 'VISITOR_CARD')),
  owner_id UUID NOT NULL,
  credential_type TEXT NOT NULL CHECK (credential_type IN ('QR', 'RFID', 'NFC', 'HCE')),
  raw_value TEXT NOT NULL,
  normalized_value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS card_tap_events (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL,
  card_token TEXT NOT NULL,
  input_type TEXT NOT NULL CHECK (input_type IN ('QR', 'RFID', 'NFC', 'HCE')),
  client_scan_id UUID,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

let activeClient: DbClient | null = null;
let memDb: IMemoryDb | null = null;

export async function initDatabase(useInMemory = !env.DATABASE_URL): Promise<DbClient> {
  if (useInMemory) {
    memDb = newDb();
    const { Pool: MemPool } = memDb.adapters.createPg();
    const pool = new MemPool();
    await pool.query(SCHEMA_SQL);
    activeClient = pool as unknown as DbClient;
    return activeClient;
  }

  const pgPool = new Pool({ connectionString: env.DATABASE_URL });
  await pgPool.query(SCHEMA_SQL);
  activeClient = pgPool as unknown as DbClient;
  return activeClient;
}

export function getPool(): DbClient {
  if (!activeClient) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return activeClient;
}

export function resetInMemoryDb(): void {
  activeClient = null;
  memDb = null;
}
