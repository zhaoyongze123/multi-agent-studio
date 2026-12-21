import { describe, expect, it, vi } from 'vitest';
import type { MainAgentStreamEvent, MainAgentToolExecutor } from '@studio/agent-protocol';
import { WorkbenchMainAgentAdapter } from './workbench-main-agent.adapter.js';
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

const dummyToolExecutor: MainAgentToolExecutor = {
  execute: async () => ({ result: {} }),
};

describe('WorkbenchMainAgentAdapter', () => {
  it('omits conversationId on first turn, emits session event, and reuses returned UUID v4 on next turn', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const wbConvId = 'c987afb2-28c0-4af5-bca9-e12519204fdb';

    // Turn 1
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: wbConvId,
            runId: 'r1',
            status: 'queued',
            resultUrl: `/basilcraw/api/application/v1/agents/main/conversations/${wbConvId}/runs/r1`,
            streamUrl: `/basilcraw/api/application/v1/agents/main/conversations/${wbConvId}/runs/r1/stream`,
          },
        }),
        { status: 200 },
      ),
    );
    fetchMock.mockResolvedValueOnce(
      sseFrames([
        'data: {"type":"message.delta","runId":"r1","messageId":"m1","delta":"你好"}\n\n',
        'data: {"type":"run.completed","runId":"r1","status":"completed"}\n\n',
      ]),
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: wbConvId,
            runId: 'r1',
            status: 'completed',
            answer: '你好！',
            modelId: null,
            modelName: null,
            agentVersion: 'v1',
            interactionRequired: false,
          },
        }),
        { status: 200 },
      ),
    );

    // Turn 2 (workflow_wakeup)
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: wbConvId,
            runId: 'r2',
            status: 'queued',
            resultUrl: `/basilcraw/api/application/v1/agents/main/conversations/${wbConvId}/runs/r2`,
            streamUrl: `/basilcraw/api/application/v1/agents/main/conversations/${wbConvId}/runs/r2/stream`,
          },
        }),
        { status: 200 },
      ),
    );
    fetchMock.mockResolvedValueOnce(
      sseFrames(['data: {"type":"run.completed","runId":"r2","status":"completed"}\n\n']),
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: wbConvId,
            runId: 'r2',
            status: 'completed',
            answer: '工作流已完成并汇总如下。',
            modelId: null,
            modelName: null,
            agentVersion: 'v1',
            interactionRequired: false,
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
    const adapter = new WorkbenchMainAgentAdapter(client);
    const events: MainAgentStreamEvent[] = [];

    const turn1 = await adapter.runTurn(
      {
        idempotencyKey: 'turn-1',
        conversationId: 'conv_local_1',
        agentRef: 'main',
        sessionCode: null,
        systemInstruction: 'sys',
        history: [{ role: 'user', content: '你好' }],
        runDigests: [],
        tools: [],
        trigger: 'user_message',
      },
      dummyToolExecutor,
      (ev) => {
        events.push(ev);
      },
    );

    expect(turn1.sessionCode).toBe(wbConvId);
    expect(events.some((e) => e.type === 'session' && e.sessionCode === wbConvId)).toBe(true);

    const turn1Body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(turn1Body).not.toHaveProperty('conversationId');

    const turn2 = await adapter.runTurn(
      {
        idempotencyKey: 'turn-2',
        conversationId: 'conv_local_1',
        agentRef: 'main',
        sessionCode: turn1.sessionCode,
        systemInstruction: 'sys',
        history: [],
        runDigests: [
          {
            runId: 'run_wf_1',
            workflowId: 'wf_1',
            workflowName: '经营分析流程',
            status: 'completed',
            startedAt: new Date().toISOString(),
            summaryText: '差异率 6.25%',
            artifactNames: ['report.md'],
            pendingHumanTasks: [],
          },
        ],
        tools: [],
        trigger: 'workflow_wakeup',
        wakeupContext: {
          runId: 'run_wf_1',
          eventType: 'workflow.completed',
          seq: 5,
        },
      },
      dummyToolExecutor,
    );

    expect(turn2.finalText).toBe('工作流已完成并汇总如下。');
    const turn2Body = JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(turn2Body.conversationId).toBe(wbConvId);
    expect(turn2Body.requestId).not.toBe(turn1Body.requestId);
    expect(String(turn2Body.message)).toContain('run_wf_1');
  });

  it('serializes concurrent turns on the same conversationId to avoid 409 busy', async () => {
    const order: string[] = [];
    let callCount = 0;

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/chat')) {
        callCount += 1;
        const idx = callCount;
        order.push(`chat-${idx}`);
        return new Response(
          JSON.stringify({
            code: 0,
            message: 'ok',
            data: {
              conversationId: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
              runId: `r${idx}`,
              status: 'queued',
              resultUrl: `/basilcraw/api/application/v1/agents/main/conversations/c987afb2-28c0-4af5-bca9-e12519204fdb/runs/r${idx}`,
              streamUrl: `/basilcraw/api/application/v1/agents/main/conversations/c987afb2-28c0-4af5-bca9-e12519204fdb/runs/r${idx}/stream`,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/stream')) {
        const idx = callCount;
        if (idx === 1) {
          await new Promise((r) => setTimeout(r, 40));
        }
        return sseFrames([
          `data: {"type":"run.completed","runId":"r${idx}","status":"completed"}\n\n`,
        ]);
      }
      const idx = callCount;
      order.push(`result-${idx}`);
      return new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
            runId: `r${idx}`,
            status: 'completed',
            answer: `done-${idx}`,
            modelId: null,
            modelName: null,
            agentVersion: 'v1',
            interactionRequired: false,
          },
        }),
        { status: 200 },
      );
    });

    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'tok',
      fetchImpl: fetchMock,
    });
    const adapter = new WorkbenchMainAgentAdapter(client);

    const baseReq = {
      conversationId: 'conv_serial',
      agentRef: 'main',
      sessionCode: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
      systemInstruction: 'sys',
      history: [{ role: 'user' as const, content: 'hello' }],
      runDigests: [],
      tools: [],
      trigger: 'user_message' as const,
    };

    const [r1, r2] = await Promise.all([
      adapter.runTurn({ ...baseReq, idempotencyKey: 'k1' }, dummyToolExecutor),
      adapter.runTurn({ ...baseReq, idempotencyKey: 'k2' }, dummyToolExecutor),
    ]);

    expect(r1.finalText).toBe('done-1');
    expect(r2.finalText).toBe('done-2');
    expect(order).toEqual(['chat-1', 'result-1', 'chat-2', 'result-2']);
  });

  it('injects verified reference context into the Workbench turn message', async () => {
    const wbConvId = 'c987afb2-28c0-4af5-bca9-e12519204fdb';
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: wbConvId,
            runId: 'r_ref',
            status: 'queued',
            resultUrl: `/basilcraw/api/application/v1/agents/main/conversations/${wbConvId}/runs/r_ref`,
            streamUrl: `/basilcraw/api/application/v1/agents/main/conversations/${wbConvId}/runs/r_ref/stream`,
          },
        }),
        { status: 200 },
      ),
    );
    fetchMock.mockResolvedValueOnce(
      sseFrames(['data: {"type":"run.completed","runId":"r_ref","status":"completed"}\n\n']),
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: wbConvId,
            runId: 'r_ref',
            status: 'completed',
            answer: '已解释引用内容。',
            modelId: null,
            modelName: null,
            agentVersion: 'v1',
            interactionRequired: false,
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
    const adapter = new WorkbenchMainAgentAdapter(client);

    const result = await adapter.runTurn(
      {
        idempotencyKey: 'turn-ref',
        conversationId: 'conv_ref',
        agentRef: 'main',
        systemInstruction: 'sys',
        history: [{ role: 'user', content: '请解释这段内容' }],
        runDigests: [],
        tools: [],
        references: [
          {
            id: 'ref_1',
            kind: 'message',
            sourceId: 'msg_src',
            label: '历史回答片段',
            excerpt: '需要被解释的原文片段',
          },
          {
            id: 'ref_2',
            kind: 'artifact',
            sourceId: 'art_1',
            label: '核算报告',
            excerpt: '差异金额 120 元',
            runId: 'run_1',
            version: 2,
            locator: { sheet: '明细', range: 'A3:C3' },
          },
        ],
        intent: 'explain',
        trigger: 'user_message',
      },
      dummyToolExecutor,
    );

    expect(result.finalText).toBe('已解释引用内容。');
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as { message: string };
    expect(body.message).toContain('[用户本条消息引用的内容]');
    expect(body.message).toContain('需要被解释的原文片段');
    expect(body.message).toContain('kind=artifact');
    expect(body.message).toContain('version=v2');
    expect(body.message).toContain('"sheet":"明细"');
  });
});
