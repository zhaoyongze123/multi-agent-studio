import { describe, expect, it } from 'vitest';
import type { VariableDef } from '../../packages/workflow-dsl/src/index.js';
import {
  BUSINESS_INSIGHT_WORKFLOW_PRESET,
  REQUIREMENT_REVIEW_WORKFLOW_PRESET,
} from '../fixtures/workflow-presets/enterprise-presets.mjs';
import { OUTBOUND_CALC_WORKFLOW_PRESET } from '../fixtures/workflow-presets/outbound-calc-workflow.mjs';
import { selectVisibleInlineTools } from '@/components/blocks/ai-elements/chat-utils';
import type { UnifiedToolCallItem } from '@/components/blocks/ai-elements/ToolCallCard';
import {
  buildBusinessPresentation,
  buildExecutionPresentation,
  evaluateThresholdTone,
  shouldRenderHeadline,
  shouldRenderNarrative,
} from '@/features/conversation/business-presentation';

const riskNode = BUSINESS_INSIGHT_WORKFLOW_PRESET.nodes.find((n) => n.id === 'nd_risk');
const riskOutputSchema = riskNode?.type === 'agent' ? riskNode.config.outputSchema : undefined;

describe('execution presentation', () => {
  it('hides raw JSON stream and exposes structured summary, metrics and business badge once', () => {
    const output = {
      summary: '高风险 · 需要人工复核',
      riskLevel: 'high',
      complianceScore: 54,
      anomalyRows: 1,
    };
    const execution = buildExecutionPresentation({
      output,
      streamingText: JSON.stringify(output),
      dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
      outputSchema: riskOutputSchema,
    });
    expect(execution.narrative).toBeNull();
    expect(execution.rawStructuredText).toBe(JSON.stringify(output));
    expect(execution.presentation.headline).toBe('高风险 · 需要人工复核');
    expect(execution.presentation.badges).toEqual([
      {
        key: 'riskLevel',
        label: '风险等级',
        value: '高风险 · 需要人工复核',
        tone: 'danger',
      },
    ]);
    // Badge-represented fields are formatted with their badge label and not duplicated into standardFields
    expect(execution.presentation.heroMetrics[0]?.value).toBe('54 分');
    expect(execution.presentation.heroMetrics[0]?.tone).toBe('danger');
    expect(
      execution.presentation.standardFields.some((field) => field.rawKey === 'riskLevel'),
    ).toBe(false);
  });

  it('applies deterministic narrative-over-headline priority without fuzzy string deduplication', () => {
    const summary = '高风险，需要人工复核';
    const fullReport = `完整报告：批次 BATCH-2026-001 存在出库与开票不一致，结论为${summary}。`;
    const execution = buildExecutionPresentation({
      output: { summary },
      streamingText: fullReport,
    });
    expect(execution.narrative).toBe(fullReport);
    expect(shouldRenderNarrative(fullReport, execution.presentation.headline)).toBe(true);
    expect(shouldRenderHeadline(fullReport, execution.presentation.headline)).toBe(false);

    // When narrative is absent, headline serves as deterministic fallback
    expect(shouldRenderNarrative(null, summary)).toBe(false);
    expect(shouldRenderHeadline(null, summary)).toBe(true);
  });

  it('marks in-progress structured JSON as pending instead of rendering it as chat text', () => {
    const execution = buildExecutionPresentation({ streamingText: '{"riskLevel": "high"' });
    expect(execution.narrative).toBeNull();
    expect(execution.output).toBeNull();
    expect(execution.structuredInProgress).toBe(true);
    expect(execution.rawStructuredText).toBe('{"riskLevel": "high"');
  });

  it('parses a complete fenced JSON stream into structured output without needing declared output yet', () => {
    const execution = buildExecutionPresentation({
      streamingText: '```json\n{"riskLevel":"low","summary":"低风险"}\n```',
      dsl: BUSINESS_INSIGHT_WORKFLOW_PRESET,
      outputSchema: riskOutputSchema,
    });
    expect(execution.output).toEqual({ riskLevel: 'low', summary: '低风险' });
    expect(execution.structuredInProgress).toBe(false);
    expect(execution.narrative).toBeNull();
    expect(execution.presentation.badges[0]?.value).toBe('低风险');
  });

  it('isolates technical DSL fields from business chat view, promotes hero metrics with declarative thresholds, and extracts generic entity', () => {
    const presentation = buildBusinessPresentation(
      {
        calc: {
          batchId: 'BATCH-2026-001',
          totalShippedQty: 1200,
          totalBilledQty: 1200,
          discrepancyRate: 0,
          totalAmount: 486000,
          abnormalItems: [],
        },
        maintain: {
          passed: true,
          summary: '复核通过，无异常明细',
          issues: [],
          dataRevision: 2,
        },
        approval: {
          approvalId: 'APR-2026-0018',
          status: 'submitted',
          idempotentReused: false,
        },
      },
      OUTBOUND_CALC_WORKFLOW_PRESET,
      [],
      undefined,
      'reading',
    );

    // Hero metrics promoted via DSL importance: 'hero' & ordered by presentation.order
    expect(presentation.heroMetrics.map((m) => m.rawKey)).toEqual([
      'discrepancyRate',
      'totalAmount',
    ]);
    expect(presentation.heroMetrics[0]?.value).toBe('0.00%');
    expect(presentation.heroMetrics[0]?.tone).toBe('success');
    expect(presentation.heroMetrics[1]?.value).toBe('¥486,000');

    // Technical fields strictly isolated from business chat view
    const allBusinessKeys = [
      ...presentation.heroMetrics.map((m) => m.key),
      ...presentation.standardFields.map((f) => f.key),
      ...presentation.sections.flatMap((s) => s.fields.map((f) => f.key)),
    ];
    expect(allBusinessKeys.some((k) => k.includes('dataRevision'))).toBe(false);
    expect(allBusinessKeys.some((k) => k.includes('idempotentReused'))).toBe(false);
    expect(presentation.technicalFields.some((f) => f.key.endsWith('dataRevision'))).toBe(true);
    expect(presentation.technicalFields.some((f) => f.key.endsWith('idempotentReused'))).toBe(true);

    // Standard fields ordered cleanly with units and declarative emptyLabel
    expect(presentation.standardFields.map((f) => `${f.label}:${f.value}`)).toEqual([
      '实发数量:1,200 件',
      '开票数量:1,200 件',
      '异常明细:0 条',
    ]);

    // Generic business entity extracted via presentation.entityType
    expect(presentation.entities).toHaveLength(1);
    expect(presentation.entities[0]).toMatchObject({
      entityType: 'approval',
      entityId: 'APR-2026-0018',
      title: '出库差异核验审批单',
      status: '已提交',
      tone: 'info',
    });
    // Entity status badge is not duplicated in top badges
    expect(presentation.badges.some((b) => b.key === 'status')).toBe(false);
  });

  it('filters sub-agent compact surface to non-empty incremental detail tables without exposing empty noise', () => {
    const calcNode = OUTBOUND_CALC_WORKFLOW_PRESET.nodes.find((n) => n.id === 'nd_calc');
    const calcSchema = calcNode?.type === 'agent' ? calcNode.config.outputSchema : undefined;

    // Round 1: has 1 abnormal item -> compact surface exposes ONLY the non-empty detail table
    const round1Compact = buildBusinessPresentation(
      {
        batchId: 'BATCH-2026-001',
        totalShippedQty: 1200,
        totalBilledQty: 1125,
        discrepancyRate: 0.0625,
        totalAmount: 455625,
        abnormalItems: [
          {
            sku: 'SKU-1042',
            shippedQty: 1200,
            billedQty: 1125,
            diffQty: 75,
            reason: 'WMS 已出库但开票台账缺失',
          },
        ],
      },
      OUTBOUND_CALC_WORKFLOW_PRESET,
      [],
      calcSchema,
      'compact',
    );
    expect(round1Compact.heroMetrics).toHaveLength(0);
    expect(round1Compact.standardFields).toHaveLength(0);
    expect(round1Compact.tables).toHaveLength(1);
    expect(round1Compact.tables[0]?.label).toBe('异常明细');
    expect(round1Compact.tables[0]?.columns.map((c) => c.label)).toEqual([
      '商品编码',
      '实发数量',
      '开票数量',
      '差异数量',
      '异常原因',
    ]);
    expect(round1Compact.tables[0]?.rows[0]?.diffQty).toBe('75 件');

    // Round 2: abnormalItems is empty -> compact surface renders ZERO redundant result chrome
    const round2Compact = buildBusinessPresentation(
      {
        batchId: 'BATCH-2026-001',
        totalShippedQty: 1200,
        totalBilledQty: 1200,
        discrepancyRate: 0,
        totalAmount: 486000,
        abnormalItems: [],
      },
      OUTBOUND_CALC_WORKFLOW_PRESET,
      [],
      calcSchema,
      'compact',
    );
    expect(round2Compact.heroMetrics).toHaveLength(0);
    expect(round2Compact.standardFields).toHaveLength(0);
    expect(round2Compact.tables).toHaveLength(0);
    expect(round2Compact.entities).toHaveLength(0);
  });

  it('renders a completely unrelated custom workflow (IT/Claim refund) purely from DSL Schema with zero frontend hardcoding', () => {
    const customSchema: VariableDef[] = [
      {
        key: 'slaBreachRate',
        type: 'number',
        required: true,
        presentation: {
          label: 'SLA 违约率',
          format: 'percent',
          importance: 'hero',
          order: 1,
          thresholds: [
            { op: 'eq', value: 0, tone: 'success' },
            { op: 'gt', value: 0.05, tone: 'danger' },
            { op: 'gt', value: 0.01, tone: 'warning' },
          ],
        },
      },
      {
        key: 'refundAmount',
        type: 'number',
        required: true,
        presentation: {
          label: '赔付金额',
          format: 'currency',
          importance: 'hero',
          order: 2,
        },
      },
      {
        key: 'ticketCount',
        type: 'number',
        required: true,
        presentation: {
          label: '受影响工单',
          format: 'number',
          unit: '单',
          importance: 'standard',
          order: 1,
        },
      },
      {
        key: 'claimId',
        type: 'string',
        required: true,
        presentation: {
          label: '理赔单号',
          entityType: 'claim_ticket',
          entityTitle: '企业 SLA 违约理赔单',
          entityStatusKey: 'claimState',
        },
      },
      {
        key: 'claimState',
        type: 'string',
        required: true,
        presentation: {
          label: '理赔状态',
          badges: {
            issued: { label: '已签发', tone: 'success' },
            reviewing: { label: '复核中', tone: 'warning' },
          },
        },
      },
      {
        key: 'lineItems',
        type: 'array',
        required: false,
        presentation: {
          label: '受影响服务明细',
          surfaces: ['reading', 'compact'],
          columns: [
            { key: 'service', label: '服务名', order: 1 },
            { key: 'downtimeMin', label: '不可用时长', format: 'number', unit: '分钟', order: 2 },
          ],
        },
      },
      {
        key: 'internalAuditHash',
        type: 'string',
        required: false,
        presentation: { label: '审计哈希', visibility: 'technical' },
      },
    ];

    const pres = buildBusinessPresentation(
      {
        slaBreachRate: 0.08,
        refundAmount: 12500,
        ticketCount: 6,
        claimId: 'CLM-2026-9901',
        claimState: 'issued',
        lineItems: [{ service: 'payments-api', downtimeMin: 18 }],
        internalAuditHash: 'sha256:abcdef',
      },
      null,
      [],
      customSchema,
      'reading',
    );

    expect(pres.heroMetrics.map((m) => `${m.label}:${m.value}:${m.tone}`)).toEqual([
      'SLA 违约率:8.00%:danger',
      '赔付金额:¥12,500:default',
    ]);
    expect(pres.standardFields.map((f) => `${f.label}:${f.value}`)).toEqual(['受影响工单:6 单']);
    expect(pres.entities).toEqual([
      {
        entityType: 'claim_ticket',
        entityId: 'CLM-2026-9901',
        title: '企业 SLA 违约理赔单',
        status: '已签发',
        tone: 'success',
        fieldKey: 'claimId',
        statusKey: 'claimState',
      },
    ]);
    expect(pres.tables[0]?.label).toBe('受影响服务明细');
    expect(pres.tables[0]?.rows[0]?.downtimeMin).toBe('18 分钟');
    expect(pres.technicalFields.map((f) => f.rawKey)).toEqual(['internalAuditHash']);
    expect(evaluateThresholdTone(0.02, customSchema[0]!.presentation!.thresholds)).toBe('warning');
  });

  it('renders REQUIREMENT_REVIEW_WORKFLOW_PRESET finalize output with generic review_record entity and jsonSchema fallback', () => {
    const pres = buildBusinessPresentation(
      {
        finalDelivery: {
          reviewRecordId: 'REV-2026-4012',
          status: 'approved',
          qualityScore: 92,
          estimatedEffortDays: 14,
          riskCount: 1,
          milestones: [
            { phase: 'M1', deliverable: '契约文档', owner: '后端' },
          ],
        },
      },
      REQUIREMENT_REVIEW_WORKFLOW_PRESET,
      [],
      undefined,
      'reading',
    );
    expect(pres.heroMetrics.map((m) => m.value)).toEqual(['92 分', '14 人天']);
    expect(pres.heroMetrics[0]?.tone).toBe('success');
    expect(pres.entities[0]).toMatchObject({
      entityType: 'review_record',
      entityId: 'REV-2026-4012',
      title: '研发架构方案评审单',
      status: '已定稿',
      tone: 'success',
    });
    expect(pres.tables[0]?.columns.map((c) => c.label)).toEqual(['阶段', '交付物', '负责角色']);

    // Generic jsonSchema.items.properties fallback without explicit presentation.columns
    const fallbackPres = buildBusinessPresentation(
      {
        records: [{ code: 'INV-01', qty: 42 }],
      },
      null,
      [],
      [
        {
          key: 'records',
          type: 'array',
          required: false,
          presentation: { label: '台账明细' },
          jsonSchema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                code: { type: 'string', title: '单据编号' },
                qty: { type: 'number', title: '单据数量' },
              },
            },
          },
        },
      ],
    );
    expect(fallbackPres.tables[0]?.columns.map((c) => c.label)).toEqual(['单据编号', '单据数量']);
    expect(fallbackPres.tables[0]?.rows[0]?.qty).toBe('42');
  });

  it('preserves full chronological order for running/failed tool calls and only aggregates completed calls beyond limit', () => {
    const runningTools: UnifiedToolCallItem[] = [
      { callId: 'c1', toolName: 'step_one', status: 'completed' },
      { callId: 'c2', toolName: 'step_two', status: 'completed' },
      { callId: 'c3', toolName: 'step_three', status: 'completed' },
      { callId: 'c4', toolName: 'step_four', status: 'running' },
    ];
    const runningSelection = selectVisibleInlineTools(runningTools, false, 3);
    expect(runningSelection.hasActiveOrFailed).toBe(true);
    expect(runningSelection.hiddenCount).toBe(0);
    expect(runningSelection.visibleTools.map((t) => t.callId)).toEqual(['c1', 'c2', 'c3', 'c4']);

    const failedTools: UnifiedToolCallItem[] = [
      { callId: 'c1', toolName: 'step_one', status: 'completed' },
      { callId: 'c2', toolName: 'step_two', status: 'completed' },
      { callId: 'c3', toolName: 'step_three', status: 'completed' },
      { callId: 'c4', toolName: 'step_four', status: 'failed', error: 'timeout' },
    ];
    const failedSelection = selectVisibleInlineTools(failedTools, false, 3);
    expect(failedSelection.hiddenCount).toBe(0);
    expect(failedSelection.visibleTools).toHaveLength(4);

    const completedTools: UnifiedToolCallItem[] = [
      { callId: 'c1', toolName: 'step_one', status: 'completed' },
      { callId: 'c2', toolName: 'step_two', status: 'completed' },
      { callId: 'c3', toolName: 'step_three', status: 'completed' },
      { callId: 'c4', toolName: 'step_four', status: 'completed' },
      { callId: 'c5', toolName: 'step_five', status: 'completed' },
    ];
    const collapsed = selectVisibleInlineTools(completedTools, false, 3);
    expect(collapsed.hiddenCount).toBe(2);
    expect(collapsed.visibleTools).toHaveLength(3);

    const expanded = selectVisibleInlineTools(completedTools, true, 3);
    expect(expanded.hiddenCount).toBe(0);
    expect(expanded.visibleTools).toHaveLength(5);
  });
});
