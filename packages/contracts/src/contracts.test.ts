import { describe, expect, it } from 'vitest';
import {
  ConversationCitationPartSchema,
  createInitialSnapshot,
  fitContextReferencesToBudget,
  MAX_REFERENCE_EXCERPT_CHARS,
  MAX_REFERENCES_TOTAL_CHARS,
  MAX_SUGGESTED_FOLLOWUPS,
  MessageSchema,
  reduceExecutionEvents,
  resolveMessageIntentPolicy,
  sanitizeSuggestedFollowups,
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
    expect(SendMessageRequestSchema.safeParse({ content: '', attachmentIds: ['att_1'] }).success).toBe(true);
    expect(SendMessageRequestSchema.safeParse({ content: '   ' }).success).toBe(false);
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

describe('PR3 evidence citations and suggested followups contracts', () => {
  it('accepts citation parts with file version and locator metadata', () => {
    const parsed = ConversationCitationPartSchema.safeParse({
      kind: 'citation',
      id: 'cit_art_1',
      refType: 'artifact',
      label: '核验报告.xlsx',
      detail: 'v2',
      runId: 'run_1',
      artifactId: 'art_1',
      version: 2,
      mimeType: 'text/csv',
      sizeBytes: 1024,
      locator: { sheet: '明细', range: 'A3:C3' },
      excerpt: '合同编号,合同金额,付款金额',
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.locator?.sheet).toBe('明细');
  });

  it('sanitizes suggested followups: max three, trimmed, non-empty, deduplicated', () => {
    const valid = [
      { id: 'fu_1', label: '解释结论依据', prompt: '请解释结论依据。', intent: 'explain' },
      { id: 'fu_2', label: '查看数据依据', prompt: '请列出数据依据。', intent: 'explain' },
      // 与 fu_1 标签重复
      { id: 'fu_3', label: ' 解释结论依据 ', prompt: '另一条问题。', intent: 'explain' },
      { id: 'fu_4', label: '重新执行任务', prompt: '请重新执行任务。', intent: 'execute' },
      { id: 'fu_5', label: '第四条', prompt: '超过三条限制。', intent: 'ask' },
    ];
    const sanitized = sanitizeSuggestedFollowups(valid);
    expect(sanitized).toHaveLength(MAX_SUGGESTED_FOLLOWUPS);
    expect(sanitized.map((f) => f.id)).toEqual(['fu_1', 'fu_2', 'fu_4']);
    expect(sanitized[2]?.intent).toBe('execute');

    const invalid = sanitizeSuggestedFollowups([
      { id: 'bad_1', label: '   ', prompt: '空标签', intent: 'ask' },
      { id: 'bad_2', label: '正常', prompt: '', intent: 'ask' },
      { id: 'bad_3', label: 'x'.repeat(61), prompt: '超长标签', intent: 'ask' },
      { id: 'bad_4', label: '正常', prompt: 'x'.repeat(401), intent: 'ask' },
      { id: 'bad_5', label: '正常', prompt: '非法意图', intent: 'unknown' },
      null,
      'text',
    ]);
    expect(invalid).toHaveLength(0);
    expect(sanitizeSuggestedFollowups(undefined)).toEqual([]);
  });

  it('keeps historical messages without suggestedFollowups readable and accepts confirmed execute', () => {
    const historical = MessageSchema.parse({
      id: 'msg_old',
      conversationId: 'conv_1',
      role: 'assistant',
      content: '旧回答',
      runId: null,
      metadata: {},
      attachments: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(historical.suggestedFollowups).toBeUndefined();

    const withFollowups = MessageSchema.parse({
      id: 'msg_new',
      conversationId: 'conv_1',
      role: 'assistant',
      content: '新回答',
      runId: null,
      metadata: {},
      attachments: [],
      suggestedFollowups: [
        { id: 'fu_1', label: '查看数据依据', prompt: '请列出数据依据。', intent: 'explain' },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(withFollowups.suggestedFollowups).toHaveLength(1);

    const confirmed = SendMessageRequestSchema.safeParse({
      content: '请重新执行任务',
      intent: 'execute',
      confirmed: true,
    });
    expect(confirmed.success).toBe(true);
  });
});
