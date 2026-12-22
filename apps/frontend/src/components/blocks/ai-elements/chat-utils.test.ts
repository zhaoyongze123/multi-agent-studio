import type { ConversationDto, MessageDto } from '@studio/contracts';
import { describe, expect, it } from 'vitest';
import {
  bindInlineCitationLinks,
  buildMarkdownExportFilename,
  detectClarificationPrompt,
  extractChartSeries,
  extractCitedIndices,
  extractEntityCitationsFromOutput,
  extractKpiMetrics,
  filterReferencedCitations,
  formatDurationLabel,
  formatToolDisplayName,
  groupConversationsByTime,
  loadComposerDraft,
  saveComposerDraft,
} from './chat-utils';

function makeConv(
  id: string,
  updatedAt: string,
  pinned = false,
): ConversationDto {
  return {
    id,
    applicationId: 'app_1',
    title: `会话 ${id}`,
    pinned,
    createdBy: 'u1',
    createdAt: updatedAt,
    updatedAt,
  };
}

describe('chat-utils', () => {
  it('groups conversations into pinned, today, yesterday, last7d, and older buckets', () => {
    const now = new Date('2026-06-15T15:00:00.000Z');
    const items: ConversationDto[] = [
      makeConv('c_pin', '2026-06-01T10:00:00.000Z', true),
      makeConv('c_today', '2026-06-15T12:00:00.000Z', false),
      makeConv('c_yest', '2026-06-14T10:00:00.000Z', false),
      makeConv('c_week', '2026-06-11T10:00:00.000Z', false),
      makeConv('c_old', '2026-05-20T10:00:00.000Z', false),
    ];

    const groups = groupConversationsByTime(items, now);
    expect(groups.map((g) => g.key)).toEqual(['pinned', 'today', 'yesterday', 'last7d', 'older']);
    expect(groups[0]?.items.map((c) => c.id)).toEqual(['c_pin']);
    expect(groups[1]?.items.map((c) => c.id)).toEqual(['c_today']);
    expect(groups[4]?.items.map((c) => c.id)).toEqual(['c_old']);
  });

  it('deduplicates conversations by id, enforces single-bucket membership, and handles local cross-day boundaries', () => {
    const now = new Date(2026, 5, 15, 0, 10, 0); // Local 2026-06-15 00:10:00
    const justBeforeMidnight = new Date(2026, 5, 14, 23, 59, 59).toISOString();
    const justAfterMidnight = new Date(2026, 5, 15, 0, 0, 1).toISOString();
    const earlierToday = new Date(2026, 5, 15, 0, 0, 0).toISOString();

    const items: ConversationDto[] = [
      makeConv('c_dup', earlierToday, false),
      makeConv('c_dup', justAfterMidnight, false),
      makeConv('c_yest_edge', justBeforeMidnight, false),
    ];

    const groups = groupConversationsByTime(items, now);
    expect(groups.map((g) => g.key)).toEqual(['today', 'yesterday']);
    expect(groups[0]?.items.map((c) => c.id)).toEqual(['c_dup']);
    expect(groups[0]?.items[0]?.updatedAt).toBe(justAfterMidnight);
    expect(groups[1]?.items.map((c) => c.id)).toEqual(['c_yest_edge']);
  });

  it('extracts prioritized KPI metrics and assigns warning tone for elevated discrepancy rate', () => {
    const kpis = extractKpiMetrics([
      {
        title: '核心指标',
        fields: [
          { label: '出库差异率', value: '6.25%' },
          { label: '实发数量', value: '320' },
          { label: '开票数量', value: '300' },
          { label: '核算金额', value: '¥128,400' },
          { label: '备注说明', value: '本批次包含跨仓调拨和手工补单记录，请财务核对' },
        ],
      },
    ]);

    expect(kpis.length).toBe(4);
    expect(kpis[0]?.label).toBe('出库差异率');
    expect(kpis[0]?.tone).toBe('warning');
    expect(kpis.some((k) => k.label === '备注说明')).toBe(false);
  });

  it('extracts chart series from numeric tables and falls back to quantity fields', () => {
    const fromTable = extractChartSeries(
      [
        {
          title: '分仓出库明细',
          columns: ['仓库', '实发数量', '状态'],
          rows: [
            ['华东仓', '180', '正常'],
            ['华南仓', '140', '正常'],
          ],
        },
      ],
      [],
    );
    expect(fromTable?.points).toHaveLength(2);
    expect(fromTable?.points[0]?.value).toBe(180);

    const fromSections = extractChartSeries([], [
      {
        title: '汇总',
        fields: [
          { label: '实发数量', value: '320' },
          { label: '开票数量', value: '300' },
        ],
      },
    ]);
    expect(fromSections?.points.map((p) => p.label)).toEqual(['实发数量', '开票数量']);
  });

  it('detects clarification prompt only from missing_parameters tool calls', () => {
    const plainTextMsg: MessageDto = {
      id: 'm1',
      conversationId: 'c1',
      role: 'assistant',
      content: '请提供批次号 batchId（例如 BATCH-2026-001）以便继续。',
      runId: null,
      metadata: { status: 'completed', parts: [] },
      attachments: [],
      createdAt: '2026-06-15T12:00:00.000Z',
    };
    expect(detectClarificationPrompt(plainTextMsg)).toBeNull();

    const msg: MessageDto = {
      id: 'm2',
      conversationId: 'c1',
      role: 'assistant',
      content: '启动流程前，请补充以下参数。',
      runId: null,
      metadata: {
        status: 'completed',
        parts: [
          {
            kind: 'tool_call',
            callId: 'tc1',
            toolName: 'start_workflow_task',
            status: 'completed',
            summary: 'missing_parameters',
            result: {
              status: 'missing_parameters',
              missingFields: [
                { key: 'targetId', label: '目标编号', description: '请输入目标单据编号' },
                'region',
              ],
            },
          },
        ],
      },
      attachments: [],
      createdAt: '2026-06-15T12:00:01.000Z',
    };

    const spec = detectClarificationPrompt(msg);
    expect(spec).not.toBeNull();
    expect(spec?.fields).toEqual([
      { key: 'targetId', label: '目标编号', placeholder: '请输入目标单据编号' },
      { key: 'region', label: 'region', placeholder: '请输入 region' },
    ]);
  });

  it('formats durations, tool names, and markdown export filenames cleanly', () => {
    expect(formatDurationLabel(320)).toBe('320ms');
    expect(formatDurationLabel(2340)).toBe('2.3s');
    expect(formatDurationLabel(0)).toBe('');
    expect(formatToolDisplayName('start_workflow_outbound_calc')).toBe('调度后台业务流程');
    expect(formatToolDisplayName('get_workflow_status')).toBe('查询流程进度');
    expect(formatToolDisplayName('query_outbound_batch_detail')).toBe('查询出库批次明细');
    expect(buildMarkdownExportFilename('出库核验 报告')).toMatch(/\.md$/);
  });

  it('extracts identity-backed approval and batch entity citations from nested run outputs', () => {
    const citations = extractEntityCitationsFromOutput({
      batchId: 'BATCH-2026-001',
      approval: {
        approvalId: 'APR-2026-8829',
        status: 'submitted',
        approver: '财务总监',
      },
      calc: {
        actualQty: 1200,
        invoiceQty: 1200,
        diffRate: '0.00%',
      },
    });

    const approval = citations.find((c) => c.entityType === 'approval');
    const batch = citations.find((c) => c.entityType === 'batch');
    expect(approval).toBeDefined();
    expect(approval?.targetId).toBe('APR-2026-8829');
    expect(batch).toBeDefined();
    expect(batch?.targetId).toBe('BATCH-2026-001');
  });

  it('binds real inline [n] citation tokens to interactive hash links without mutating code blocks or invalid indices', () => {
    const md = [
      '批次核验通过[1]，已提交审批[3]，但不存在的引用[9]保持原样。',
      '行内代码 `[1]` 和已有链接 [2](https://example.com) 均不改写。',
      '```json',
      '{"note": "[1] should stay literal"}',
      '```',
    ].join('\n');

    const citations = [
      { index: 1, id: 'c1', kind: 'execution' as const, label: '出库数据计算', refType: 'execution' as const, nodeId: 'nd_calc', targetId: 'nd_calc' },
      { index: 2, id: 'c2', kind: 'execution' as const, label: '维护与规则核验', refType: 'execution' as const, nodeId: 'nd_maintain', targetId: 'nd_maintain' },
      { index: 3, id: 'c3', kind: 'entity' as const, label: '审批单 APR-2026-0018', refType: 'entity' as const, entityType: 'approval' as const, targetId: 'APR-2026-0018' },
    ];

    const bound = bindInlineCitationLinks(md, citations);
    expect(bound).toContain('[1](#studio-cite-1)');
    expect(bound).toContain('[3](#studio-cite-3)');
    expect(bound).toContain('引用[9]保持原样');
    expect(bound).toContain('`[1]`');
    expect(bound).toContain('[2](https://example.com)');
    expect(bound).toContain('{"note": "[1] should stay literal"}');
  });

  it('filters citations strictly to indices actually referenced in visible text and hides Sources when uncited', () => {
    const citations = [
      { index: 1, id: 'c1', kind: 'execution' as const, label: '数据计算', targetId: 'nd_calc' },
      { index: 2, id: 'c2', kind: 'execution' as const, label: '维护核验', targetId: 'nd_maintain' },
      { index: 3, id: 'c3', kind: 'entity' as const, label: '审批单', targetId: 'APR-2026-0018' },
    ];

    // No inline citations -> returns empty list (hides 来源与依据 completely)
    expect(filterReferencedCitations(['本次评审已完成，质量分 92 分，预计 14 人天。'], citations)).toEqual([]);
    expect(filterReferencedCitations(['`[1]` inside inline code and [2](https://example.com)'], citations)).toEqual([]);

    // Partial inline citations -> keeps only actually referenced items with their matching indices
    const cited = filterReferencedCitations(['核验通过[1]，已提交审批[3]。'], citations);
    expect(cited.map((c) => c.index)).toEqual([1, 3]);
    expect(Array.from(extractCitedIndices(['参见[1]与[3]，代码 `[2]` 忽略']))).toEqual([1, 3]);
  });

  it('persists composer draft with quote while staying compatible with legacy plain-text drafts', () => {
    const store = new Map<string, string>();
    const originalWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    };
    try {
      saveComposerDraft('conv:c1', {
        text: '继续追问',
        quote: { text: '引用片段', messageId: 'msg_1' },
      });
      expect(loadComposerDraft('conv:c1')).toEqual({
        text: '继续追问',
        quote: { text: '引用片段', messageId: 'msg_1' },
      });

      // 无引用时保持旧纯文本格式，旧版本草稿仍可直接读取
      saveComposerDraft('conv:c1', { text: '仅正文' });
      expect(store.get('studio.chat.draft:conv:c1')).toBe('仅正文');
      expect(loadComposerDraft('conv:c1')).toEqual({ text: '仅正文' });
      store.set('studio.chat.draft:conv:c2', '旧版纯文本草稿');
      expect(loadComposerDraft('conv:c2')).toEqual({ text: '旧版纯文本草稿' });

      // 正文与引用均为空时清除草稿
      saveComposerDraft('conv:c1', { text: '  ' });
      expect(loadComposerDraft('conv:c1')).toEqual({ text: '' });
    } finally {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });
});



