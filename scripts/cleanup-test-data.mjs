#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

const COUNT_KEYS = [
  'applications',
  'workflows',
  'conversations',
  'workflowRuns',
  'artifacts',
  'humanTasks',
  'sessionBindings',
  'sandboxModels',
  'sandboxSkills',
  'sandboxConnectors',
  'testAgents',
];

const COUNT_LABELS = {
  applications: '应用',
  workflows: '工作流',
  conversations: '对话',
  workflowRuns: '运行',
  artifacts: '产物',
  humanTasks: '人审任务',
  sessionBindings: '会话绑定',
  sandboxModels: 'Sandbox 模型',
  sandboxSkills: 'Sandbox Skill',
  sandboxConnectors: '用户 Connector',
  testAgents: '测试 Agent',
};

function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  const fileEnv = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        fileEnv[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
      }
    }
  }
  return { ...fileEnv, ...process.env };
}

function resolveLocalDatabaseUrl() {
  const env = loadEnv();
  const raw = (env.DATABASE_URL || '').trim() || 'postgresql://127.0.0.1:5432/multi_agent_studio';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('[clean] DATABASE_URL 不是有效的 PostgreSQL 连接串，已拒绝执行');
  }
  const localHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
  const socketHost = parsed.searchParams.get('host');
  const isLocalSocket = Boolean(socketHost && socketHost.startsWith('/'));
  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    (!localHosts.has(parsed.hostname) && !isLocalSocket)
  ) {
    throw new Error(
      `[clean] 仅允许清理本地 PostgreSQL，当前 host=${parsed.hostname || 'unknown'}，已拒绝执行`,
    );
  }
  return raw;
}

function quoteSqlLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function runPsql(dbUrl, sql) {
  return execFileSync('psql', [dbUrl, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
  }).trim();
}

function readCounts(dbUrl) {
  const sql = `
SELECT json_build_object(
  'applications', (SELECT count(*) FROM applications),
  'workflows', (SELECT count(*) FROM workflows),
  'conversations', (SELECT count(*) FROM conversations),
  'workflowRuns', (SELECT count(*) FROM workflow_runs),
  'artifacts', (SELECT count(*) FROM artifacts),
  'humanTasks', (SELECT count(*) FROM human_tasks),
  'sessionBindings', (SELECT count(*) FROM session_bindings),
  'sandboxModels', (SELECT count(*) FROM sandbox_models),
  'sandboxSkills', (SELECT count(*) FROM sandbox_skills),
  'sandboxConnectors', (SELECT count(*) FROM sandbox_connectors),
  'testAgents', (SELECT count(*) FROM agent_registry WHERE agent_id LIKE 'e2e-%' OR source IN ('a2a-test', 'native'))
)::text;
`;
  return JSON.parse(runPsql(dbUrl, sql));
}

function diffCounts(before, after) {
  const deleted = {};
  for (const key of COUNT_KEYS) {
    deleted[key] = Math.max(0, Number(before[key] ?? 0) - Number(after[key] ?? 0));
  }
  return deleted;
}

function normalizeSince(since) {
  if (!since) throw new Error('[clean] 缺少清理起始时间（--since <ISO 时间>）');
  const date = new Date(since);
  if (Number.isNaN(date.getTime())) throw new Error(`[clean] 无效的时间: ${since}`);
  return date.toISOString();
}

/**
 * 清理本轮 E2E 开始后新增的数据，用于 Playwright global teardown。
 * 仅删除 created_at/started_at 晚于 since 的记录，不会影响运行前已有业务数据。
 */
export function cleanupTestDataSince(since) {
  const sinceIso = normalizeSince(since);
  const dbUrl = resolveLocalDatabaseUrl();
  const before = readCounts(dbUrl);
  const ts = quoteSqlLiteral(sinceIso);
  runPsql(
    dbUrl,
    `
BEGIN;
DELETE FROM session_bindings
 WHERE created_at >= ${ts}::timestamptz
    OR locked_by_run_id IN (SELECT id FROM workflow_runs WHERE started_at >= ${ts}::timestamptz);
DELETE FROM conversation_wakeups WHERE created_at >= ${ts}::timestamptz;
DELETE FROM sdk_session_items WHERE created_at >= ${ts}::timestamptz;
DELETE FROM sandbox_session_states WHERE updated_at >= ${ts}::timestamptz;
DELETE FROM sandbox_playground_sessions WHERE updated_at >= ${ts}::timestamptz;
DELETE FROM conversations WHERE created_at >= ${ts}::timestamptz;
DELETE FROM workflow_runs WHERE started_at >= ${ts}::timestamptz;
DELETE FROM applications WHERE created_at >= ${ts}::timestamptz;
DELETE FROM workflows WHERE created_at >= ${ts}::timestamptz;
DELETE FROM sandbox_connectors WHERE created_at >= ${ts}::timestamptz;
DELETE FROM agent_registry
 WHERE agent_id LIKE 'e2e-%'
    OR updated_at >= ${ts}::timestamptz;
COMMIT;
`,
  );
  const after = readCounts(dbUrl);
  return { mode: 'since', since: sinceIso, before, after, deleted: diffCounts(before, after) };
}

/**
 * 清空本地验收/演示残留数据，包括工作流、应用、Sandbox 用户配置与用户 Connector。
 * 系统内置资产（System Assets）由 assets/native 定义，清空后可通过 pnpm bootstrap:native 幂等重新安装；
 * 仅允许本地数据库，保留系统必要初始化数据（本地开发身份、模型供应商配置与数据库 schema）。
 */
export function resetAcceptanceData() {
  const dbUrl = resolveLocalDatabaseUrl();
  const before = readCounts(dbUrl);
  runPsql(
    dbUrl,
    `
BEGIN;
DELETE FROM session_bindings;
DELETE FROM conversation_wakeups;
DELETE FROM sdk_session_items;
DELETE FROM sandbox_session_states;
DELETE FROM sandbox_playground_sessions;
DELETE FROM conversations;
DELETE FROM workflow_runs;
DELETE FROM applications;
DELETE FROM workflows;
DELETE FROM agent_registry WHERE agent_id LIKE 'e2e-%' OR source IN ('a2a-test', 'native');
DELETE FROM sandbox_models;
DELETE FROM sandbox_skills;
DELETE FROM sandbox_connectors;
DELETE FROM users WHERE id = 'demo-end-user';
COMMIT;
`,
  );
  const after = readCounts(dbUrl);
  return { mode: 'all', since: null, before, after, deleted: diffCounts(before, after) };
}

export function formatCleanupSummary(label, result) {
  const describe = (counts) =>
    COUNT_KEYS.map((key) => `${COUNT_LABELS[key]} ${counts[key] ?? 0}`).join(' / ');
  const modeLabel =
    result.mode === 'all'
      ? '清空全部本地数据（可用 pnpm bootstrap:native 重新安装系统内置资产）'
      : `清理 ${result.since} 之后新增数据`;
  return [
    `[${label}] 模式: ${modeLabel}`,
    `[${label}] 本次清理: ${describe(result.deleted)}`,
    `[${label}] 当前余量: ${describe(result.after)}`,
  ].join('\n');
}

function usage() {
  console.log(`用法:
  node scripts/cleanup-test-data.mjs --all
  node scripts/cleanup-test-data.mjs --since <ISO 时间>

说明:
  --all              清空本地全部业务与 Sandbox 配置数据（应用、流程、对话、运行、产物、模型/Skill/Connector 等），保留系统初始化数据；可通过 pnpm bootstrap:native 重新安装系统内置资产
  --since <ISO>      仅清理指定时间之后新增的数据（Playwright global teardown 使用）`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const args = process.argv.slice(2);
    if (args.includes('--help') || args.includes('-h')) {
      usage();
      process.exit(0);
    }
    let result;
    if (args.includes('--all')) {
      result = resetAcceptanceData();
    } else {
      const sinceIndex = args.findIndex((arg) => arg === '--since' || arg.startsWith('--since='));
      if (sinceIndex === -1) {
        usage();
        process.exit(1);
      }
      const since =
        args[sinceIndex] === '--since'
          ? args[sinceIndex + 1]
          : args[sinceIndex].slice('--since='.length);
      result = cleanupTestDataSince(since);
    }
    console.log(formatCleanupSummary('clean', result));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
