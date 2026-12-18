import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ensureSchema } from '../../apps/backend/dist/db/bootstrap.js';
import { createDbPool } from '../../apps/backend/dist/db/client.js';

const DB_URL = process.env.DATABASE_URL ?? 'postgres://mac@127.0.0.1:5432/multi_agent_studio';

describe('legacy TIMESTAMP forward migration', () => {
  it('restores real instants across mixed DEFAULT NOW and Drizzle Date legacy writes', async () => {
    const schema = `migration_test_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const admin = createDbPool(DB_URL);
    await admin.query(`CREATE SCHEMA "${schema}"`);
    // 固定会话时区为 Asia/Shanghai，复现旧库非 UTC 时区下混写两类墙钟时间的场景。
    const testUrl = new URL(DB_URL);
    testUrl.searchParams.set(
      'options',
      `-c search_path=${schema} -c TimeZone=Asia/Shanghai`,
    );
    const pool = createDbPool(testUrl.toString());

    const t1 = '2026-12-18T04:00:00.000Z';
    const t2 = '2026-12-18T05:30:15.123Z';
    const t3 = '2026-12-18T05:00:00.000Z';

    try {
      await ensureSchema(pool);
      // 还原成旧版无时区列，再写入两类旧数据：会话墙钟（DEFAULT NOW）与 UTC 墙钟（Drizzle new Date()）。
      await pool.query(`
        ALTER TABLE workflows ALTER COLUMN created_at TYPE TIMESTAMP USING (created_at AT TIME ZONE 'UTC');
        ALTER TABLE workflows ALTER COLUMN updated_at TYPE TIMESTAMP USING (updated_at AT TIME ZONE 'UTC');
        ALTER TABLE workflow_runs ALTER COLUMN started_at TYPE TIMESTAMP USING (started_at AT TIME ZONE 'UTC');
        ALTER TABLE workflow_runs ALTER COLUMN finished_at TYPE TIMESTAMP USING (finished_at AT TIME ZONE 'UTC');
        ALTER TABLE node_executions ALTER COLUMN started_at TYPE TIMESTAMP USING (started_at AT TIME ZONE 'UTC');
        ALTER TABLE node_executions ALTER COLUMN finished_at TYPE TIMESTAMP USING (finished_at AT TIME ZONE 'UTC');
        ALTER TABLE execution_snapshots ALTER COLUMN updated_at TYPE TIMESTAMP USING (updated_at AT TIME ZONE 'UTC');
        ALTER TABLE session_bindings ALTER COLUMN created_at TYPE TIMESTAMP USING (created_at AT TIME ZONE 'UTC');
        ALTER TABLE session_bindings ALTER COLUMN lock_expires_at TYPE TIMESTAMP USING (lock_expires_at AT TIME ZONE 'UTC');
        ALTER TABLE human_tasks ALTER COLUMN created_at TYPE TIMESTAMP USING (created_at AT TIME ZONE 'UTC');
        ALTER TABLE human_tasks ALTER COLUMN resolved_at TYPE TIMESTAMP USING (resolved_at AT TIME ZONE 'UTC');
        ALTER TABLE applications ALTER COLUMN created_at TYPE TIMESTAMP USING (created_at AT TIME ZONE 'UTC');
        ALTER TABLE applications ALTER COLUMN updated_at TYPE TIMESTAMP USING (updated_at AT TIME ZONE 'UTC');
        ALTER TABLE users ALTER COLUMN created_at TYPE TIMESTAMP USING (created_at AT TIME ZONE 'UTC');
        ALTER TABLE users ALTER COLUMN updated_at TYPE TIMESTAMP USING (updated_at AT TIME ZONE 'UTC');
        ALTER TABLE agent_registry ALTER COLUMN updated_at TYPE TIMESTAMP USING (updated_at AT TIME ZONE 'UTC');

        -- 2026-12-18 12:00:00 是 04:00Z 在上海的墙钟；05:30:15.123 是同一时刻语义的 UTC 墙钟。
        INSERT INTO workflows (id, name, draft_dsl, created_at, updated_at) VALUES
          ('wf_default', 'default', '{}', '2026-12-18 12:00:00', '2026-12-18 12:00:00'),
          ('wf_updated', 'updated', '{}', '2026-12-18 12:00:00', '2026-12-18 05:30:15.123');

        INSERT INTO workflow_runs (id, workflow_id, workflow_version_id, input_json, started_at, finished_at) VALUES
          ('run_evt', 'wf_default', 'v1', '{}', '2026-12-18 12:00:00', '2026-12-18 05:30:15.123'),
          ('run_fallback', 'wf_default', 'v1', '{}', '2026-12-18 12:00:00', NULL);

        INSERT INTO execution_events (event_id, run_id, seq, timestamp, type, payload) VALUES
          ('evt_1', 'run_evt', 3, '2026-12-18T05:30:15.123Z', 'workflow.completed', '{}');

        INSERT INTO execution_snapshots (run_id, snapshot_seq, snapshot_json, updated_at) VALUES
          ('run_evt', 3, '{}', '2026-12-18 13:00:00'),
          ('run_fallback', 1, '{}', '2026-12-18 13:00:00');

        INSERT INTO node_executions (id, run_id, node_id, attempt, status, started_at, finished_at) VALUES
          ('ne_1', 'run_evt', 'start', 1, 'succeeded', '2026-12-18 12:00:00', '2026-12-18 05:30:15.123');

        INSERT INTO human_tasks (
          id, run_id, node_id, node_label, attempt, resume_topic, prompt, form_schema, context_json, created_at, resolved_at
        ) VALUES (
          'ht_1', 'run_evt', 'start', 'Start', 1, 'resume', 'p', '[]', '{}', '2026-12-18 12:00:00', '2026-12-18 05:30:15.123'
        );

        INSERT INTO applications (id, name, workflow_id, created_at, updated_at) VALUES
          ('app_1', 'app', 'wf_default', '2026-12-18 12:00:00', '2026-12-18 05:30:15.123');

        INSERT INTO users (id, display_name, created_at, updated_at) VALUES
          ('u_default', 'U1', '2026-12-18 12:00:00', '2026-12-18 12:00:00'),
          ('u_updated', 'U2', '2026-12-18 12:00:00', '2026-12-18 05:30:15.123');

        INSERT INTO agent_registry (agent_id, name, description, source, capabilities, updated_at) VALUES
          ('agent_1', 'Agent', 'desc', 'a2a-test', '[]', '2026-12-18 05:30:15.123');

        INSERT INTO session_bindings (id, scope_key, agent_id, session_code, created_at, lock_expires_at) VALUES
          ('sb_1', 'scope', 'agent_1', 'sess', '2026-12-18 12:00:00', '2026-12-18 05:30:15.123');
      `);

      await ensureSchema(pool);

      const fmt = (rows: Array<Record<string, Date | null>>, key: string) =>
        rows.map((r) => (r[key] ? (r[key] as Date).toISOString() : null));

      const workflows = await pool.query('SELECT created_at, updated_at FROM workflows ORDER BY id');
      expect(fmt(workflows.rows, 'created_at')).toEqual([t1, t1]);
      expect(fmt(workflows.rows, 'updated_at')).toEqual([t1, t2]);

      const runs = await pool.query('SELECT started_at, finished_at FROM workflow_runs ORDER BY id');
      expect(fmt(runs.rows, 'started_at')).toEqual([t1, t1]);
      expect(fmt(runs.rows, 'finished_at')).toEqual([t2, null]);

      const snapshots = await pool.query(
        'SELECT updated_at FROM execution_snapshots ORDER BY run_id',
      );
      expect(fmt(snapshots.rows, 'updated_at')).toEqual([t2, t3]);

      const nodes = await pool.query('SELECT started_at, finished_at FROM node_executions');
      expect(fmt(nodes.rows, 'started_at')).toEqual([t1]);
      expect(fmt(nodes.rows, 'finished_at')).toEqual([t2]);

      const tasks = await pool.query('SELECT created_at, resolved_at FROM human_tasks');
      expect(fmt(tasks.rows, 'created_at')).toEqual([t1]);
      expect(fmt(tasks.rows, 'resolved_at')).toEqual([t2]);

      const apps = await pool.query('SELECT created_at, updated_at FROM applications');
      expect(fmt(apps.rows, 'created_at')).toEqual([t1]);
      expect(fmt(apps.rows, 'updated_at')).toEqual([t2]);

      const users = await pool.query('SELECT created_at, updated_at FROM users ORDER BY id');
      expect(fmt(users.rows, 'created_at')).toEqual([t1, t1]);
      expect(fmt(users.rows, 'updated_at')).toEqual([t1, t2]);

      const agents = await pool.query('SELECT updated_at FROM agent_registry');
      expect(fmt(agents.rows, 'updated_at')).toEqual([t2]);

      const bindings = await pool.query(
        'SELECT created_at, lock_expires_at FROM session_bindings',
      );
      expect(fmt(bindings.rows, 'created_at')).toEqual([t1]);
      expect(fmt(bindings.rows, 'lock_expires_at')).toEqual([t2]);

      const types = await pool.query(
        `SELECT data_type, count(*)::int AS count
         FROM information_schema.columns
         WHERE table_schema = $1 AND data_type LIKE 'timestamp%'
         GROUP BY data_type`,
        [schema],
      );
      expect(types.rows).toEqual([{ data_type: 'timestamp with time zone', count: expect.any(Number) }]);

      // 幂等：重复执行不再改变已迁移值。
      await ensureSchema(pool);
      const again = await pool.query('SELECT updated_at FROM workflows WHERE id = $1', ['wf_updated']);
      expect((again.rows[0].updated_at as Date).toISOString()).toBe(t2);
    } finally {
      await pool.end().catch(() => undefined);
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => undefined);
      await admin.end().catch(() => undefined);
    }
  });
});
