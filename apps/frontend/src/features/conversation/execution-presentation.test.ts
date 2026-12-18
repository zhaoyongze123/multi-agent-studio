import { describe, expect, it } from 'vitest';
import { BUSINESS_INSIGHT_WORKFLOW_PRESET } from '@studio/workflow-dsl';
import {
  buildExecutionPresentation,
  shouldRenderHeadline,
  shouldRenderNarrative,
} from './business-presentation';

const riskNode = BUSINESS_INSIGHT_WORKFLOW_PRESET.nodes.find((n) => n.id === 'nd_risk');
const riskOutputSchema = riskNode?.type === 'agent' ? riskNode.config.outputSchema : undefined;

describe('execution presentation', () => {
  it('hides raw JSON stream and exposes structured summary, metrics and business badge once', () => {
    const output = {
      summary: '高风险 · 需要人工复核',
      riskLevel: 'high',
      discrepancyRate: 0.0625,
      threshold: 0.02,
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
    expect(
      execution.presentation.sections
        .flatMap((section) => section.fields)
        .some((field) => field.key.endsWith('riskLevel') && field.value === 'high'),
    ).toBe(true);
  });

  it('keeps natural language report and avoids duplicate summary headline', () => {
    const summary = '高风险，需要人工复核';
    const fullReport = `完整报告：批次 BATCH-2026-001 存在出库与开票不一致，结论为${summary}。`;
    const execution = buildExecutionPresentation({
      output: { summary },
      streamingText: fullReport,
    });
    expect(execution.narrative).toBe(fullReport);
    expect(shouldRenderNarrative(fullReport, execution.presentation.headline)).toBe(true);
    expect(shouldRenderHeadline(fullReport, execution.presentation.headline)).toBe(false);

    const identical = buildExecutionPresentation({
      output: { summary: fullReport },
      streamingText: fullReport,
    });
    expect(shouldRenderNarrative(identical.narrative, identical.presentation.headline)).toBe(false);
    expect(shouldRenderHeadline(identical.narrative, identical.presentation.headline)).toBe(false);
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
});
