import { randomUUID } from 'node:crypto';
import http, { type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestAgentApp } from '../../apps/agent-test-service/dist/main.js';
import { startBackend, type BackendHandle } from '../../apps/backend/dist/main.js';

const MOCK_LLM_PORT = 4298;
const TEST_AGENT_PORT = 4198;
const BACKEND_PORT = 3198;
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
  timeoutMs = 20_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (predicate(val)) return val;
    await sleep(150);
  }
  throw new Error(`Timed out after ${timeoutMs}ms`);
}

function buildMinimalLlmDsl(workflowId: string, agentId: string, timeoutMs = 15_000) {
  return {
    schemaVersion: '1.0',
    workflowId,
    meta: {
      name: 'LLM Integration Test Workflow',
      description: 'Tests real OpenAI SDK -> A2A -> DBOS pipeline',
    },
    inputs: [{ key: 'topic', type: 'string', required: true, description: 'Topic' }],
    outputs: [
      {
        key: 'result',
        type: 'object',
        source: { kind: 'ref', scope: 'node', sourceId: 'nd_llm', path: ['output'] },
      },
    ],
    flowStateSchema: [],
    nodes: [
      {
        id: 'nd_start',
        type: 'start',
        label: '开始',
        config: {
          trigger: 'chat',
          inputs: [{ key: 'topic', type: 'string', required: true, description: 'Topic' }],
        },
      },
      {
        id: 'nd_llm',
        type: 'agent',
        label: 'LLM 执行',
        config: {
          agentRef: { workbenchAgentId: agentId, displayName: 'Mock LLM Agent' },
          instructionTemplate: {
            kind: 'template',
            template: '请处理主题：{{start.topic}}',
            refs: [{ token: 'start.topic', ref: { kind: 'ref', scope: 'start', path: ['topic'] } }],
          },
          inputBindings: {
            topic: { kind: 'ref', scope: 'start', path: ['topic'] },
          },
          artifactBindings: [],
          outputSchema: [],
          outputExtraction: 'native_json',
          sessionPolicy: {
            mode: 'new_per_attempt',
            concurrencyMode: 'queue',
            isolationBoundary: 'run',
          },
          executionPolicy: {
            timeoutMs,
            retry: {
              maxAttempts: 1,
              backoff: 'fixed',
              initialDelayMs: 100,
              retryOn: [],
            },
            onError: 'fail_workflow',
            sideEffectLevel: 'read_only',
          },
        },
      },
      {
        id: 'nd_end',
        type: 'end',
        label: '结束',
        config: {
          outputs: [
            { key: 'result', value: { kind: 'ref', scope: 'node', sourceId: 'nd_llm', path: ['output'] } },
          ],
          deliverArtifacts: [],
        },
      },
    ],
    edges: [
      { id: 'e_1', source: 'nd_start', target: 'nd_llm' },
      { id: 'e_2', source: 'nd_llm', target: 'nd_end' },
    ],
  };
}

describe('LLM Pipeline, Cancellation, Timeout, SSRF & RBAC Integration', () => {
  let mockLlmMode: 'normal' | 'slow' | 'truncated' | 'drop' | 'tool_calls' = 'normal';
  let slowStreamAborted = false;
  let mockLlmServer: Server;
  let agentServer: Server;
  let backend: BackendHandle;
  const createdWorkflowIds: string[] = [];
  const createdAgentIds: string[] = [];

  const mockLlmBaseUrl = `http://127.0.0.1:${MOCK_LLM_PORT}/v1`;
  const agentBaseUrl = `http://127.0.0.1:${TEST_AGENT_PORT}`;
  const baseUrl = `http://127.0.0.1:${BACKEND_PORT}`;

  let previousAgentServiceUrl: string | undefined;

  beforeAll(async () => {
    previousAgentServiceUrl = process.env.A2A_TEST_SERVICE_URL;
    process.env.ALLOW_LOCAL_MOCK_LLM_URLS = 'true';
    process.env.DISABLE_LLM_BUSINESS_AGENTS = 'true';
    // 测试内自建 Sandbox 服务，显式指向测试端口，避免回退到默认 4100
    process.env.A2A_TEST_SERVICE_URL = agentBaseUrl;

    mockLlmServer = http.createServer((req, res) => {
      if (req.method === 'POST' && req.url?.endsWith('/chat/completions')) {
        req.resume();
        req.on('end', async () => {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });

          if (mockLlmMode === 'normal') {
            res.write(
              `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: '{"summary": "Mock ' }, finish_reason: null }] })}\n\n`,
            );
            await sleep(20);
            res.write(
              `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'LLM 推理完成", "status": "ok"}' }, finish_reason: 'stop' }] })}\n\n`,
            );
            res.write('data: [DONE]\n\n');
            res.end();
            return;
          }

          if (mockLlmMode === 'truncated') {
            res.write(
              `data: ${JSON.stringify({ id: 'c2', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: '{"summary": "截断' }, finish_reason: 'length' }] })}\n\n`,
            );
            res.write('data: [DONE]\n\n');
            res.end();
            return;
          }

          if (mockLlmMode === 'tool_calls') {
            res.write(
              `data: ${JSON.stringify({ id: 'c_tc', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'tool' }, finish_reason: 'tool_calls' }] })}\n\n`,
            );
            res.write('data: [DONE]\n\n');
            res.end();
            return;
          }

          if (mockLlmMode === 'drop') {
            res.write(
              `data: ${JSON.stringify({ id: 'c3', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'partial' }, finish_reason: null }] })}\n\n`,
            );
            await sleep(20);
            res.destroy();
            return;
          }

          // slow mode
          slowStreamAborted = false;
          req.on('close', () => {
            if (!res.writableEnded) {
              slowStreamAborted = true;
            }
          });
          res.write(
            `data: ${JSON.stringify({ id: 'c4', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'slow-start-' }, finish_reason: null }] })}\n\n`,
          );
          await sleep(3500);
          if (!res.writableEnded && !req.destroyed) {
            res.write(
              `data: ${JSON.stringify({ id: 'c4', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'done' }, finish_reason: 'stop' }] })}\n\n`,
            );
            res.write('data: [DONE]\n\n');
            res.end();
          }
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      mockLlmServer.listen(MOCK_LLM_PORT, '127.0.0.1', () => resolve());
    });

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
    for (const agentId of createdAgentIds) {
      await fetch(`${baseUrl}/api/agents/llm/${agentId}`, { method: 'DELETE' }).catch(
        () => undefined,
      );
    }
    for (const wfId of createdWorkflowIds) {
      // 已发布流程需先归档才能删除；忽略清理失败，避免残留污染本地 Dashboard 列表。
      await fetch(`${baseUrl}/api/workflows/${wfId}/archive`, { method: 'POST' }).catch(
        () => undefined,
      );
      await fetch(`${baseUrl}/api/workflows/${wfId}`, { method: 'DELETE' }).catch(() => undefined);
    }
    if (backend) await backend.close();
    if (agentServer) {
      agentServer.closeAllConnections?.();
      await new Promise<void>((resolve) => agentServer.close(() => resolve()));
    }
    if (mockLlmServer) {
      mockLlmServer.closeAllConnections?.();
      await new Promise<void>((resolve) => mockLlmServer.close(() => resolve()));
    }
    if (previousAgentServiceUrl === undefined) delete process.env.A2A_TEST_SERVICE_URL;
    else process.env.A2A_TEST_SERVICE_URL = previousAgentServiceUrl;
  });

  it('rejects SSRF private IP registration and custom baseUrl without explicit apiKey', async () => {
    const prevAllow = process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
    delete process.env.ALLOW_LOCAL_MOCK_LLM_URLS;
    try {
      const ssrfRes = await fetch(`${baseUrl}/api/agents/llm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: `ssrf_${randomUUID().slice(0, 6)}`,
          name: 'SSRF Test',
          baseUrl: 'http://169.254.169.254/latest',
          apiKey: 'sk-test',
        }),
      });
      expect(ssrfRes.ok).toBe(false);

      const noKeyRes = await fetch(`${baseUrl}/api/agents/llm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: `nokey_${randomUUID().slice(0, 6)}`,
          name: 'NoKey Custom URL',
          baseUrl: 'https://evil.example.com/v1',
        }),
      });
      expect(noKeyRes.ok).toBe(false);
    } finally {
      process.env.ALLOW_LOCAL_MOCK_LLM_URLS = prevAllow;
    }
  });

  it('executes Studio Draft Test -> DBOS -> A2A -> Mock LLM streaming and enforces RBAC & workflowId match', async () => {
    const agentId = `mock_llm_${randomUUID().slice(0, 6)}`;
    createdAgentIds.push(agentId);

    const regRes = await fetch(`${baseUrl}/api/agents/llm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId,
        name: 'Mock LLM Agent',
        baseUrl: mockLlmBaseUrl,
        apiKey: 'sk-mock-local',
        model: 'deepseek-chat',
        systemPrompt: '请输出 JSON 结果',
      }),
    });
    expect(regRes.status).toBe(201);

    const wfId = `wf_llm_${randomUUID().slice(0, 8)}`;
    createdWorkflowIds.push(wfId);
    const dsl = buildMinimalLlmDsl(wfId, agentId);

    const createWfRes = await fetch(`${baseUrl}/api/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl }),
    });
    expect(createWfRes.status).toBe(201);

    // 1. end_user blocked from draft test-runs (403)
    const rbacRes = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dev-role': 'end_user',
      },
      body: JSON.stringify({ dsl, input: { topic: '测试' } }),
    });
    expect(rbacRes.status).toBe(403);

    // 2. workflowId mismatch rejected (400)
    const mismatchRes = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dsl: { ...dsl, workflowId: 'wf_other_id' },
        input: { topic: '测试' },
      }),
    });
    expect(mismatchRes.status).toBe(400);

    // 3. Valid draft test run executes through Mock OpenAI Server
    mockLlmMode = 'normal';
    const startRes = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl, input: { topic: '供应链对账' } }),
    });
    expect(startRes.status).toBe(201);
    const { runId } = (await startRes.json()) as { runId: string };

    const snap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`);
        return r.json() as Promise<{ run: { status: string }; snapshot: { nodes: Record<string, { attempts: Array<{ output?: Record<string, unknown> }> }> } }>;
      },
      (data) => data.run.status === 'completed' || data.run.status === 'failed',
    );
    expect(snap.run.status).toBe('completed');
    expect(snap.snapshot.nodes.nd_llm?.attempts[0]?.output).toMatchObject({
      summary: 'Mock LLM 推理完成',
      status: 'ok',
    });

    // 4. end_user blocked from studio_test run snapshot, artifacts, and human-tasks
    const endUserSnap = await fetch(`${baseUrl}/api/runs/${runId}/snapshot`, {
      headers: { 'x-dev-role': 'end_user' },
    });
    expect(endUserSnap.status).toBe(403);

    const endUserArt = await fetch(`${baseUrl}/api/runs/${runId}/artifacts`, {
      headers: { 'x-dev-role': 'end_user' },
    });
    expect(endUserArt.status).toBe(403);

    const endUserTasks = await fetch(`${baseUrl}/api/human-tasks?runId=${runId}`, {
      headers: { 'x-dev-role': 'end_user' },
    });
    expect(endUserTasks.status).toBe(403);
  });

  it('enforces timeoutMs, real cancel propagation without overwrite, and fails on truncated/dropped streams', async () => {
    const agentId = `mock_llm_${randomUUID().slice(0, 6)}`;
    createdAgentIds.push(agentId);

    await fetch(`${baseUrl}/api/agents/llm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId,
        name: 'Mock LLM Lifecycle Agent',
        baseUrl: mockLlmBaseUrl,
        apiKey: 'sk-mock-local',
        model: 'deepseek-chat',
        systemPrompt: '你是测试助手',
      }),
    });

    const wfId = `wf_llm_lc_${randomUUID().slice(0, 8)}`;
    createdWorkflowIds.push(wfId);
    const shortTimeoutDsl = buildMinimalLlmDsl(wfId, agentId, 1000);

    await fetch(`${baseUrl}/api/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: shortTimeoutDsl }),
    });

    // 1. Timeout enforcement
    mockLlmMode = 'slow';
    const timeoutStart = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: shortTimeoutDsl, input: { topic: 'timeout' } }),
    });
    const { runId: timeoutRunId } = (await timeoutStart.json()) as { runId: string };
    const timeoutSnap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${timeoutRunId}/snapshot`);
        return r.json() as Promise<{ run: { status: string; error?: string } }>;
      },
      (d) => d.run.status === 'failed' || d.run.status === 'completed',
    );
    expect(timeoutSnap.run.status).toBe('failed');

    // 2. Real cancel propagation without terminal overwrite
    const longTimeoutDsl = buildMinimalLlmDsl(wfId, agentId, 15_000);
    const cancelStart = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: longTimeoutDsl, input: { topic: 'cancel' } }),
    });
    const { runId: cancelRunId } = (await cancelStart.json()) as { runId: string };
    await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${cancelRunId}/snapshot`);
        return r.json() as Promise<{ run: { status: string } }>;
      },
      (d) => d.run.status === 'running',
    );

    const cancelRes = await fetch(`${baseUrl}/api/runs/${cancelRunId}/cancel`, {
      method: 'POST',
    });
    expect(cancelRes.ok).toBe(true);
    await sleep(400);
    const afterCancel = await (await fetch(`${baseUrl}/api/runs/${cancelRunId}/snapshot`)).json() as {
      run: { status: string };
    };
    expect(afterCancel.run.status).toBe('cancelled');
    expect(slowStreamAborted).toBe(true);

    const cancelEventsRes = await (
      await fetch(`${baseUrl}/api/runs/${cancelRunId}/events/history`)
    ).json() as {
      events: Array<{ type: string }>;
    };
    expect(cancelEventsRes.events.some((e) => e.type === 'workflow.cancelled')).toBe(true);
    expect(cancelEventsRes.events.some((e) => e.type === 'workflow.completed')).toBe(false);

    // 2b. Publishing after draft test runs must start at versionNumber = 1 (not 0),
    // and startWorkflowRun must reject negative draft-test versionId
    const pubAfterTestRes = await fetch(`${baseUrl}/api/workflows/${wfId}/publish`, {
      method: 'POST',
    });
    expect(pubAfterTestRes.ok).toBe(true);
    const pubAfterTestJson = (await pubAfterTestRes.json()) as {
      versionId: string;
      versionNumber: number;
    };
    expect(pubAfterTestJson.versionNumber).toBe(1);

    const snapForTestVer = await (await fetch(`${baseUrl}/api/runs/${cancelRunId}/snapshot`)).json() as {
      run: { workflowVersionId: string };
    };
    const badStartRes = await fetch(`${baseUrl}/api/workflows/${wfId}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ versionId: snapForTestVer.run.workflowVersionId }),
    });
    expect(badStartRes.status).toBe(400);

    // 3. Truncated output (finish_reason=length) -> failed
    mockLlmMode = 'truncated';
    const truncStart = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: longTimeoutDsl, input: { topic: 'trunc' } }),
    });
    const { runId: truncRunId } = (await truncStart.json()) as { runId: string };
    const truncSnap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${truncRunId}/snapshot`);
        return r.json() as Promise<{ run: { status: string } }>;
      },
      (d) => d.run.status === 'failed' || d.run.status === 'completed',
    );
    expect(truncSnap.run.status).toBe('failed');

    // 3b. Unhandled finish_reason=tool_calls -> failed
    mockLlmMode = 'tool_calls';
    const tcStart = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: longTimeoutDsl, input: { topic: 'tool_calls' } }),
    });
    const { runId: tcRunId } = (await tcStart.json()) as { runId: string };
    const tcSnap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${tcRunId}/snapshot`);
        return r.json() as Promise<{ run: { status: string } }>;
      },
      (d) => d.run.status === 'failed' || d.run.status === 'completed',
    );
    expect(tcSnap.run.status).toBe('failed');

    // 4. Premature stream drop -> failed
    mockLlmMode = 'drop';
    const dropStart = await fetch(`${baseUrl}/api/workflows/${wfId}/test-runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: longTimeoutDsl, input: { topic: 'drop' } }),
    });
    const { runId: dropRunId } = (await dropStart.json()) as { runId: string };
    const dropSnap = await pollUntil(
      async () => {
        const r = await fetch(`${baseUrl}/api/runs/${dropRunId}/snapshot`);
        return r.json() as Promise<{ run: { status: string } }>;
      },
      (d) => d.run.status === 'failed' || d.run.status === 'completed',
    );
    expect(dropSnap.run.status).toBe('failed');
  });
});
