import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  reduceExecutionEvents,
  type ExecutionEvent,
  type HumanTaskDto,
  type RunSnapshot,
} from '../../packages/contracts/dist/index.js';
import { createTestAgentApp } from '../../apps/agent-test-service/dist/main.js';
import { startBackend, type BackendHandle } from '../../apps/backend/dist/main.js';

const TEST_AGENT_PORT = 4199;
const BACKEND_PORT = 3199;
const DB_URL =
  process.env.DATABASE_URL ?? 'postgres://mac@127.0.0.1:5432/multi_agent_studio';
const DBOS_DB_URL =
  process.env.DBOS_SYSTEM_DATABASE_URL ??
  'postgres://mac@127.0.0.1:5432/multi_agent_studio_dbos';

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

  beforeAll(async () => {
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
  });

  afterAll(async () => {
    if (backend) await backend.close();
    if (agentServer) {
      await new Promise<void>((resolve) => agentServer.close(() => resolve()));
    }
  });

  it('discovers 3 customer A2A agents and idempotently seeds only 1 preset workflow', async () => {
    const agentsRes = await fetch(`${baseUrl}/api/agents`);
    expect(agentsRes.status).toBe(200);
    const agentsBody = (await agentsRes.json()) as {
      agents: Array<{ agentId: string }>;
      source: string;
    };
    expect(agentsBody.source).toBe('live-a2a');
    expect(agentsBody.agents.map((a) => a.agentId)).toEqual([
      'data-calculation-agent',
      'maintenance-agent',
      'approval-agent',
    ]);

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
});
