import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema.js';

/**
 * Postgres connection for the running app.
 *
 * Uses DATABASE_URL — on Supabase this should be the *Transaction pooler*
 * connection (port 6543). `prepare: false` is required because that pooler
 * (PgBouncer in transaction mode) does not support prepared statements.
 *
 * If DATABASE_URL is not set, `hasDatabase` is false and the app keeps using
 * the legacy JSON file store — nothing here throws at import time.
 */

const url = process.env.DATABASE_URL || '';
export const hasDatabase = Boolean(url);

let sql = null;
let orm = null;

if (hasDatabase) {
  sql = postgres(url, {
    prepare: false,
    ssl: 'require',
    max: Number(process.env.PG_POOL_MAX || 10),
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
  });
  orm = drizzle(sql, { schema, casing: 'snake_case' });
}

export { sql, orm };

export async function closeDatabase() {
  if (sql) await sql.end({ timeout: 5 });
}
