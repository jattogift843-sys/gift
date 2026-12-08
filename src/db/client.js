import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema.js';

/**
 * Postgres connection for the running app.
 *
 * DATABASE_URL must be set — on Supabase this is the *Transaction pooler*
 * connection (port 6543). `prepare: false` is required because that pooler
 * (PgBouncer in transaction mode) does not support prepared statements.
 */

const url = process.env.DIRECT_URL || process.env.DATABASE_URL || '';
if (!url) {
  throw new Error(
    'DATABASE_URL or DIRECT_URL is not set. Add your Supabase connection string to .env.',
  );
}

function openPool() {
  const sql = postgres(url, {
    prepare: false,
    ssl: process.env.DATABASE_SSL === 'off' ? false : 'require',
    max: Number(process.env.PG_POOL_MAX || 8),
    idle_timeout: 30,
    connect_timeout: 10,
    max_lifetime: 60 * 5,
    keep_alive: 10,
    connection: { statement_timeout: 15000 },
    onnotice: () => {},
  });

  /*
   * One query at a time on each connection. When every connection is busy the library would otherwise stack the next
   * query on top of a running one ("pipelining"), which poolers handle badly and which can leave a connection frozen.
   * Answering "false" from onexecute makes extra queries wait in line for a free connection instead.
   * (Do not use max_pipeline: 0 for this — it breaks transactions.)
   */
  const runUnsafe = sql.unsafe;
  sql.unsafe = (query, args, options) => runUnsafe(query, args, { ...options, onexecute: options?.onexecute ?? (() => false) });

  return { sql, orm: drizzle(sql, { schema, casing: 'snake_case' }) };
}

let pool = openPool();

/** Always talks to the current pool, so the pool can be replaced without restarting the server. */
export const orm = new Proxy({}, {
  get(_target, key) {
    const value = pool.orm[key];
    return typeof value === 'function' ? value.bind(pool.orm) : value;
  },
});

/** Drops every connection (frozen ones included) and starts clean. Requests still waiting on the old ones fail. */
export function resetPool() {
  const old = pool;
  pool = openPool();
  old.sql.end({ timeout: 1 }).catch(() => {});
}

/** Cheap liveness probe: resolves when the pool answers, rejects after `ms`. */
export function pingDb(ms = 8000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`database did not answer within ${ms}ms`), { code: 'DB_TIMEOUT' })), ms);
  });
  return Promise.race([pool.sql.unsafe('select 1'), timeout]).finally(() => clearTimeout(timer));
}

export async function closeDatabase() {
  await pool.sql.end({ timeout: 5 });
}
