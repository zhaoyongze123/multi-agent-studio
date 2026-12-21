import { describe, expect, it } from 'vitest';
import {
  createInitialSnapshot,
  fitContextReferencesToBudget,
  MAX_REFERENCE_EXCERPT_CHARS,
  MAX_REFERENCES_TOTAL_CHARS,
  MessageSchema,
  reduceExecutionEvents,
  resolveMessageIntentPolicy,
  SendMessageRequestSchema,
  type ExecutionEvent,
} from './index.js';

describe('contracts reducer', () => {
  it('reduces events deterministically and deduplicates by seq', () => {
    const init = createInitialSnapshot('run_1', 'wf_1', 'ver_1');
    const events: ExecutionEvent[] = [
      {
        eventId: 'e1',
        runId: 'run_1',
        seq: 1,
        timestamp: '2026-12-16T10:00:00Z',
        type: 'workflow.started',
        payload: {},
      },
      {
        eventId: 'e2',
        runId: 'run_1',
        seq: 2,
        timestamp: '2026-12-16T10:00:01Z',
        nodeId: 'nd_dev',
        attempt: 1,
        type: 'node.started',
        payload: { sessionCode: 'sess_1' },
      },
      {
        eventId: 'e2_dup',
        runId: 'run_1',
        seq: 2,
        timestamp: '2026-12-16T10:00:01Z',
        nodeId: 'nd_dev',
        attempt: 1,
        type: 'node.failed',
        payload: {},
      },
      {
        eventId: 'e3',
        runId: 'run_1',
        seq: 3,
        timestamp: '2026-12-16T10:00:02Z',
        nodeId: 'nd_dev',
        attempt: 1,
        type: 'node.completed',
        payload: { output: { version: 1 }, durationMs: 1000 },
      },
    ];

    const snap = reduceExecutionEvents(init, events);
    expect(snap.status).toBe('running');
    expect(snap.appliedSeq).toBe(3);
    expect(snap.nodes.nd_dev?.status).toBe('succeeded');
    expect(snap.nodes.nd_dev?.attempts[0]?.output).toEqual({ version: 1 });
  });
});

describe('conversation reference contracts', () => {
  it('accepts valid message/artifact/run/attachment references and rejects malformed ones', () => {
    const parsed = SendMessageRequestSchema.safeParse({
      content: '请解释这段内容',
      intent: 'explain',
      clientRequestId: 'req-0001-abcd',
      references: [
        { id: 'ref_1', kind: 'message', sourceId: 'msg_1', excerpt: '原文片段' },
        { id: 'ref_2', kind: 'artifact', sourceId: 'art_1', version: 2, locator: { sheet: '明细', range: 'A3:C3' } },
        { id: 'ref_3', kind: 'run', sourceId: 'run_1', locator: { nodeId: 'nd_calc', invocationId: 'inv_1' } },
        { id: 'ref_4', kind: 'attachment', sourceId: 'att_1' },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.references).toHaveLength(4);
    expect(parsed.success && parsed.data.intent).toBe('explain');

    // 未知引用类型 / 非法定位字段 / 超长摘录必须被拒绝
    expect(
      SendMessageRequestSchema.safeParse({
        content: 'x',
        references: [{ kind: 'unknown', sourceId: 's1' }],
      }).success,
    ).toBe(false);
    expect(
      SendMessageRequestSchema.safeParse({
        content: 'x',
        references: [{ kind: 'message', sourceId: 'm1', locator: { bogus: 1 } }],
      }).success,
    ).toBe(false);
    expect(
      SendMessageRequestSchema.safeParse({
        content: 'x',
        references: [{ kind: 'message', sourceId: 'm1', excerpt: 'a'.repeat(MAX_REFERENCE_EXCERPT_CHARS + 1) }],
      }).success,
    ).toBe(false);
    expect(SendMessageRequestSchema.safeParse({ content: 'x', intent: 'unknown' }).success).toBe(false);
  });

  it('keeps historical messages without references/intent readable', () => {
    const historical = MessageSchema.parse({
      id: 'msg_old',
      conversationId: 'conv_1',
      role: 'user',
      content: '旧消息',
      runId: null,
      metadata: { batchId: 'BATCH-OLD' },
      attachments: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(historical.references).toBeUndefined();
    expect(historical.intent).toBeUndefined();
  });

  it('maps intents to execution policies and bounds reference context budget', () => {
    expect(resolveMessageIntentPolicy(undefined)).toBe('standard');
    expect(resolveMessageIntentPolicy('ask')).toBe('standard');
    expect(resolveMessageIntentPolicy('execute')).toBe('execute');
    for (const readonlyIntent of ['explain', 'summarize', 'translate', 'rewrite', 'regenerate', 'resummarize'] as const) {
      expect(resolveMessageIntentPolicy(readonlyIntent)).toBe('read_only');
    }

    const refs = Array.from({ length: 10 }, (_, idx) => ({
      id: `ref_${idx}`,
      kind: 'message' as const,
      sourceId: `msg_${idx}`,
      excerpt: 'x'.repeat(MAX_REFERENCE_EXCERPT_CHARS),
    }));
    const fitted = fitContextReferencesToBudget(refs);
    expect(fitted).toHaveLength(8);
    const totalChars = fitted.reduce((sum, ref) => sum + (ref.excerpt?.length ?? 0), 0);
    expect(totalChars).toBeLessThanOrEqual(MAX_REFERENCES_TOTAL_CHARS);
    expect(fitted[0]?.excerpt).toHaveLength(MAX_REFERENCE_EXCERPT_CHARS);
  });
});
