import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type StudioDb = NodePgDatabase<typeof schema>;

export function createDbPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({ connectionString: databaseUrl });
}

export function createDrizzle(pool: pg.Pool): StudioDb {
  return drizzle(pool, { schema });
}
