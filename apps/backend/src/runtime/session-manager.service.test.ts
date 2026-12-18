import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import type { StudioDb } from '../db/client.js';
import { SessionManagerService } from './session-manager.service.js';

function setup() {
  const query = vi.fn(async () => ({}));
  const release = vi.fn();
  const connect = vi.fn(async () => ({ query, release }));
  const where = vi.fn(async () => ({}));
  const db = { update: () => ({ set: () => ({ where }) }) } as unknown as StudioDb;
  const pool = { connect } as unknown as pg.Pool;
  return { service: new SessionManagerService(db, pool), connect, where, query, release };
}

describe('session locks', () => {
  it('releases the local queue when acquiring a DB connection fails', async () => {
    const { service, connect, release } = setup();
    connect.mockRejectedValueOnce(new Error('unavailable'));
    await expect(service.withSessionLock('s', 'r1', async () => 1)).rejects.toThrow('unavailable');
    await expect(service.withSessionLock('s', 'r2', async () => 2)).resolves.toBe(2);
    expect(release).toHaveBeenCalledWith(false);
  });
  it('unlocks even when clearing lock metadata fails', async () => {
    const { service, where, query, release } = setup();
    where.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('metadata failed'));
    await expect(service.withSessionLock('s', 'r1', async () => 1)).rejects.toThrow(
      'metadata failed',
    );
    expect(query).toHaveBeenLastCalledWith('SELECT pg_advisory_unlock(hashtext($1))', ['s']);
    expect(release).toHaveBeenCalledWith(false);
  });
  it('destroys an uncertain connection rather than returning a held lock to the pool', async () => {
    const { service, query, release } = setup();
    query.mockRejectedValueOnce(new Error('connection lost'));
    await expect(service.withSessionLock('s', 'r1', async () => 1)).rejects.toThrow(
      'connection lost',
    );
    expect(release).toHaveBeenCalledWith(true);
  });
});
