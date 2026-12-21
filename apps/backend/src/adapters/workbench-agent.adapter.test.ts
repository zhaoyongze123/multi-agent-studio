import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentStreamEvent } from '@studio/agent-protocol';
import {
  WorkbenchAgentAdapter,
  WorkbenchAgentInteractionRequiredError,
} from './workbench-agent.adapter.js';
import { WorkbenchPlatformClient } from './workbench-platform.client.js';

function sseFrames(frames: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const frame of frames) controller.enqueue(encoder.encode(frame));
        controller.close();
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  );
}

describe('WorkbenchAgentAdapter', () => {
  afterEach(() => {
    delete process.env.WORKBENCH_AGENT_CATALOG_JSON;
    delete process.env.WORKBENCH_AGENT_CODES;
  });

  it('lists configured Workbench agents from env catalog without falling back to Sandbox', async () => {
    process.env.WORKBENCH_AGENT_CATALOG_JSON = JSON.stringify([
      {
        agentCode: 'finance-audit-agent',
        name: '财务审计 Agent',
        capabilities: ['audit', 'compliance'],
      },
    ]);
    process.env.WORKBENCH_AGENT_CODES = 'finance-audit-agent,summary-agent';

    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'tok',
      fetchImpl: vi.fn<typeof fetch>(),
    });
    const adapter = new WorkbenchAgentAdapter(client);
    const list = await adapter.listAgents();

    expect(list.map((a) => a.agentId)).toEqual(['finance-audit-agent', 'summary-agent']);
    expect(list[0]?.source).toBe('workbench');
    expect(list[0]?.capabilities).toEqual(['audit', 'compliance']);
  });

  it('invokes API A, parses JSON output against outputSchema, and emits no fabricated tool events', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
            runId: 'run-wb-1',
            status: 'queued',
            resultUrl: '/basilcraw/api/application/v1/agents/calc/conversations/c/runs/run-wb-1',
            streamUrl:
              '/basilcraw/api/application/v1/agents/calc/conversations/c/runs/run-wb-1/stream',
          },
        }),
        { status: 200 },
      ),
    );
    fetchMock.mockResolvedValueOnce(
      sseFrames([
        'data: {"type":"message.delta","runId":"run-wb-1","messageId":"m1","delta":"```json\\n{\\"score\\":95,\\"passed\\":true}\\n```"}\n\n',
        'data: {"type":"run.completed","runId":"run-wb-1","status":"completed"}\n\n',
      ]),
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
            runId: 'run-wb-1',
            status: 'completed',
            answer: '```json\n{"score":95,"passed":true}\n```',
            modelId: null,
            modelName: 'Model-Pro',
            agentVersion: 'v1',
            interactionRequired: false,
            runUsage: {
              inputTokens: '150',
              outputTokens: '50',
              totalTokens: '200',
              cacheReadTokens: null,
              cacheWriteTokens: null,
              cachedTokens: null,
              modelCredits: '1.2',
              toolCredits: '0',
              credits: '1.2',
              partial: false,
            },
          },
        }),
        { status: 200 },
      ),
    );

    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'tok',
      fetchImpl: fetchMock,
    });
    const adapter = new WorkbenchAgentAdapter(client);
    const events: AgentStreamEvent[] = [];

    const result = await adapter.invoke(
      {
        idempotencyKey: 'idem-1',
        runId: 'run_local_1',
        nodeId: 'node_1',
        attempt: 1,
        agentId: 'calc',
        sessionCode: 'sess_1',
        instruction: '评估批次风险',
        inputs: { batchId: 'B1' },
        artifacts: [],
        outputSchema: [
          { key: 'score', type: 'number', required: true },
          { key: 'passed', type: 'boolean', required: true },
        ],
        timeoutMs: 10000,
      },
      (ev) => {
        events.push(ev);
      },
    );

    expect(result.output).toEqual({ score: 95, passed: true });
    expect(result.artifacts).toEqual([]);
    expect(result.usage).toEqual({
      inputTokens: 150,
      outputTokens: 50,
      totalTokens: 200,
      cachedTokens: null,
      credits: 1.2,
      partial: false,
      modelName: 'Model-Pro',
    });
    expect(
      events.some(
        (e) => e.type === 'tool_started' || e.type === 'tool_completed' || e.type === 'artifact',
      ),
    ).toBe(false);

    // Ensure POST /chat only sent documented fields
    const postInit = fetchMock.mock.calls[0]?.[1];
    const sentBody = JSON.parse(String(postInit?.body)) as Record<string, unknown>;
    expect(sentBody).not.toHaveProperty('outputSchema');
    expect(sentBody).not.toHaveProperty('tools');
    expect(sentBody).not.toHaveProperty('conversationId');
    expect(typeof sentBody.requestId).toBe('string');
  });

  it('throws WorkbenchAgentInteractionRequiredError when waiting_human / interactionRequired is returned', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c1',
            runId: 'run-wb-2',
            status: 'queued',
            resultUrl: '/basilcraw/api/application/v1/agents/calc/conversations/c1/runs/run-wb-2',
            streamUrl:
              '/basilcraw/api/application/v1/agents/calc/conversations/c1/runs/run-wb-2/stream',
          },
        }),
        { status: 200 },
      ),
    );
    fetchMock.mockResolvedValueOnce(
      sseFrames([
        'data: {"type":"interaction.requested","runId":"run-wb-2","interactionRequired":true}\n\n',
      ]),
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c1',
            runId: 'run-wb-2',
            status: 'waiting_human',
            answer: '',
            modelId: null,
            modelName: null,
            agentVersion: 'v1',
            interactionRequired: true,
          },
        }),
        { status: 200 },
      ),
    );

    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'tok',
      fetchImpl: fetchMock,
    });
    const adapter = new WorkbenchAgentAdapter(client);

    await expect(
      adapter.invoke({
        idempotencyKey: 'idem-2',
        runId: 'run_local_2',
        nodeId: 'node_1',
        attempt: 1,
        agentId: 'calc',
        sessionCode: 'sess_1',
        instruction: '执行操作',
        inputs: {},
        artifacts: [],
        timeoutMs: 10000,
      }),
    ).rejects.toBeInstanceOf(WorkbenchAgentInteractionRequiredError);
  });
});
