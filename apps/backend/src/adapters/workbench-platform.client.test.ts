import crypto from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  WorkbenchConflictError,
  WorkbenchPlatformClient,
} from './workbench-platform.client.js';

function sseResponse(frames: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('WorkbenchPlatformClient', () => {
  it('submits chat via API A and reduces SSE events without dropping same-id terminal frame', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    // 1. POST /chat
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
            runId: '9001',
            status: 'queued',
            resultUrl:
              '/basilcraw/api/application/v1/agents/calc-agent/conversations/c987afb2-28c0-4af5-bca9-e12519204fdb/runs/9001',
            streamUrl:
              '/basilcraw/api/application/v1/agents/calc-agent/conversations/c987afb2-28c0-4af5-bca9-e12519204fdb/runs/9001/stream',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    // 2. GET /stream (snapshot & terminal share id: 7!)
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        ': heartbeat\n\n',
        'id: 7\ndata: {"type":"run.snapshot","runId":"9001","status":"streaming","answer":"","interactionRequired":false}\n\n',
        'data: {"type":"message.delta","runId":"9001","messageId":"m1","delta":"已整理"}\n\n',
        'id: 8\ndata: {"type":"message.segment.completed","runId":"9001","messageId":"m1","content":"已整理。"}\n\n',
        'id: 7\ndata: {"type":"run.completed","runId":"9001","status":"completed"}\n\n',
      ]),
    );

    // 3. GET resultUrl calibration
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
            runId: '9001',
            status: 'completed',
            answer: '已整理。',
            modelId: '101',
            modelName: 'Model-X',
            agentVersion: 'v1',
            interactionRequired: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'app-token-123',
      fetchImpl: fetchMock,
    });

    const accepted = await client.chat('calc-agent', {
      message: '请归纳重点',
      requestId: '0726a689-0e61-454c-9a26-00ed9dcba27e',
    });

    expect(accepted.runId).toBe('9001');

    const deltas: string[] = [];
    const { result, interactionRequired } = await client.streamAndCalibrate({
      accepted,
      onDelta: (d) => {
        deltas.push(d);
      },
    });

    expect(interactionRequired).toBe(false);
    expect(deltas.join('')).toBe('已整理。');
    expect(result.status).toBe('completed');
    expect(result.answer).toBe('已整理。');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('rejects cross-origin streamUrl', async () => {
    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'app-token-123',
      fetchImpl: vi.fn<typeof fetch>(),
    });

    await expect(
      client.streamAndCalibrate({
        accepted: {
          conversationId: 'c987afb2-28c0-4af5-bca9-e12519204fdb',
          runId: '9001',
          status: 'queued',
          resultUrl: '/basilcraw/api/application/v1/agents/a/conversations/c/runs/9001',
          streamUrl: 'https://evil.attacker.example/stream',
        },
      }),
    ).rejects.toThrow(/unexpected stream\/result origin/);
  });

  it('throws WorkbenchConflictError on HTTP 409', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 409, message: 'busy' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'app-token-123',
      fetchImpl: fetchMock,
    });

    await expect(
      client.chat('calc-agent', { message: 'hello' }),
    ).rejects.toBeInstanceOf(WorkbenchConflictError);
  });

  it('reconnects on unexpected EOF while Run is still active and calibrates final result', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    // First SSE stream ends prematurely without terminal frame
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        'data: {"type":"run.snapshot","runId":"9002","status":"streaming","answer":"","interactionRequired":false}\n\n',
        'data: {"type":"message.delta","runId":"9002","messageId":"m1","delta":"部分内容"}\n\n',
      ]),
    );
    // Calibration #1 sees streaming
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c1',
            runId: '9002',
            status: 'streaming',
            answer: '部分内容',
            modelId: null,
            modelName: null,
            agentVersion: 'v1',
            interactionRequired: false,
          },
        }),
        { status: 200 },
      ),
    );
    // Second SSE stream finishes
    fetchMock.mockResolvedValueOnce(
      sseResponse([
        'data: {"type":"run.completed","runId":"9002","status":"completed"}\n\n',
      ]),
    );
    // Calibration #2 sees completed
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          message: 'ok',
          data: {
            conversationId: 'c1',
            runId: '9002',
            status: 'completed',
            answer: '最终完整结果',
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
      accessToken: 'app-token-123',
      fetchImpl: fetchMock,
    });

    const { result } = await client.streamAndCalibrate({
      accepted: {
        conversationId: 'c1',
        runId: '9002',
        status: 'queued',
        resultUrl: '/basilcraw/api/application/v1/agents/a/conversations/c1/runs/9002',
        streamUrl: '/basilcraw/api/application/v1/agents/a/conversations/c1/runs/9002/stream',
      },
      maxReconnects: 2,
    });

    expect(result.status).toBe('completed');
    expect(result.answer).toBe('最终完整结果');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('publishes contracts and enforces hop-isolated gateway signature verification', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: 0, message: 'ok', data: { revision: 'rev-2' } }),
        { status: 200 },
      ),
    );

    const secret = 'gw-test-secret';
    const client = new WorkbenchPlatformClient({
      origin: 'https://workbench.example.com',
      accessToken: 'app-token-123',
      gatewaySharedSecret: secret,
      fetchImpl: fetchMock,
    });

    const published = await client.publishContract({ openapi: '3.0.3' }, '1.0.0', null);
    expect(published.revision).toBe('rev-2');

    const actor = JSON.stringify({ sub: 'emp_1', tenantId: 't_1' });
    const signature = crypto
      .createHmac('sha256', secret)
      .update(`POST:studio.app1.start_workflow:${actor}`)
      .digest('hex');

    const ok = await client.verifyGatewayRequest(
      {
        'x-workbench-gateway-actor': actor,
        'x-workbench-gateway-signature': signature,
      },
      { action: 'studio.app1.start_workflow', method: 'POST' },
    );
    expect(ok.verified).toBe(true);
    expect(ok.actorPayload.sub).toBe('emp_1');

    // Mixed Authorization header must be rejected
    await expect(
      client.verifyGatewayRequest(
        {
          authorization: 'Bearer leaked',
          'x-workbench-gateway-actor': actor,
          'x-workbench-gateway-signature': signature,
        },
        { action: 'studio.app1.start_workflow', method: 'POST' },
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
