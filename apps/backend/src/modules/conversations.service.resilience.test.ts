import { InternalServerErrorException } from '@nestjs/common';
import type { ConversationStreamEvent } from '@studio/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AgentInvocationCancelledError } from '../adapters/a2a-agent.adapter.js';
import type { StudioDb } from '../db/client.js';
import { conversations, messages } from '../db/schema.js';
import { ConversationsService } from './conversations.service.js';

function createResilienceHarness(options?: {
  orphanedStreamingRows?: Array<{
    id: string;
    conversationId: string;
    role: string;
    content: string;
    runId: string | null;
    metadata: Record<string, unknown>;
    createdAt: Date;
  }>;
}) {
  const now = new Date('2026-12-22T10:00:00.000Z');
  const insertedMessages: Array<Record<string, unknown>> = [];
  const updatedMessages: Array<Record<string, unknown>> = [];

  const convRow = {
    id: 'conv_1',
    applicationId: 'app_1',
    title: '测试会话',
    pinned: false,
    createdBy: 'user_1',
    mainAgentSessionCode: null,
    createdAt: now,
    updatedAt: now,
  };

  let selectIndex = 0;
  const dbMock = {
    select: vi.fn().mockImplementation(() => ({
      from: (table: unknown) => ({
        where: () => {
          const makeChain = (rows: unknown[]) => ({
            limit: async () => rows,
            orderBy: async () => rows,
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          });
          if (table === conversations) {
            return makeChain([convRow]);
          }
          if (table === messages) {
            selectIndex += 1;
            if (options?.orphanedStreamingRows && selectIndex === 1) {
              return makeChain(options.orphanedStreamingRows);
            }
            return makeChain([
              {
                id: 'msg_user_1',
                conversationId: 'conv_1',
                role: 'user',
                content: '测试输入',
                runId: null,
                metadata: { intent: 'ask' },
                createdAt: now,
              },
            ]);
          }
          return makeChain([]);
        },
      }),
    })),
    insert: vi.fn().mockImplementation(() => ({
      values: (val: Record<string, unknown>) => {
        const row = { ...val, createdAt: now };
        insertedMessages.push(row);
        return {
          onConflictDoNothing: () => ({
            returning: async () => [row],
          }),
          returning: async () => [row],
        };
      },
    })),
    update: vi.fn().mockImplementation((table: unknown) => ({
      set: (val: Record<string, unknown>) => ({
        where: () => {
          if (table === messages) {
            const existing = insertedMessages.find((m) => m.role === 'assistant') ?? {
              id: 'msg_orphan_1',
              conversationId: 'conv_1',
              role: 'assistant',
              runId: null,
              createdAt: now,
            };
            const updated = { ...existing, ...val, createdAt: now };
            updatedMessages.push(updated);
            return {
              returning: async () => [updated],
            };
          }
          return {
            returning: async () => [convRow],
          };
        },
      }),
    })),
  } as unknown as StudioDb;

  const appsService = {
    getById: vi.fn().mockResolvedValue({
      id: 'app_1',
      name: '测试应用',
      description: 'desc',
      workflowId: 'wf_1',
      publishedVersionId: 'ver_1',
      mainAgentId: 'main_agent_1',
      status: 'published',
    }),
    resolveRuntimeApplication: vi.fn().mockImplementation((app) => app),
  };
  const runsService = {};
  const wfToolAdapter = {
    resolveApplicationCapabilities: vi.fn().mockResolvedValue({}),
    compileToolsForApplication: vi.fn().mockResolvedValue([]),
    buildRunDigests: vi.fn().mockResolvedValue([]),
  };
  const eventStore = {};
  const testAdapter = { runTurn: vi.fn() };
  const wbAdapter = testAdapter;

  const service = new ConversationsService(
    dbMock,
    appsService as never,
    runsService as never,
    wfToolAdapter as never,
    eventStore as never,
    testAdapter as never,
    wbAdapter as never,
  );

  const emitted: ConversationStreamEvent[] = [];
  service.subscribeConversationEvents('conv_1', (ev) => {
    emitted.push(ev);
  });

  return { service, testAdapter, emitted, updatedMessages };
}

describe('ConversationsService sendMessage/cancelTurn resilience', () => {
  it('persists model-generated followups with standard ask intent instead of read-only explain', async () => {
    const { service, testAdapter } = createResilienceHarness();
    testAdapter.runTurn.mockResolvedValue({
      finalText: '请确认核验规则。',
      triggeredRunIds: [],
      toolCalls: [],
      followups: ['数量差异为 0 且金额差异不超过 1% 才通过'],
    });

    const res = await service.sendMessage('conv_1', { content: '帮我核对批次' });
    expect(res.assistantMessage.suggestedFollowups).toEqual([
      expect.objectContaining({
        prompt: '数量差异为 0 且金额差异不超过 1% 才通过',
        intent: 'ask',
      }),
    ]);
  });

  it('transitions placeholder message to failed and emits message.completed when adapter throws', async () => {
    const { service, testAdapter, emitted, updatedMessages } = createResilienceHarness();
    testAdapter.runTurn.mockRejectedValue(new Error('Sandbox service /main-agent/step returned HTTP 413'));

    const pending = service.sendMessage('conv_1', { content: '识别图片' });
    await expect(pending).rejects.toThrow(InternalServerErrorException);
    await expect(pending).rejects.toThrow('消息处理失败，请稍后重试');

    const lastUpdated = updatedMessages.at(-1);
    expect(lastUpdated?.content).toBe('生成失败，请稍后重试');
    expect(lastUpdated?.metadata).toEqual(
      expect.objectContaining({
        status: 'failed',
        error: 'Sandbox service /main-agent/step returned HTTP 413',
      }),
    );
    expect(
      emitted.some(
        (ev) =>
          ev.type === 'message.completed' &&
          ev.message.metadata?.status === 'failed',
      ),
    ).toBe(true);
  });

  it('transitions placeholder message to completed and returns cleanly when turn is cancelled', async () => {
    const { service, testAdapter, emitted, updatedMessages } = createResilienceHarness();
    testAdapter.runTurn.mockRejectedValue(new AgentInvocationCancelledError('cancelled by user'));

    const res = await service.sendMessage('conv_1', { content: '执行任务' });
    expect(res.assistantMessage.metadata?.status).toBe('completed');
    expect(res.assistantMessage.metadata?.cancelled).toBe(true);
    expect(updatedMessages.at(-1)?.content).toBe('已停止生成。');
    expect(
      emitted.some(
        (ev) =>
          ev.type === 'message.completed' &&
          ev.message.metadata?.status === 'completed',
      ),
    ).toBe(true);
  });

  it('cleans up orphaned streaming messages when cancelTurn is called without active controller', async () => {
    const now = new Date('2026-12-22T10:00:00.000Z');
    const { service, emitted, updatedMessages } = createResilienceHarness({
      orphanedStreamingRows: [
        {
          id: 'msg_orphan_1',
          conversationId: 'conv_1',
          role: 'assistant',
          content: '',
          runId: null,
          metadata: {
            status: 'streaming',
            parts: [{ kind: 'text', id: 'part_1', text: '' }],
          },
          createdAt: now,
        },
      ],
    });

    const result = await service.cancelTurn('conv_1');
    expect(result).toEqual({ ok: true, cancelled: true });
    expect(updatedMessages.at(-1)?.content).toBe('已停止生成。');
    expect(
      emitted.some(
        (ev) =>
          ev.type === 'message.completed' &&
          ev.message.id === 'msg_orphan_1' &&
          ev.message.metadata?.status === 'completed',
      ),
    ).toBe(true);
  });

  it('keeps parts in true chronological order across text and tool calls', async () => {
    const { service, testAdapter, emitted, updatedMessages } = createResilienceHarness();
    testAdapter.runTurn.mockImplementation(
      async (
        _req: unknown,
        _exec: unknown,
        onEvent?: (ev: Record<string, unknown>) => Promise<void>,
      ) => {
        await onEvent?.({ type: 'text_delta', text: '先检索资料。' });
        await onEvent?.({
          type: 'tool_call_requested',
          callId: 'call_web_1',
          toolName: 'search_web',
          args: { query: 'openai' },
        });
        await onEvent?.({
          type: 'tool_call_resolved',
          callId: 'call_web_1',
          toolName: 'search_web',
          result: { content: 'ok' },
        });
        await onEvent?.({ type: 'text_delta', text: '最终答案。' });
        return { finalText: '先检索资料。最终答案。', triggeredRunIds: [], toolCalls: [] };
      },
    );

    const res = await service.sendMessage('conv_1', { content: '帮我检索' });
    const parts = (res.assistantMessage.metadata?.parts ?? []) as Array<{
      kind: string;
      text?: string;
      callId?: string;
      args?: Record<string, unknown>;
    }>;
    expect(parts.map((p) => p.kind)).toEqual(['text', 'tool_call', 'text']);
    expect(parts[0]?.text).toBe('先检索资料。');
    expect(parts[1]?.args).toEqual({ query: 'openai' });
    expect(parts[2]?.text).toBe('最终答案。');

    const deltaPartIds = emitted
      .filter((ev) => ev.type === 'message.delta')
      .map((ev) => ev.partId);
    expect(deltaPartIds).toHaveLength(2);
    expect(deltaPartIds[0]).not.toBe(deltaPartIds[1]);

    const lastUpdated = updatedMessages.at(-1);
    const persistedParts = (lastUpdated?.metadata as { parts?: Array<{ kind: string }> })?.parts;
    expect(persistedParts?.map((p) => p.kind)).toEqual(['text', 'tool_call', 'text']);
  });

  it('falls back to rule-based followups when model returns none (deterministic/CI mode)', async () => {
    const { service, testAdapter } = createResilienceHarness();
    testAdapter.runTurn.mockResolvedValue({
      finalText: 'OpenAI 是一家人工智能研究与部署公司，长期推进大模型与工具生态建设。',
      triggeredRunIds: [],
      toolCalls: [],
    });

    const res = await service.sendMessage('conv_1', { content: '介绍一下 OpenAI' });
    const followups = res.assistantMessage.suggestedFollowups ?? [];
    expect(followups.length).toBeGreaterThan(0);
    expect(followups.length).toBeLessThanOrEqual(3);
    expect(followups.every((f) => f.intent !== 'execute')).toBe(true);
  });
});
