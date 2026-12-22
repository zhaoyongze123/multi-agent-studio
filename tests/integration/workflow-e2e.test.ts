import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createInitialSnapshot,
  DashboardSnapshotSchema,
  reduceExecutionEvents,
  type ExecutionEvent,
  type HumanTaskDto,
  type RunSnapshot,
} from '../../packages/contracts/dist/index.js';
import { createTestAgentApp } from '../../apps/agent-test-service/dist/main.js';
import { startBackend, type BackendHandle } from '../../apps/backend/dist/main.js';
import { createDbPool } from '../../apps/backend/dist/db/client.js';
import { seedE2eFixtures } from '../fixtures/seed-e2e-fixtures.mjs';

// Registration checks URL safety but does not call the model provider. This
// deterministic public DNS result isolates external DNS from the integration suite.
vi.mock('node:dns/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:dns/promises')>();
  return {
    ...actual,
    lookup: vi.fn(async (host: string, options: { all?: boolean }) => {
      if (host === 'api.deepseek.com') {
        const result = { address: '203.0.113.2', family: 4 };
        return options?.all ? [result] : result;
      }
      return actual.lookup(host, options);
    }),
  };
});

const TEST_AGENT_PORT = 4199;
const BACKEND_PORT = 3199;
const DB_URL = process.env.DATABASE_URL ?? 'postgres://mac@127.0.0.1:5432/multi_agent_studio';
const DBOS_DB_URL =
  process.env.DBOS_SYSTEM_DATABASE_URL ?? 'postgres://mac@127.0.0.1:5432/multi_agent_studio_dbos';

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function pollUntil<T>(
  fn: () => Promise<T>,
  predicate: (val: T) => boolean,
  timeoutMs = 25_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (predicate(val)) return val;
    await sleep(200);
  }
  throw new Error(`Timed out after ${timeoutMs}ms`);
}

describe('Customer Outbound Calc & Maintenance E2E (PostgreSQL + DBOS + A2A)', () => {
  let agentServer: Server;
  let backend: BackendHandle;
  const baseUrl = `http://127.0.0.1:${BACKEND_PORT}`;
  const agentBaseUrl = `http://127.0.0.1:${TEST_AGENT_PORT}`;

  const previousEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    previousEnv.A2A_TEST_SERVICE_URL = process.env.A2A_TEST_SERVICE_URL;
    previousEnv.DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
    process.env.DISABLE_LLM_BUSINESS_AGENTS = 'true';
    // 集成测试统一走隔离 Sandbox 主 Agent，并禁用真实模型调用保证可复现
    process.env.AGENT_PROVIDER = 'sandbox';
    process.env.A2A_TEST_SERVICE_URL = agentBaseUrl;
    delete process.env.DEEPSEEK_API_KEY;

    const agentApp = createTestAgentApp(TEST_AGENT_PORT);
    await new Promise<void>((resolve) => {
      agentServer = agentApp.listen(TEST_AGENT_PORT, '127.0.0.1', () => resolve());
    });

    backend = await startBackend({
      port: BACKEND_PORT,
      databaseUrl: DB_URL,
      systemDatabaseUrl: DBOS_DB_URL,
      a2aBaseUrl: agentBaseUrl,
    });

    // 测试预设与测试资产通过独立 Test Fixture 初始化器经正式管理 API 导入
    const seeded = await seedE2eFixtures(baseUrl, {
      testServiceUrl: agentBaseUrl,
      appIds: ['app_outbound_calc'],
    });
    expect(seeded.apps).toContain('app_outbound_calc');
    expect(seeded.workflows).toContain('wf_outbound_calc_maintenance');
  });

  afterAll(async () => {
    if (backend) await backend.close();
    if (agentServer) {
      await new Promise<void>((resolve) => agentServer.close(() => resolve()));
    }
    for (const key of ['A2A_TEST_SERVICE_URL', 'DEEPSEEK_API_KEY']) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  });

  it('discovers 3 customer A2A agents and idempotently seeds only 1 preset workflow', async () => {
    const agentsRes = await fetch(`${baseUrl}/api/agents`);
    expect(agentsRes.status).toBe(200);
    const agentsBody = (await agentsRes.json()) as {
      agents: Array<{ agentId: string }>;
      source: string;
    };
    expect(agentsBody.source).toBe('live-sandbox');
    expect(agentsBody.agents.map((a) => a.agentId)).toEqual(
      expect.arrayContaining(['data-calculation-agent', 'maintenance-agent', 'approval-agent']),
    );

    const wfRes = await fetch(`${baseUrl}/api/workflows`);
    const wfBody = (await wfRes.json()) as { workflows: Array<{ id: string }> };
    expect(wfBody.workflows.filter((w) => w.id === 'wf_outbound_calc_maintenance')).toHaveLength(1);
  });

  it('re-fetches updated outbound data after maintenance feedback, passes on v2, and triggers idempotent approval', async () => {
    const startRes = await fetch(`${baseUrl}/api/workflows/wf_outbound_calc_maintenance/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: {
          batchId: 'BATCH-2026-001',
          businessRule: '差异率 <= 2% 且无未核销异常行',
          applicant: '财务核算专员',
        },
      }),
    });
    expect(startRes.status).toBe(201);
    const { runId, workflowVersionId } = (await startRes.json()) as {
      runId: string;
      workflowVersionId: string;
    };

    const completedSnap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
        return (await r.json()) as { snapshot: RunSnapshot };
      },
      (data) => data.snapshot?.status === 'completed',
    );

    // Calc & Maintain both ran twice with dataRevision progressing 1 -> 2
    const calcAttempts = completedSnap.snapshot.nodes.nd_calc?.attempts ?? [];
    const maintainAttempts = completedSnap.snapshot.nodes.nd_maintain?.attempts ?? [];
    expect(calcAttempts).toHaveLength(2);
    expect(calcAttempts[0]?.output?.dataRevision).toBe(1);
    expect(calcAttempts[0]?.output?.discrepancyRate).toBe(0.0625);
    expect(calcAttempts[1]?.output?.dataRevision).toBe(2);
    expect(calcAttempts[1]?.output?.discrepancyRate).toBe(0);

    expect(maintainAttempts).toHaveLength(2);
    expect(maintainAttempts[0]?.output?.passed).toBe(false);
    expect(maintainAttempts[1]?.output?.passed).toBe(true);

    // Session reuse within run for calc & maintain
    expect(calcAttempts[0]?.sessionCode).toBe(calcAttempts[1]?.sessionCode);
    expect(maintainAttempts[0]?.sessionCode).toBe(maintainAttempts[1]?.sessionCode);

    // Approval node succeeded & created approvalId
    const approvalOut = completedSnap.snapshot.nodes.nd_approval?.attempts[0]?.output;
    expect(approvalOut?.approvalId).toMatch(/^APR-/);
    expect(approvalOut?.idempotentReused).toBe(false);

    // Verify idempotent protection on mock approval system using same idempotencyKey
    const idempRes = await fetch(`${agentBaseUrl}/mock-systems/approvals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: `${runId}:nd_approval:1`,
        batchId: 'BATCH-2026-001',
        runId,
      }),
    });
    const idempBody = (await idempRes.json()) as { approvalId: string; idempotentReused: boolean };
    expect(idempBody.idempotentReused).toBe(true);
    expect(idempBody.approvalId).toBe(approvalOut?.approvalId);

    // Verify monotonic seq & pure replay
    const eventsRes = await fetch(`${baseUrl}/api/runs/${runId}/events/history?afterSeq=0`);
    const { events } = (await eventsRes.json()) as { events: ExecutionEvent[] };
    for (let i = 0; i < events.length; i++) {
      expect(events[i]!.seq).toBe(i + 1);
    }
    const replayed = reduceExecutionEvents(
      createInitialSnapshot(runId, 'wf_outbound_calc_maintenance', workflowVersionId),
      events,
    );
    expect(replayed.status).toBe('completed');
    expect(replayed.nodes.nd_calc?.attempts).toHaveLength(2);

    // Verify real artifact download endpoint
    expect(completedSnap.snapshot.artifacts.length).toBeGreaterThan(0);
    const firstArt = completedSnap.snapshot.artifacts[0]!;
    const dlRes = await fetch(
      `${baseUrl}/api/runs/${runId}/artifacts/${firstArt.artifactId}/download`,
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-disposition')).toContain('attachment');
    const dlBody = await dlRes.text();
    expect(dlBody.length).toBeGreaterThan(0);
  });

  it('suspends for human intervention when max rework loops are exceeded (BATCH-MAX-LOOP)', async () => {
    const startRes = await fetch(`${baseUrl}/api/workflows/wf_outbound_calc_maintenance/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: {
          batchId: 'BATCH-MAX-LOOP',
          businessRule: '差异率 <= 2% 且无未核销异常行',
          applicant: '异常巡检员',
        },
      }),
    });
    expect(startRes.status).toBe(201);
    const { runId } = (await startRes.json()) as { runId: string };

    const waitingSnap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
        return (await r.json()) as { snapshot: RunSnapshot };
      },
      (data) => data.snapshot?.status === 'waiting_human',
    );

    // 1 initial + 2 reworks = 3 attempts
    expect(waitingSnap.snapshot.nodes.nd_calc?.attempts).toHaveLength(3);
    expect(waitingSnap.snapshot.nodes.nd_maintain?.attempts).toHaveLength(3);
    expect(waitingSnap.snapshot.nodes.nd_human_escalate?.status).toBe('waiting_human');

    const tasksRes = await fetch(`${baseUrl}/api/human-tasks?runId=${runId}`);
    const tasksBody = (await tasksRes.json()) as { tasks: Array<HumanTaskDto & { id?: string }> };
    expect(tasksBody.tasks.every((t) => t.runId === runId)).toBe(true);
    const pendingTask = tasksBody.tasks.find((t) => t.runId === runId && t.status === 'pending');
    expect(pendingTask).toBeDefined();
    const taskId = (pendingTask as { id?: string; taskId?: string }).id ?? pendingTask!.taskId;

    // Concurrent resolve protection: only 1 succeeds (201), the other receives 409 Conflict
    const [resA, resB] = await Promise.all([
      fetch(`${baseUrl}/api/human-tasks/${taskId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          response: { decision: '人工线下调账后放行', comment: '已确认仓管补录差异' },
        }),
      }),
      fetch(`${baseUrl}/api/human-tasks/${taskId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          response: { decision: '重复提交测试', comment: '并发请求' },
        }),
      }),
    ]);
    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const completedSnap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
        return (await r.json()) as { snapshot: RunSnapshot };
      },
      (data) => data.snapshot?.status === 'completed',
    );
    expect(completedSnap.snapshot.nodes.nd_end?.status).toBe('succeeded');
  });

  it('serves a consistent Dashboard read model beyond the 50-row list limit', async () => {
    const pool = createDbPool(DB_URL);
    const fixtureId = `dashboard_test_${randomUUID()}`;
    const versionId = `${fixtureId}_version`;
    const waitingRun = `${fixtureId}_waiting`;
    const failedRun = `${fixtureId}_failed`;
    const oldFailedRun = `${fixtureId}_old_failed`;

    async function dashboard() {
      const res = await fetch(`${baseUrl}/api/dashboard`);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toContain('no-store');
      return DashboardSnapshotSchema.parse(await res.json());
    }

    try {
      const before = await dashboard();
      const publishedDsl = JSON.stringify({
        meta: { name: '已发布业务名称', description: '已发布业务描述' },
      });
      const draftDsl = JSON.stringify({ meta: { name: '尚未发布的草稿名称' } });
      await pool.query(
        'INSERT INTO workflows (id, name, status, draft_dsl, published_version_id) VALUES ($1, $2, $3, $4::jsonb, $5)',
        [fixtureId, '尚未发布的草稿名称', 'published', draftDsl, versionId],
      );
      await pool.query(
        'INSERT INTO workflow_versions (id, workflow_id, version_number, dsl_json) VALUES ($1, $2, $3, $4::jsonb)',
        [versionId, fixtureId, 3, publishedDsl],
      );
      await pool.query(
        "INSERT INTO workflow_runs (id, workflow_id, workflow_version_id, status, input_json, started_at) VALUES ($1, $4, $5, $6, $7::jsonb, now()), ($2, $4, $5, $8, $7::jsonb, now()), ($3, $4, $5, $8, $7::jsonb, now() - interval '2 days')",
        [
          waitingRun,
          failedRun,
          oldFailedRun,
          fixtureId,
          versionId,
          'waiting_human',
          '{"secret":"not-for-dashboard"}',
          'failed',
        ],
      );
      await pool.query(
        `INSERT INTO human_tasks (id, run_id, node_id, node_label, attempt, resume_topic, status, prompt, form_schema, context_json, created_at)
         SELECT $1 || ':' || n::text, $2, 'fixture-node', '待核验', 1, 'fixture', 'pending', 'not-for-dashboard', '[]'::jsonb, '{}'::jsonb,
         timestamp '2000-01-01' + n * interval '1 second' FROM generate_series(1, 55) AS n`,
        [fixtureId, waitingRun],
      );

      const result = await dashboard();
      expect(result.counts.pendingTasks).toBe(before.counts.pendingTasks + 55);
      expect(result.counts.activeRuns).toBe(before.counts.activeRuns + 1);
      expect(result.counts.failedStartedLast24h).toBe(before.counts.failedStartedLast24h + 1);
      expect(result.counts.publishedWorkflows).toBe(before.counts.publishedWorkflows + 1);
      expect(result.pendingTasks).toHaveLength(5);
      expect(result.pendingTasks.map((task) => task.taskId)).toEqual(
        Array.from({ length: 5 }, (_, i) => `${fixtureId}:${i + 1}`),
      );
      expect(result.publishedWorkflows.find((wf) => wf.workflowId === fixtureId)).toMatchObject({
        name: '已发布业务名称',
        versionNumber: 3,
      });
      expect(result.recentRuns.find((run) => run.runId === waitingRun)).toMatchObject({
        workflowName: '已发布业务名称',
        versionNumber: 3,
        status: 'waiting_human',
      });
      expect(JSON.stringify(result)).not.toContain('尚未发布的草稿名称');
      expect(JSON.stringify(result)).not.toContain('not-for-dashboard');
    } finally {
      await pool.query('DELETE FROM workflow_runs WHERE workflow_id = $1', [fixtureId]);
      await pool.query('DELETE FROM workflows WHERE id = $1', [fixtureId]);
      await pool.end();
    }
  });

  it('creates conversation, persists user/assistant messages, and triggers real run bound to application', async () => {
    const appsRes = await fetch(`${baseUrl}/api/applications?status=published`);
    expect(appsRes.status).toBe(200);
    const appsData = (await appsRes.json()) as {
      applications: Array<{ id: string; workflowId: string; status: string }>;
    };
    const defaultApp = appsData.applications.find((a) => a.id === 'app_outbound_calc');
    expect(defaultApp).toBeDefined();
    expect(defaultApp?.status).toBe('published');

    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '集成测试会话' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string; applicationId: string; title: string };
    expect(conv.applicationId).toBe('app_outbound_calc');

    const pool = createDbPool(DB_URL);
    let createdRunId: string | undefined;
    try {
      const msgRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请核算出库批次 BATCH-2026-PORTAL',
          input: { batchId: 'BATCH-2026-PORTAL', businessRule: '差异率 <= 2%' },
        }),
      });
      expect(msgRes.status).toBe(201);
      const sent = (await msgRes.json()) as {
        userMessage: { id: string; role: string; content: string; runId: string | null };
        assistantMessage: { id: string; role: string; runId: string | null };
        run: { runId: string };
      };
      createdRunId = sent.run.runId;
      expect(sent.userMessage.role).toBe('user');
      expect(sent.userMessage.runId).toBeNull();
      expect(sent.assistantMessage.role).toBe('assistant');
      expect(sent.assistantMessage.runId).toBe(sent.run.runId);

      const historyRes = await fetch(`${baseUrl}/api/conversations/${conv.id}`);
      expect(historyRes.status).toBe(200);
      const history = (await historyRes.json()) as {
        conversation: { id: string };
        messages: Array<{ id: string; role: string; runId: string | null; createdAt: string }>;
      };
      expect(history.messages).toHaveLength(2);
      expect(history.messages[1]?.runId).toBe(sent.run.runId);
      // 序列化时间必须是真实时刻（可被 Date 解析且接近当前时间），避免无时区列导致的固定偏移
      for (const message of history.messages) {
        const createdMs = Date.parse(message.createdAt);
        expect(Number.isFinite(createdMs)).toBe(true);
        expect(Math.abs(Date.now() - createdMs)).toBeLessThan(60_000);
      }
      const columnType = await pool.query(
        "SELECT data_type FROM information_schema.columns WHERE table_name = 'messages' AND column_name = 'created_at'",
      );
      expect(columnType.rows[0]?.data_type).toBe('timestamp with time zone');

      const runRow = await pool.query(
        'SELECT application_id, conversation_id, trigger_source FROM workflow_runs WHERE id = $1',
        [sent.run.runId],
      );
      expect(runRow.rows[0]).toEqual({
        application_id: 'app_outbound_calc',
        conversation_id: conv.id,
        trigger_source: 'portal',
      });

      // Wait for the triggered run to settle before cleaning up workflow_runs
      for (let i = 0; i < 40; i += 1) {
        const snapRes = await fetch(`${baseUrl}/api/runs/${sent.run.runId}/snapshot`);
        const body = (await snapRes.json()) as { snapshot: { status: string } };
        if (
          body.snapshot.status === 'completed' ||
          body.snapshot.status === 'failed' ||
          body.snapshot.status === 'waiting_human'
        ) {
          break;
        }
        await sleep(250);
      }
    } finally {
      if (createdRunId) {
        await pool.query('DELETE FROM workflow_runs WHERE id = $1', [createdRunId]);
      }
      await pool.query('DELETE FROM conversations WHERE id = $1', [conv.id]);
      await pool.end();
    }
  });

  it('resolves and persists message references, forwards them to the main agent, and reads legacy messages', async () => {
    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '引用契约集成测试' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string };
    const pool = createDbPool(DB_URL);
    try {
      const firstRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '你好' }),
      });
      expect(firstRes.status).toBe(201);
      const first = (await firstRes.json()) as {
        userMessage: { id: string; references?: unknown[]; intent?: string };
        assistantMessage: { id: string; content: string; references?: unknown[]; intent?: string };
      };
      expect(first.userMessage.intent).toBe('ask');
      expect(first.userMessage.references).toEqual([]);
      expect(first.assistantMessage.content).toContain('主智能体助手');

      // 旧版本消息数据：metadata 仅含业务字段，读取时兼容为空引用 + ask 意图
      await pool.query(
        `INSERT INTO messages (id, conversation_id, role, content, metadata)
         VALUES ($1, $2, 'user', '历史消息', $3::jsonb)`,
        ['msg_legacy_ref_test', conv.id, JSON.stringify({ batchId: 'BATCH-OLD' })],
      );

      // 带 Markdown 格式的助手消息：从渲染文本划选的纯文本摘录应通过校验（去除格式符与空白后匹配）
      await pool.query(
        `INSERT INTO messages (id, conversation_id, role, content, metadata)
         VALUES ($1, $2, 'assistant', $3, $4::jsonb)`,
        [
          'msg_md_quote_test',
          conv.id,
          '核验结论：差异率为 **0.00%**，符合规则。',
          JSON.stringify({
            status: 'completed',
            parts: [{ kind: 'text', id: 'part_md', text: '核验结论：差异率为 **0.00%**，符合规则。' }],
          }),
        ],
      );
      const mdRefRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请解释这段内容',
          intent: 'explain',
          references: [
            {
              id: 'ref_md_1',
              kind: 'message',
              sourceId: 'msg_md_quote_test',
              excerpt: '差异率为 0.00%',
            },
          ],
        }),
      });
      expect(mdRefRes.status).toBe(201);
      const mdRefSent = (await mdRefRes.json()) as {
        userMessage: { references: Array<{ excerpt?: string }> };
      };
      expect(mdRefSent.userMessage.references[0]?.excerpt).toBe('差异率为 0.00%');

      const refRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请解释这段内容',
          intent: 'explain',
          references: [
            {
              id: 'ref_msg_1',
              kind: 'message',
              sourceId: first.assistantMessage.id,
              excerpt: '主智能体助手',
            },
          ],
        }),
      });
      expect(refRes.status).toBe(201);
      const refSent = (await refRes.json()) as {
        userMessage: {
          references: Array<{
            id?: string;
            kind: string;
            sourceId: string;
            label?: string;
            excerpt?: string;
          }>;
          intent: string;
        };
        assistantMessage: { content: string };
        run: unknown;
      };
      expect(refSent.userMessage.intent).toBe('explain');
      expect(refSent.userMessage.references).toHaveLength(1);
      expect(refSent.userMessage.references[0]).toMatchObject({
        id: 'ref_msg_1',
        kind: 'message',
        sourceId: first.assistantMessage.id,
        label: '历史回答片段',
      });
      expect(refSent.userMessage.references[0]?.excerpt).toContain('主智能体助手');
      expect(refSent.run).toBeNull();
      // 引用内容实际进入主 Agent 输入：Sandbox 确定性只读响应直接引用摘录作答
      expect(refSent.assistantMessage.content).toContain('主智能体助手');
      expect(refSent.assistantMessage.content).toContain('只读');

      const historyRes = await fetch(`${baseUrl}/api/conversations/${conv.id}`);
      expect(historyRes.status).toBe(200);
      const history = (await historyRes.json()) as {
        messages: Array<{
          id: string;
          role: string;
          content: string;
          references?: unknown[];
          intent?: string;
        }>;
      };
      const legacy = history.messages.find((m) => m.id === 'msg_legacy_ref_test');
      expect(legacy).toBeDefined();
      expect(legacy?.references).toEqual([]);
      expect(legacy?.intent).toBe('ask');
      const refUser = history.messages.find((m) => m.intent === 'explain');
      expect(refUser?.references).toHaveLength(1);
    } finally {
      await pool.query('DELETE FROM conversations WHERE id = $1', [conv.id]);
      await pool.end();
    }
  });

  it('rejects forged, mismatched or cross-conversation references without writing messages', async () => {
    const createConv = async (title: string) => {
      const res = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      expect(res.status).toBe(201);
      return (await res.json()) as { id: string };
    };
    const conv1 = await createConv('引用校验会话1');
    const conv2 = await createConv('引用校验会话2');
    const pool = createDbPool(DB_URL);
    try {
      const seedRes = await fetch(`${baseUrl}/api/conversations/${conv2.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '你好' }),
      });
      expect(seedRes.status).toBe(201);
      const seed = (await seedRes.json()) as { userMessage: { id: string } };

      const attRes = await fetch(`${baseUrl}/api/conversations/${conv2.id}/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'other.csv', mimeType: 'text/csv', contentText: 'a,b\n1,2' }),
      });
      expect(attRes.status).toBe(201);
      const otherAttachment = (await attRes.json()) as { id: string };

      const ownRes = await fetch(`${baseUrl}/api/conversations/${conv1.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '你好' }),
      });
      expect(ownRes.status).toBe(201);
      const own = (await ownRes.json()) as { userMessage: { id: string } };

      const sendRef = (references: unknown[]) =>
        fetch(`${baseUrl}/api/conversations/${conv1.id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: '请解释', intent: 'explain', references }),
        });

      // 伪造 / 其他会话 / 不存在的引用资源一律拒绝
      expect((await sendRef([{ kind: 'message', sourceId: 'msg_does_not_exist' }])).status).toBe(400);
      expect((await sendRef([{ kind: 'message', sourceId: seed.userMessage.id }])).status).toBe(400);
      expect((await sendRef([{ kind: 'artifact', sourceId: 'art_missing' }])).status).toBe(400);
      expect((await sendRef([{ kind: 'run', sourceId: 'run_missing' }])).status).toBe(400);
      expect(
        (await sendRef([{ kind: 'attachment', sourceId: otherAttachment.id }])).status,
      ).toBe(400);

      // 引用摘录与原始消息不一致：拒绝而不是静默替换内容
      const forgedExcerpt = await sendRef([
        { kind: 'message', sourceId: own.userMessage.id, excerpt: '并不存在的伪造摘录' },
      ]);
      expect(forgedExcerpt.status).toBe(400);

      const countRes = await pool.query(
        'SELECT COUNT(*)::int AS count FROM messages WHERE conversation_id = $1',
        [conv1.id],
      );
      // conv1 只有 own 请求写入的 user + assistant 两条消息，被拒绝的引用请求不落库
      expect(countRes.rows[0]?.count).toBe(2);
    } finally {
      await pool.query('DELETE FROM conversations WHERE id = ANY($1::text[])', [[conv1.id, conv2.id]]);
      await pool.end();
    }
  });

  it('enforces object-level authorization for conversations, SSE, messages, attachments and runs', async () => {
    const headersA = {
      'Content-Type': 'application/json',
      'x-workbench-user-id': 'it_user_a',
      'x-dev-role': 'end_user',
    };
    const headersB = {
      'Content-Type': 'application/json',
      'x-workbench-user-id': 'it_user_b',
      'x-dev-role': 'end_user',
    };
    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ title: '用户A私有会话' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string };
    const pool = createDbPool(DB_URL);
    let createdRunId: string | undefined;
    try {
      const attRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/attachments`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({ name: 'private.csv', mimeType: 'text/csv', contentText: 'x\n1' }),
      });
      expect(attRes.status).toBe(201);
      const att = (await attRes.json()) as { id: string };

      const listB = await fetch(
        `${baseUrl}/api/applications/app_outbound_calc/conversations`,
        { headers: headersB },
      );
      expect(listB.status).toBe(200);
      const listBody = (await listB.json()) as { conversations: Array<{ id: string }> };
      expect(listBody.conversations.some((c) => c.id === conv.id)).toBe(false);

      expect(
        (await fetch(`${baseUrl}/api/conversations/${conv.id}`, { headers: headersB })).status,
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
            method: 'POST',
            headers: headersB,
            body: JSON.stringify({ content: '越权发送' }),
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/conversations/${conv.id}/stream`, {
            headers: headersB,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/conversations/${conv.id}/attachments`, {
            headers: headersB,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/conversations/${conv.id}/attachments/${att.id}`, {
            headers: headersB,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/conversations/${conv.id}/attachments/${att.id}/download`, {
            headers: headersB,
          })
        ).status,
      ).toBe(403);

      const runRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          content: '请核算出库批次 BATCH-2026-AUTH',
          input: { batchId: 'BATCH-2026-AUTH', businessRule: '差异率 <= 2%' },
        }),
      });
      expect(runRes.status).toBe(201);
      const runBody = (await runRes.json()) as { run: { runId: string } };
      createdRunId = runBody.run.runId;
      expect(
        (await fetch(`${baseUrl}/api/runs/${createdRunId}/snapshot`, { headers: headersB })).status,
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}/api/runs/${createdRunId}/artifacts`, { headers: headersB })).status,
      ).toBe(403);
    } finally {
      if (createdRunId) {
        for (let i = 0; i < 40; i += 1) {
          const snapRes = await fetch(`${baseUrl}/api/runs/${createdRunId}/snapshot`);
          const body = (await snapRes.json()) as { snapshot?: { status: string } };
          if (
            body.snapshot &&
            ['completed', 'failed', 'waiting_human'].includes(body.snapshot.status)
          ) {
            break;
          }
          await sleep(250);
        }
        await pool.query('DELETE FROM workflow_runs WHERE id = $1', [createdRunId]);
      }
      await pool.query('DELETE FROM conversations WHERE id = $1', [conv.id]);
      await pool.end();
    }
  });

  it('deduplicates repeated sends with the same clientRequestId and starts only one run', async () => {
    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '幂等发送集成测试' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string };
    const pool = createDbPool(DB_URL);
    try {
      const payload = {
        content: '请核算出库批次 BATCH-2026-IDEM',
        input: { batchId: 'BATCH-2026-IDEM', businessRule: '差异率 <= 2%' },
        clientRequestId: 'it-idem-req-0001',
      };
      const firstRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(firstRes.status).toBe(201);
      const first = (await firstRes.json()) as {
        userMessage: { id: string };
        assistantMessage: { id: string; runId: string | null };
        run: { runId: string } | null;
      };
      expect(first.run?.runId).toBeTruthy();

      const secondRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(secondRes.status).toBe(201);
      const second = (await secondRes.json()) as typeof first;
      expect(second.userMessage.id).toBe(first.userMessage.id);
      expect(second.assistantMessage.id).toBe(first.assistantMessage.id);
      expect(second.run?.runId).toBe(first.run?.runId);

      const msgCount = await pool.query(
        'SELECT COUNT(*)::int AS count FROM messages WHERE conversation_id = $1',
        [conv.id],
      );
      expect(msgCount.rows[0]?.count).toBe(2);
      const runCount = await pool.query(
        'SELECT COUNT(*)::int AS count FROM workflow_runs WHERE conversation_id = $1',
        [conv.id],
      );
      expect(runCount.rows[0]?.count).toBe(1);
      const triggered = await pool.query(
        'SELECT triggered_by_message_id FROM workflow_runs WHERE id = $1',
        [first.run?.runId],
      );
      expect(triggered.rows[0]?.triggered_by_message_id).toBe(first.userMessage.id);

      // 并发重复提交：只允许落一条消息与一次任务（另一请求复用结果或返回处理中冲突）
      const concurrentPayload = {
        content: '请核算出库批次 BATCH-2026-IDEM2',
        input: { batchId: 'BATCH-2026-IDEM2', businessRule: '差异率 <= 2%' },
        clientRequestId: 'it-idem-req-0002',
      };
      const [c1, c2] = await Promise.all([
        fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(concurrentPayload),
        }),
        fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(concurrentPayload),
        }),
      ]);
      expect([c1.status, c2.status].every((status) => status === 201 || status === 409)).toBe(true);
      expect([c1.status, c2.status].includes(201)).toBe(true);
      const msgCount2 = await pool.query(
        'SELECT COUNT(*)::int AS count FROM messages WHERE conversation_id = $1',
        [conv.id],
      );
      expect(msgCount2.rows[0]?.count).toBe(4);
      const runRows = await pool.query(
        'SELECT id FROM workflow_runs WHERE conversation_id = $1',
        [conv.id],
      );
      expect(runRows.rows).toHaveLength(2);
    } finally {
      const runRows = await pool.query(
        'SELECT id FROM workflow_runs WHERE conversation_id = $1',
        [conv.id],
      );
      for (const row of runRows.rows as Array<{ id: string }>) {
        for (let i = 0; i < 40; i += 1) {
          const snapRes = await fetch(`${baseUrl}/api/runs/${row.id}/snapshot`);
          const body = (await snapRes.json()) as { snapshot?: { status: string } };
          if (
            body.snapshot &&
            ['completed', 'failed', 'waiting_human'].includes(body.snapshot.status)
          ) {
            break;
          }
          await sleep(250);
        }
        await pool.query('DELETE FROM workflow_runs WHERE id = $1', [row.id]);
      }
      await pool.query('DELETE FROM conversations WHERE id = $1', [conv.id]);
      await pool.end();
    }
  });

  it('blocks business side effects for read-only intents', async () => {
    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '只读意图集成测试' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string };
    const pool = createDbPool(DB_URL);
    try {
      // 只读意图携带结构化执行输入：直接拒绝，避免绕过主 Agent 直接启动工作流
      const badRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请解释',
          intent: 'explain',
          input: { batchId: 'BATCH-2026-RO' },
        }),
      });
      expect(badRes.status).toBe(400);

      // 只读意图下模型兜底会选择启动工作流，但执行器必须拦截，不产生 Run 或业务副作用
      const roRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '请核算出库批次 BATCH-2026-RO', intent: 'explain' }),
      });
      expect(roRes.status).toBe(201);
      const roBody = (await roRes.json()) as {
        assistantMessage: { content: string };
        run: unknown;
      };
      expect(roBody.run).toBeNull();
      expect(roBody.assistantMessage.content).toContain('只读');

      const runCount = await pool.query(
        'SELECT COUNT(*)::int AS count FROM workflow_runs WHERE conversation_id = $1',
        [conv.id],
      );
      expect(runCount.rows[0]?.count).toBe(0);
      const msgCount = await pool.query(
        'SELECT COUNT(*)::int AS count FROM messages WHERE conversation_id = $1',
        [conv.id],
      );
      expect(msgCount.rows[0]?.count).toBe(2);
    } finally {
      await pool.query('DELETE FROM conversations WHERE id = $1', [conv.id]);
      await pool.end();
    }
  });

  it('persists real run citations and async suggested followups, validates source followups and execute confirmation', async () => {
    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '证据溯源与推荐追问集成测试' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string };
    const pool = createDbPool(DB_URL);

    type CitationPart = {
      kind: string;
      id: string;
      refType?: string;
      label?: string;
      runId?: string;
      nodeId?: string;
      invocationId?: string;
      artifactId?: string;
      version?: number;
      locator?: Record<string, unknown>;
      excerpt?: string;
    };
    type ApiMessage = {
      id: string;
      role: string;
      content: string;
      intent?: string;
      runId?: string | null;
      metadata?: Record<string, unknown> & { parts?: CitationPart[] };
      references?: Array<Record<string, unknown>>;
      suggestedFollowups?: Array<{
        id: string;
        label: string;
        prompt: string;
        intent: string;
        references?: Array<Record<string, unknown>>;
      }>;
    };
    const fetchDetail = async () => {
      const res = await fetch(`${baseUrl}/api/conversations/${conv.id}`);
      expect(res.status).toBe(200);
      return (await res.json()) as { messages: ApiMessage[] };
    };

    try {
      // 1. 显式结构化输入启动真实工作流（不依赖模型话术）
      const sendRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请核算出库批次 BATCH-2026-EVID',
          input: { batchId: 'BATCH-2026-EVID', businessRule: '差异率 <= 2%' },
        }),
      });
      expect(sendRes.status).toBe(201);
      const sent = (await sendRes.json()) as {
        assistantMessage: { id: string; suggestedFollowups?: unknown[] };
        run: { runId: string } | null;
      };
      expect(sent.run?.runId).toBeTruthy();
      const runId = sent.run!.runId;
      // 主回答返回时推荐追问尚未生成（异步补充，不阻塞主回答）
      expect(sent.assistantMessage.suggestedFollowups ?? []).toEqual([]);

      // 2. 等待异步结果汇报完成，校验服务端基于真实执行结果生成的来源引用
      const withSummary = await pollUntil(
        fetchDetail,
        (detail) =>
          detail.messages.some(
            (m) =>
              m.role === 'assistant' &&
              m.metadata?.kind === 'wakeup_summary' &&
              m.metadata?.status === 'completed',
          ),
        40_000,
      );
      const summary = withSummary.messages.find(
        (m) => m.role === 'assistant' && m.metadata?.kind === 'wakeup_summary',
      )!;
      const citations = (summary.metadata?.parts ?? []).filter((p) => p.kind === 'citation');
      expect(citations.length).toBeGreaterThan(0);

      const executionCitations = citations.filter((c) => c.refType === 'execution');
      expect(executionCitations.length).toBeGreaterThan(0);
      expect(executionCitations.every((c) => c.runId === runId)).toBe(true);
      expect(
        executionCitations.some((c) => c.nodeId === 'nd_calc' && Boolean(c.invocationId)),
      ).toBe(true);

      const artifactCitation = citations.find((c) => c.refType === 'artifact');
      expect(artifactCitation).toBeTruthy();
      expect(artifactCitation?.artifactId).toBeTruthy();
      expect(artifactCitation?.version).toBeGreaterThanOrEqual(1);
      expect(artifactCitation?.locator).toBeTruthy();
      const artifactRow = await pool.query(
        'SELECT id, run_id, name, version FROM artifacts WHERE id = $1',
        [artifactCitation!.artifactId],
      );
      expect(artifactRow.rows[0]?.run_id).toBe(runId);
      expect(artifactRow.rows[0]?.version).toBe(artifactCitation!.version);

      // 3. 推荐追问异步持久化：最多三条、非空、包含只读与执行类追问，且不产生额外工作流
      const withFollowups = await pollUntil(
        fetchDetail,
        (detail) => {
          const fresh = detail.messages.find((m) => m.id === summary.id);
          return (fresh?.suggestedFollowups?.length ?? 0) > 0;
        },
        10_000,
      );
      const freshSummary = withFollowups.messages.find((m) => m.id === summary.id)!;
      const followups = freshSummary.suggestedFollowups ?? [];
      expect(followups.length).toBeGreaterThan(0);
      expect(followups.length).toBeLessThanOrEqual(3);
      expect(followups.every((f) => f.label.trim() && f.prompt.trim())).toBe(true);
      expect(followups.every((f) => f.intent !== 'execute')).toBe(true);
      const runCountBeforeFollowup = await pool.query(
        'SELECT COUNT(*)::int AS count FROM workflow_runs WHERE conversation_id = $1',
        [conv.id],
      );
      expect(runCountBeforeFollowup.rows[0]?.count).toBe(1);

      // 4. 来源追问：将真实产物引用转为 ContextReference 发送，服务端校验版本与定位，不触发新 Run
      const askRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `请基于来源「${artifactCitation!.label}」说明判断依据。`,
          intent: 'explain',
          references: [
            {
              id: 'ref_src_artifact',
              kind: 'artifact',
              sourceId: artifactCitation!.artifactId,
              runId,
              version: artifactCitation!.version,
              locator: artifactCitation!.locator,
              excerpt: artifactCitation!.excerpt,
            },
          ],
        }),
      });
      expect(askRes.status).toBe(201);
      const askBody = (await askRes.json()) as {
        userMessage: { intent?: string; references?: Array<Record<string, unknown>> };
        assistantMessage: { content: string };
        run: unknown;
      };
      expect(askBody.run).toBeNull();
      expect(askBody.userMessage.intent).toBe('explain');
      expect(askBody.userMessage.references?.[0]).toMatchObject({
        kind: 'artifact',
        sourceId: artifactCitation!.artifactId,
        version: artifactCitation!.version,
      });
      // 引用实际进入主 Agent 输入（Sandbox 只读兜底直接使用引用标签/摘录）
      expect(askBody.assistantMessage.content).toContain('只读');

      // 5. 无效来源（版本不符/伪造 Run）被真实拒绝，不静默替换
      const badVersionRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请解释',
          intent: 'explain',
          references: [
            {
              kind: 'artifact',
              sourceId: artifactCitation!.artifactId,
              version: (artifactCitation!.version ?? 1) + 99,
            },
          ],
        }),
      });
      expect(badVersionRes.status).toBe(400);
      const forgedRunRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请解释',
          intent: 'explain',
          references: [{ kind: 'run', sourceId: 'run_forged_does_not_exist' }],
        }),
      });
      expect(forgedRunRes.status).toBe(400);

      // 6. 执行类追问未确认必须拒绝且不落库；确认后才接受
      const executePrompt = '请基于本次执行结果重新发起核验流程。';
      const executeReferences = [{ kind: 'run', sourceId: runId }];
      const messagesBeforeExecute = (await fetchDetail()).messages.length;
      const unconfirmedRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: executePrompt,
          intent: 'execute',
          references: executeReferences,
        }),
      });
      expect(unconfirmedRes.status).toBe(400);
      expect((await fetchDetail()).messages.length).toBe(messagesBeforeExecute);

      const confirmedRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: executePrompt,
          intent: 'execute',
          confirmed: true,
          references: executeReferences,
        }),
      });
      expect(confirmedRes.status).toBe(201);
      const confirmedBody = (await confirmedRes.json()) as {
        userMessage: { intent?: string };
        run: { runId: string } | null;
      };
      expect(confirmedBody.userMessage.intent).toBe('execute');
      if (confirmedBody.run?.runId) {
        await fetch(`${baseUrl}/api/runs/${confirmedBody.run.runId}/cancel`, { method: 'POST' });
      }
    } finally {
      await pool.query('DELETE FROM workflow_runs WHERE conversation_id = $1', [conv.id]);
      await pool.query('DELETE FROM conversations WHERE id = $1', [conv.id]);
      await pool.end();
    }
  });

  it('executes a supervisor node workflow end-to-end without unsupported node errors', async () => {
    const wfId = `wf_sup_${Date.now()}`;
    const dsl = {
      schemaVersion: '1.0',
      workflowId: wfId,
      meta: {
        name: 'Supervisor 集成测试流程',
        description: '验证 Supervisor 节点执行与结果汇聚',
        category: '测试',
      },
      inputs: [{ key: 'requirement', type: 'string', required: false }],
      nodes: [
        {
          id: 'nd_start',
          type: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: { inputSchema: [] },
        },
        {
          id: 'nd_sup',
          type: 'supervisor',
          label: '主管协作节点',
          position: { x: 240, y: 0 },
          config: {
            supervisorAgentRef: { workbenchAgentId: 'data-calculation-agent' },
            memberAgents: [
              {
                agentRef: { workbenchAgentId: 'maintenance-agent' },
                roleDesc: '执行业务核验',
                maxCalls: 2,
              },
            ],
            goalTemplate: { kind: 'literal', value: '完成任务规划与汇报' },
            maxTurns: 2,
            outputSchema: [],
            executionPolicy: { timeoutMs: 30000, maxRetries: 0 },
          },
        },
        {
          id: 'nd_end',
          type: 'end',
          label: '结束',
          position: { x: 480, y: 0 },
          config: {
            outputBindings: {
              summary: { kind: 'node_output', nodeId: 'nd_sup', path: '' },
            },
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'nd_start', target: 'nd_sup', kind: 'control' },
        { id: 'e_2', source: 'nd_sup', target: 'nd_end', kind: 'control' },
      ],
    };

    const pool = createDbPool(DB_URL);
    try {
      const createRes = await fetch(`${baseUrl}/api/workflows`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dsl }),
      });
      expect(createRes.status).toBe(201);

      const pubRes = await fetch(`${baseUrl}/api/workflows/${wfId}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(pubRes.status).toBe(201);

      const runRes = await fetch(`${baseUrl}/api/workflows/${wfId}/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: { requirement: '测试 Supervisor 委派' } }),
      });
      expect(runRes.status).toBe(201);
      const { runId } = (await runRes.json()) as { runId: string };

      let finalSnap: { status: string; nodes: Record<string, { status: string }> } | undefined;
      for (let i = 0; i < 40; i += 1) {
        const snapRes = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
        const body = (await snapRes.json()) as {
          snapshot: { status: string; nodes: Record<string, { status: string }> };
        };
        if (body.snapshot.status === 'completed' || body.snapshot.status === 'failed') {
          finalSnap = body.snapshot;
          break;
        }
        await sleep(250);
      }

      expect(finalSnap?.status).toBe('completed');
      expect(finalSnap?.nodes.nd_sup?.status).toBe('succeeded');
    } finally {
      await pool.query('DELETE FROM workflow_runs WHERE workflow_id = $1', [wfId]);
      await pool.query('DELETE FROM workflow_versions WHERE workflow_id = $1', [wfId]);
      await pool.query('DELETE FROM workflows WHERE id = $1', [wfId]);
      await pool.end();
    }
  });

  it('executes real parallel A2A delegation with a synchronization barrier and stable replay', async () => {
    const wfId = `wf_sup_parallel_${Date.now()}`;
    const dsl = {
      schemaVersion: '1.0',
      workflowId: wfId,
      meta: {
        name: 'Supervisor 集成测试流程',
        description: '验证 Supervisor 节点执行与结果汇聚',
        category: '测试',
      },
      inputs: [{ key: 'requirement', type: 'string', required: false }],
      nodes: [
        {
          id: 'nd_start',
          type: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: { inputSchema: [] },
        },
        {
          id: 'nd_sup',
          type: 'supervisor',
          label: '主管协作节点',
          position: { x: 240, y: 0 },
          config: {
            supervisorAgentRef: { workbenchAgentId: 'collaboration-supervisor' },
            memberAgents: [
              {
                agentRef: { workbenchAgentId: 'collaboration-worker' },
                roleDesc: '执行业务核验',
                maxCalls: 2,
              },
            ],
            goalTemplate: { kind: 'literal', value: '完成任务规划与汇报' },
            maxTurns: 2,
            outputSchema: [],
            executionPolicy: { timeoutMs: 30000, maxRetries: 0 },
          },
        },
        {
          id: 'nd_end',
          type: 'end',
          label: '结束',
          position: { x: 480, y: 0 },
          config: {
            outputBindings: {
              summary: { kind: 'node_output', nodeId: 'nd_sup', path: '' },
            },
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'nd_start', target: 'nd_sup', kind: 'control' },
        { id: 'e_2', source: 'nd_sup', target: 'nd_end', kind: 'control' },
      ],
    };

    const pool = createDbPool(DB_URL);
    try {
      const createRes = await fetch(`${baseUrl}/api/workflows`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dsl }),
      });
      expect(createRes.status).toBe(201);

      const pubRes = await fetch(`${baseUrl}/api/workflows/${wfId}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(pubRes.status).toBe(201);

      const runRes = await fetch(`${baseUrl}/api/workflows/${wfId}/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: { requirement: '测试 Supervisor 委派' } }),
      });
      expect(runRes.status).toBe(201);
      const { runId } = (await runRes.json()) as { runId: string };

      let finalSnap: { status: string; nodes: Record<string, { status: string }> } | undefined;
      for (let i = 0; i < 40; i += 1) {
        const snapRes = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
        const body = (await snapRes.json()) as {
          snapshot: { status: string; nodes: Record<string, { status: string }> };
        };
        if (body.snapshot.status === 'completed' || body.snapshot.status === 'failed') {
          finalSnap = body.snapshot;
          break;
        }
        await sleep(250);
      }

      expect(finalSnap?.status).toBe('completed');
      expect(finalSnap?.nodes.nd_sup?.status).toBe('succeeded');
      const response = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
      const { snapshot } = (await response.json()) as { snapshot: RunSnapshot };
      const groups = Object.values(snapshot.groups ?? {});
      expect(groups).toHaveLength(1);
      expect(groups[0]?.status).toBe('succeeded');
      const members = groups[0]!.members.map(
        (member) => snapshot.invocations![member.invocationId]!,
      );
      expect(members.map((m) => m.output?.member)).toEqual(['A', 'B']);
      expect(new Set(members.map((m) => m.invocationId)).size).toBe(2);
      expect(
        members.every((m) =>
          m.parts.some((p) => p.kind === 'tool' && p.tool.status === 'completed'),
        ),
      ).toBe(true);
      expect(
        members.map((m) =>
          m.parts.flatMap((p) => (p.kind === 'artifact' ? [p.artifact.name] : [])),
        ),
      ).toEqual([['report-A.md'], ['report-B.md']]);
      const history = await fetch(`${baseUrl}/api/runs/${runId}/events/history?afterSeq=0`);
      const { events } = (await history.json()) as { events: ExecutionEvent[] };
      const starts = events.filter(
        (e) =>
          e.type === 'invocation.started' &&
          members.some(
            (m) =>
              (e.payload.invocation as { invocationId: string }).invocationId === m.invocationId,
          ),
      );
      const finishes = events.filter(
        (e) =>
          e.type === 'invocation.completed' &&
          members.some((m) => e.payload.invocationId === m.invocationId),
      );
      expect(starts).toHaveLength(2);
      expect(finishes).toHaveLength(2);
      expect(Math.max(...starts.map((e) => e.seq))).toBeLessThan(
        Math.min(...finishes.map((e) => e.seq)),
      );
      expect(finishes[0]?.payload.invocationId).toBe(members[1]?.invocationId);
      const replay = reduceExecutionEvents(
        createInitialSnapshot(runId, snapshot.workflowId, snapshot.workflowVersionId),
        events,
      );
      expect(replay.invocations).toEqual(snapshot.invocations);
      expect(replay.groups).toEqual(snapshot.groups);
    } finally {
      await pool.query('DELETE FROM workflow_runs WHERE workflow_id = $1', [wfId]);
      await pool.query('DELETE FROM workflow_versions WHERE workflow_id = $1', [wfId]);
      await pool.query('DELETE FROM workflows WHERE id = $1', [wfId]);
      await pool.end();
    }
  });

  it('enforces workflow archive, restore, and safe-delete 409 dependency checks', async () => {
    const wfId = `wf_life_${Date.now()}`;
    const dsl = {
      schemaVersion: '1.0',
      workflowId: wfId,
      meta: { name: '生命周期测试流程', description: 'test', category: '测试' },
      inputs: [],
      nodes: [
        {
          id: 'nd_start',
          type: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: { inputSchema: [] },
        },
        {
          id: 'nd_end',
          type: 'end',
          label: '结束',
          position: { x: 240, y: 0 },
          config: { outputBindings: {} },
        },
      ],
      edges: [{ id: 'e_1', source: 'nd_start', target: 'nd_end', kind: 'control' }],
    };

    const createRes = await fetch(`${baseUrl}/api/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl }),
    });
    expect(createRes.status).toBe(201);

    // Publish -> cannot delete directly (409)
    const pubRes = await fetch(`${baseUrl}/api/workflows/${wfId}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(pubRes.status).toBe(201);

    const delPublished = await fetch(`${baseUrl}/api/workflows/${wfId}`, { method: 'DELETE' });
    expect(delPublished.status).toBe(409);

    // Archive -> Restore -> Archive -> Safe Delete
    const archRes = await fetch(`${baseUrl}/api/workflows/${wfId}/archive`, { method: 'POST' });
    expect(archRes.status).toBe(201);

    const restoreRes = await fetch(`${baseUrl}/api/workflows/${wfId}/restore`, { method: 'POST' });
    expect(restoreRes.status).toBe(201);
    const restoreBody = (await restoreRes.json()) as { status: string };
    expect(restoreBody.status).toBe('published');

    await fetch(`${baseUrl}/api/workflows/${wfId}/archive`, { method: 'POST' });
    const delArchived = await fetch(`${baseUrl}/api/workflows/${wfId}`, { method: 'DELETE' });
    expect(delArchived.status).toBe(200);
  });

  it('enforces 4-role RBAC on /api/me, /api/admin/users, /api/dashboard, and mutating routes', async () => {
    const meUserRes = await fetch(`${baseUrl}/api/me`, {
      headers: { 'x-dev-role': 'end_user' },
    });
    expect(meUserRes.status).toBe(200);
    const meUser = (await meUserRes.json()) as {
      canAccessStudio: boolean;
      canManageUsers: boolean;
    };
    expect(meUser.canAccessStudio).toBe(false);
    expect(meUser.canManageUsers).toBe(false);

    const dashForbidden = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { 'x-dev-role': 'end_user' },
    });
    expect(dashForbidden.status).toBe(403);

    const usersForbidden = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { 'x-dev-role': 'designer' },
    });
    expect(usersForbidden.status).toBe(403);

    const wfCreateForbidden = await fetch(`${baseUrl}/api/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-dev-role': 'end_user' },
      body: JSON.stringify({ dsl: {} }),
    });
    expect(wfCreateForbidden.status).toBe(403);

    const usersAdminRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { 'x-dev-role': 'admin' },
    });
    expect(usersAdminRes.status).toBe(200);
    const usersData = (await usersAdminRes.json()) as {
      users: Array<{ id: string; role: string }>;
    };
    expect(usersData.users.some((u) => u.id === 'local-dev-user')).toBe(true);
  });

  it('routes attachment conversation through main agent and enforces attachment security boundaries', async () => {
    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '附件上传集成测试' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string };

    const pool = createDbPool(DB_URL);
    let createdRunId: string | undefined;
    try {
      const attRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'outbound-sample.csv',
          mimeType: 'text/csv',
          contentText: 'sku,qty\nSKU-01,100',
        }),
      });
      expect(attRes.status).toBe(201);
      const att = (await attRes.json()) as { id: string; name: string };
      expect(att.name).toBe('outbound-sample.csv');

      // SVG 等主动内容类型必须在上传阶段拒绝
      const svgRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'xss.svg',
          mimeType: 'image/svg+xml',
          contentText: '<svg onload="alert(1)"></svg>',
        }),
      });
      expect(svgRes.status).toBe(400);

      // 附件对话统一交给主 Agent 决策，不再绕过主 Agent 直接启动工作流
      const msgRes = await fetch(`${baseUrl}/api/conversations/${conv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '请根据附件核算数量',
          attachmentIds: [att.id],
        }),
      });
      expect(msgRes.status).toBe(201);
      const sent = (await msgRes.json()) as {
        userMessage: { attachments: Array<{ id: string; name: string }> };
        assistantMessage: { content: string };
        run: { runId: string } | null;
      };
      createdRunId = sent.run?.runId;
      expect(sent.userMessage.attachments).toHaveLength(1);
      expect(sent.userMessage.attachments[0]?.id).toBe(att.id);
      expect(sent.assistantMessage.content.length).toBeGreaterThan(0);
      expect(sent.run).toBeNull();

      const attDetailRes = await fetch(
        `${baseUrl}/api/conversations/${conv.id}/attachments/${att.id}`,
      );
      expect(attDetailRes.status).toBe(200);
      const attDetail = (await attDetailRes.json()) as { contentText: string };
      expect(attDetail.contentText).toContain('SKU-01,100');

      const dlRes = await fetch(
        `${baseUrl}/api/conversations/${conv.id}/attachments/${att.id}/download`,
      );
      expect(dlRes.status).toBe(200);
      expect(dlRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(dlRes.headers.get('content-security-policy')).toContain('sandbox');
      expect(dlRes.headers.get('content-disposition')).toContain('attachment');
    } finally {
      if (createdRunId) {
        await pool.query('DELETE FROM workflow_runs WHERE id = $1', [createdRunId]);
      }
      await pool.query('DELETE FROM conversations WHERE id = $1', [conv.id]);
      await pool.end();
    }
  });

  it('renames and deletes conversations via PATCH and DELETE endpoints', async () => {
    const convRes = await fetch(`${baseUrl}/api/applications/app_outbound_calc/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '初始会话名称' }),
    });
    expect(convRes.status).toBe(201);
    const conv = (await convRes.json()) as { id: string; title: string };

    const renameRes = await fetch(`${baseUrl}/api/conversations/${conv.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '重命名后的会话' }),
    });
    expect(renameRes.status).toBe(200);
    const renamed = (await renameRes.json()) as { title: string };
    expect(renamed.title).toBe('重命名后的会话');

    const delRes = await fetch(`${baseUrl}/api/conversations/${conv.id}`, {
      method: 'DELETE',
    });
    expect(delRes.status).toBe(200);

    const getDeleted = await fetch(`${baseUrl}/api/conversations/${conv.id}`);
    expect(getDeleted.status).toBe(404);
  });

  it('cancels an active run via POST /api/runs/:runId/cancel and rejects cancelling terminal runs with 409', async () => {
    const startRes = await fetch(`${baseUrl}/api/workflows/wf_outbound_calc_maintenance/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: { batchId: 'BATCH-MAX-LOOP', businessRule: '差异率 <= 2% 且无未核销异常行' },
      }),
    });
    expect(startRes.status).toBe(201);
    const { runId } = (await startRes.json()) as { runId: string };

    // Wait until the run suspends at waiting_human so no in-flight step races with cancellation
    await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
        return (await r.json()) as { snapshot: RunSnapshot };
      },
      (data) => data.snapshot?.status === 'waiting_human',
    );

    const cancelRes = await fetch(`${baseUrl}/api/runs/${runId}/cancel`, {
      method: 'POST',
    });
    expect([200, 201]).toContain(cancelRes.status);
    const body = (await cancelRes.json()) as { status: string };
    expect(body.status).toBe('cancelled');

    const snapRes = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
    const snapBody = (await snapRes.json()) as { snapshot: { status: string } };
    expect(snapBody.snapshot.status).toBe('cancelled');

    const secondCancelRes = await fetch(`${baseUrl}/api/runs/${runId}/cancel`, {
      method: 'POST',
    });
    expect(secondCancelRes.status).toBe(409);
  });

  it('registers a dynamic LLM agent via POST /api/agents/llm and executes an unpublished draft via POST /api/workflows/:id/test-runs', async () => {
    const regRes = await fetch(`${baseUrl}/api/agents/llm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'int-llm-agent',
        name: '集成测试 LLM Agent',
        description: '用于验证动态 A2A 注册',
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-chat',
        systemPrompt: '你是测试助手',
      }),
    });
    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as { ok: boolean; agent: { agentId: string } };
    expect(regBody.ok).toBe(true);
    expect(regBody.agent.agentId).toBe('int-llm-agent');

    const agentsRes = await fetch(`${baseUrl}/api/agents`);
    const agentsBody = (await agentsRes.json()) as { agents: Array<{ agentId: string }> };
    expect(agentsBody.agents.some((a) => a.agentId === 'int-llm-agent')).toBe(true);

    // Create an unpublished draft workflow
    const wfId = `wf_draft_test_${randomUUID().slice(0, 8)}`;
    const draftDsl = {
      schemaVersion: '1.0',
      workflowId: wfId,
      meta: { name: '草稿直测流程', tags: [] },
      inputs: [{ key: 'batchId', type: 'string', required: true }],
      outputs: [],
      flowStateSchema: [],
      layout: {
        nd_start: { x: 80, y: 180 },
        nd_calc: { x: 340, y: 180 },
        nd_end: { x: 600, y: 180 },
      },
      nodes: [
        {
          id: 'nd_start',
          type: 'start',
          label: '开始',
          config: { trigger: 'form', inputs: [{ key: 'batchId', type: 'string', required: true }] },
        },
        {
          id: 'nd_calc',
          type: 'agent',
          label: '数据计算节点',
          config: {
            agentRef: { workbenchAgentId: 'data-calculation-agent' },
            instructionTemplate: { kind: 'literal', value: '计算批次数据' },
            inputBindings: {
              batchId: { kind: 'ref', scope: 'start', path: ['batchId'] },
            },
            artifactBindings: [],
            outputSchema: [],
            outputExtraction: 'post_parse',
            sessionPolicy: {
              mode: 'reuse_within_run',
              concurrencyMode: 'queue',
              isolationBoundary: 'run',
            },
            executionPolicy: {
              timeoutMs: 60_000,
              retry: {
                maxAttempts: 1,
                backoff: 'exponential',
                initialDelayMs: 500,
                retryOn: ['timeout'],
              },
              onError: 'fail_workflow',
              sideEffectLevel: 'read_only',
            },
          },
        },
        { id: 'nd_end', type: 'end', label: '结束', config: { outputs: [], deliverArtifacts: [] } },
      ],
      edges: [
        { id: 'e_1', source: 'nd_start', target: 'nd_calc' },
        { id: 'e_2', source: 'nd_calc', target: 'nd_end' },
      ],
    };

    const createRes = await fetch(`${baseUrl}/api/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: draftDsl }),
    });
    expect(createRes.status).toBe(201);

    try {
      const testRunRes = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dsl: draftDsl, input: { batchId: 'BATCH-2026-001' } }),
      });
      expect(testRunRes.status).toBe(201);
      const { runId } = (await testRunRes.json()) as { runId: string };

      const completed = await pollUntil(
        async () => {
          const r = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
          return (await r.json()) as { snapshot: RunSnapshot };
        },
        (data) => data.snapshot?.status === 'completed',
      );
      expect(completed.snapshot.nodes.nd_calc?.status).toBe('succeeded');

      // Workflow remains unpublished and negative test version is hidden from published versions list
      const wfDetailRes = await fetch(`${baseUrl}/api/workflows/${wfId}`);
      const wfDetail = (await wfDetailRes.json()) as {
        workflow: { status: string; publishedVersionId: string | null };
        versions: Array<{ versionNumber: number }>;
      };
      expect(wfDetail.workflow.status).toBe('draft');
      expect(wfDetail.workflow.publishedVersionId).toBeNull();
      expect(wfDetail.versions).toHaveLength(0);
    } finally {
      await fetch(`${baseUrl}/api/agents/llm/int-llm-agent`, { method: 'DELETE' }).catch(
        () => undefined,
      );
      await fetch(`${baseUrl}/api/workflows/${wfId}`, { method: 'DELETE' }).catch(() => undefined);
    }
  });
});
