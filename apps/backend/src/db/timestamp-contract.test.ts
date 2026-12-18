import { describe, expect, it } from 'vitest';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import * as schema from './schema.js';

// 时间列必须使用 TIMESTAMPTZ：无时区 timestamp 会被 Drizzle 按 UTC 解析，
// 而 PostgreSQL NOW() 写入的是会话时区墙钟时间，跨时区环境会产生固定偏移。
const tables: PgTable[] = [
  schema.workflows,
  schema.workflowVersions,
  schema.workflowRuns,
  schema.nodeExecutions,
  schema.nodeAttempts,
  schema.executionSnapshots,
  schema.sessionBindings,
  schema.artifacts,
  schema.humanTasks,
  schema.agentRegistry,
  schema.applications,
  schema.conversations,
  schema.messages,
  schema.users,
  schema.attachments,
];

describe('database timestamp contract', () => {
  it('uses timestamptz for every persisted timestamp column', () => {
    const offenders: string[] = [];
    for (const table of tables) {
      const config = getTableConfig(table);
      for (const column of config.columns) {
        const sqlType = column.getSQLType();
        if (sqlType.startsWith('timestamp') && !sqlType.includes('with time zone')) {
          offenders.push(`${config.name}.${column.name}: ${sqlType}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
