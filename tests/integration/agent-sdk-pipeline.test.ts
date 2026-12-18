import { randomUUID } from 'node:crypto';
import http, { type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestAgentApp } from '../../apps/agent-test-service/dist/main.js';
import { startBackend, type BackendHandle } from '../../apps/backend/dist/main.js';

const MOCK_LLM_PORT = 4297;
const TEST_AGENT_PORT = 4197;
const BACKEND_PORT = 3197;
const DB_URL = process.env.DATABASE_URL ?? 'postgres://mac@127.0.0.1:5432/multi_agent_studio';
const DBOS_DB_URL =
  process.env.DBOS_SYSTEM_DATABASE_URL ?? 'postgres://mac@127.0.0.1:5432/multi_agent_studio_dbos';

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
            {
              key: 'result',
              value: { kind: 'ref', scope: 'node', sourceId: 'nd_llm', path: ['output'] },
            },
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

describe('Real Agent SDK via Studio DBOS and A2A', () => {
  let modelServer: Server;
  let agentServer: Server;
  let backend: BackendHandle;
  const requests: Array<{
    messages: Array<{ role: string; content: string; tool_call_id?: string }>;
    tools?: unknown[];
  }> = [];
  const baseUrl = `http://127.0.0.1:${BACKEND_PORT}`;
  const modelUrl = `http://127.0.0.1:${MOCK_LLM_PORT}/v1`;
  const agentUrl = `http://127.0.0.1:${TEST_AGENT_PORT}`;
  const env = { ...process.env };
  let workflowId: string;
  let truncate = false;

  beforeAll(async () => {
    process.env.ALLOW_LOCAL_MOCK_LLM_URLS = 'true';
    process.env.DEEPSEEK_API_KEY = 'local-sdk-key';
    process.env.DEEPSEEK_BASE_URL = modelUrl;
    process.env.DEEPSEEK_MODEL = 'deepseek-chat';
    modelServer = http.createServer(async (req, res) => {
      if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
        res.writeHead(404).end();
        return;
      }
      let input = '';
      for await (const chunk of req) input += chunk;
      const body = JSON.parse(input) as (typeof requests)[number];
      requests.push(body);
      const previousTools = body.messages.filter((message) => message.role === 'tool').length;
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      const emit = (delta: Record<string, unknown>, finish_reason: string | null) =>
        res.write(
          'data: ' +
            JSON.stringify({
              id: 'sdk-' + previousTools,
              object: 'chat.completion.chunk',
              created: 1,
              model: 'deepseek-chat',
              choices: [{ index: 0, delta, finish_reason }],
            }) +
            '\n\n',
        );
      const calls = [
        ['call-query', 'query_outbound_batch', { batchId: 'BATCH-01' }],
        ['call-calc', 'calculate_discrepancy', { batchId: 'BATCH-01' }],
        ['call-report', 'generate_report', { summary: '差异率 6.25%，未通过' }],
      ] as const;
      const call = calls[previousTools];
      if (call) {
        emit({ role: 'assistant', content: '正在核验。' }, null);
        emit(
          {
            tool_calls: [
              {
                index: 0,
                id: call[0],
                type: 'function',
                function: {
                  name: call[1],
                  arguments: JSON.stringify(call[2]),
                },
              },
            ],
          },
          null,
        );
        if (!truncate) emit({}, 'tool_calls');
      } else {
        emit(
          {
            role: 'assistant',
            content: '{"summary":"核验完成","discrepancyRate":0.0625,"passed":false}',
          },
          'stop',
        );
      }
      res.end('data: [DONE]\n\n');
    });
    await new Promise<void>((resolve) => modelServer.listen(MOCK_LLM_PORT, '127.0.0.1', resolve));
    const app = createTestAgentApp(TEST_AGENT_PORT, { runtime: 'agents-sdk' });
    await new Promise<void>((resolve) => {
      agentServer = app.listen(TEST_AGENT_PORT, '127.0.0.1', resolve);
    });
    backend = await startBackend({
      port: BACKEND_PORT,
      databaseUrl: DB_URL,
      systemDatabaseUrl: DBOS_DB_URL,
      a2aBaseUrl: agentUrl,
    });
    workflowId = 'wf_sdk_' + randomUUID().slice(0, 8);
    const r = await fetch(baseUrl + '/api/workflows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dsl: buildMinimalLlmDsl(workflowId, 'sdk-outbound-analysis-agent') }),
    });
    expect(r.status).toBe(201);
  });

  afterAll(async () => {
    if (backend) {
      if (workflowId) {
        await fetch(baseUrl + '/api/workflows/' + workflowId + '/archive', {
          method: 'POST',
        }).catch(() => undefined);
        await fetch(baseUrl + '/api/workflows/' + workflowId, { method: 'DELETE' }).catch(
          () => undefined,
        );
      }
      await backend.close();
    }
    for (const server of [agentServer, modelServer]) {
      if (server) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    }
    for (const key of [
      'ALLOW_LOCAL_MOCK_LLM_URLS',
      'DEEPSEEK_API_KEY',
      'DEEPSEEK_BASE_URL',
      'DEEPSEEK_MODEL',
    ]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  });

  async function run() {
    const response = await fetch(baseUrl + '/api/workflows/' + workflowId + '/test-runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dsl: buildMinimalLlmDsl(workflowId, 'sdk-outbound-analysis-agent'),
        input: { topic: 'BATCH-01' },
      }),
    });
    expect(response.status).toBe(201);
    const { runId } = (await response.json()) as { runId: string };
    const snapshot = await pollUntil(
      async () => {
        const r = await fetch(baseUrl + '/api/runs/' + runId + '/snapshot');
        return r.json() as Promise<{
          run: { status: string };
          snapshot: import('../../packages/contracts/dist/events.js').RunSnapshot;
        }>;
      },
      (s) => ['completed', 'failed'].includes(s.run.status),
    );
    return { ...snapshot, runId };
  }

  it('persists ordered real tool events, artifact, and final JSON without changing Studio contracts', async () => {
    const health = await fetch(agentUrl + '/health').then((response) => response.json());
    expect(health).toMatchObject({ runtime: 'agents-sdk' });
    requests.length = 0;
    truncate = false;
    const result = await run();
    expect(result.run.status).toBe('completed');
    expect(requests).toHaveLength(4);
    const toolMessages = requests[3]!.messages.filter((message) => message.role === 'tool');
    expect(JSON.parse(toolMessages[0]!.content)).toMatchObject({
      runId: result.runId,
      dataRevision: 1,
    });
    expect(JSON.parse(toolMessages[1]!.content)).toMatchObject({
      discrepancyRate: 0.0625,
      passed: false,
    });
    const invocation = Object.values(result.snapshot.invocations ?? {}).find(
      (item) => item.agentId === 'sdk-outbound-analysis-agent',
    );
    expect(invocation?.parts.map((part) => part.kind)).toEqual([
      'text',
      'tool',
      'text',
      'tool',
      'text',
      'tool',
      'artifact',
      'text',
    ]);
    expect(
      invocation?.parts.filter((part) => part.kind === 'tool').map((part) => part.tool.status),
    ).toEqual(['completed', 'completed', 'completed']);
    expect(invocation?.output).toMatchObject({ discrepancyRate: 0.0625, passed: false });
  });

  it('fails instead of executing a tool when provider stream is truncated', async () => {
    requests.length = 0;
    truncate = true;
    const result = await run();
    expect(result.run.status).toBe('failed');
    expect(requests).toHaveLength(1);
    expect(
      Object.values(result.snapshot.invocations ?? {})
        .flatMap((item) => item.parts)
        .some((part) => part.kind === 'tool'),
    ).toBe(false);
  });
});
