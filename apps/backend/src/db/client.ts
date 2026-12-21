import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type StudioDb = NodePgDatabase<typeof schema>;

export function createDbPool(databaseUrl: string): pg.Pool {
  const parsedMax = Number(process.env.DB_POOL_MAX ?? 20);
  return new pg.Pool({
    connectionString: databaseUrl,
    max: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: true,
  });
}

export function createDrizzle(pool: pg.Pool): StudioDb {
  return drizzle(pool, { schema });
}
