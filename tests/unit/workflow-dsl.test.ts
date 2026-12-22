import { describe, expect, it } from 'vitest';
import { evaluateFeelBoolean } from '../../packages/expression-engine/src/index.js';
import {
  WorkflowDSLSchema,
  validateWorkflow,
} from '../../packages/workflow-dsl/src/index.js';
import {
  ALL_PRESET_APP_SEEDS,
  BUSINESS_INSIGHT_WORKFLOW_PRESET,
} from '../fixtures/workflow-presets/enterprise-presets.mjs';
import { DEV_QA_WORKFLOW_PRESET } from '../fixtures/workflow-presets/dev-qa-workflow.mjs';

describe('workflow-dsl', () => {
  it('validates the preset dev-qa workflow successfully', () => {
    const parsed = WorkflowDSLSchema.parse(DEV_QA_WORKFLOW_PRESET);
    const result = validateWorkflow(parsed);
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('validates all 3 enterprise preset workflows successfully', () => {
    expect(ALL_PRESET_APP_SEEDS).toHaveLength(3);
    for (const preset of ALL_PRESET_APP_SEEDS) {
      const parsed = WorkflowDSLSchema.parse(preset.workflow);
      const result = validateWorkflow(parsed);
      expect(result.valid).toBe(true);
      expect(result.issues).toHaveLength(0);
    }
  });

  it('rejects unbounded cycles without isRework', () => {
    const cloned = structuredClone(DEV_QA_WORKFLOW_PRESET);
    const reworkEdge = cloned.edges.find((e) => e.id === 'e9');
    if (reworkEdge) {
      reworkEdge.isRework = false;
      delete reworkEdge.maxReworkCount;
    }
    const result = validateWorkflow(cloned);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === 'UNBOUNDED_CYCLE')).toBe(true);
  });

  it('detects broken variable references', () => {
    const cloned = structuredClone(DEV_QA_WORKFLOW_PRESET);
    const reportNode = cloned.nodes.find((n) => n.id === 'nd_report');
    if (reportNode && reportNode.type === 'agent') {
      reportNode.config.inputBindings.missing = {
        kind: 'ref',
        scope: 'node',
        sourceId: 'nd_non_existent',
        path: ['output'],
      };
    }
    const result = validateWorkflow(cloned);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === 'BROKEN_VARIABLE_REF')).toBe(true);
  });

  it('rejects condition expressions referencing undeclared variables', () => {
    const cloned = structuredClone(BUSINESS_INSIGHT_WORKFLOW_PRESET);
    const gate = cloned.nodes.find((n) => n.id === 'nd_risk_gate');
    if (gate?.type === 'condition') {
      gate.config.branches[0]!.condition.expression = 'riskLevel = "high"';
    }
    const result = validateWorkflow(cloned);
    expect(result.valid).toBe(false);
    expect(
      result.issues.some((i) => i.code === 'BROKEN_VARIABLE_REF' && i.nodeId === 'nd_risk_gate'),
    ).toBe(true);
  });

  it('rejects malformed condition FEEL expressions and wrong output paths', () => {
    const cloned = structuredClone(BUSINESS_INSIGHT_WORKFLOW_PRESET);
    const gate = cloned.nodes.find((n) => n.id === 'nd_risk_gate');
    if (gate?.type === 'condition') {
      gate.config.branches[0]!.condition.expression = 'nd_risk.output.riskLevel =';
    }
    const malformed = validateWorkflow(cloned);
    expect(malformed.valid).toBe(false);
    expect(
      malformed.issues.some(
        (i) => i.code === 'INVALID_CONDITION_EXPRESSION' && i.nodeId === 'nd_risk_gate',
      ),
    ).toBe(true);

    const wrongPath = structuredClone(BUSINESS_INSIGHT_WORKFLOW_PRESET);
    const gate2 = wrongPath.nodes.find((n) => n.id === 'nd_risk_gate');
    if (gate2?.type === 'condition') {
      gate2.config.branches[0]!.condition.expression = 'nd_risk.riskLevel = "high"';
    }
    const wrongPathResult = validateWorkflow(wrongPath);
    expect(wrongPathResult.valid).toBe(false);
    expect(
      wrongPathResult.issues.some(
        (i) => i.code === 'BROKEN_VARIABLE_REF' && i.nodeId === 'nd_risk_gate',
      ),
    ).toBe(true);
  });

  it('routes business risk gate to human review for high risk and normal branch otherwise', () => {
    const gate = BUSINESS_INSIGHT_WORKFLOW_PRESET.nodes.find((n) => n.id === 'nd_risk_gate');
    expect(gate?.type).toBe('condition');
    if (gate?.type !== 'condition') return;
    const branch = (id: string) => gate.config.branches.find((b) => b.id === id)!;
    const context = (riskLevel: string) => ({ nd_risk: { output: { riskLevel } } });

    expect(
      evaluateFeelBoolean(branch('br_high_risk').condition.expression, context('high')).matched,
    ).toBe(true);
    expect(
      evaluateFeelBoolean(branch('br_normal').condition.expression, context('high')).matched,
    ).toBe(false);
    expect(
      evaluateFeelBoolean(branch('br_high_risk').condition.expression, context('low')).matched,
    ).toBe(false);
    expect(
      evaluateFeelBoolean(branch('br_normal').condition.expression, context('low')).matched,
    ).toBe(true);
  });

  it('routes requirement review gate to rework when QA did not pass', () => {
    const preset = ALL_PRESET_APP_SEEDS.find(
      (seed) => seed.workflow.workflowId === 'wf_requirement_review_design',
    )?.workflow;
    const gate = preset?.nodes.find((n) => n.id === 'nd_review_gate');
    expect(gate?.type).toBe('condition');
    if (gate?.type !== 'condition') return;
    const branch = (id: string) => gate.config.branches.find((b) => b.id === id)!;
    const context = (passed: boolean) => ({ nd_qa: { output: { passed } } });

    expect(evaluateFeelBoolean(branch('br_pass').condition.expression, context(true)).matched).toBe(
      true,
    );
    expect(
      evaluateFeelBoolean(branch('br_rework').condition.expression, context(false)).matched,
    ).toBe(true);
    expect(
      evaluateFeelBoolean(branch('br_pass').condition.expression, context(false)).matched,
    ).toBe(false);
  });
});
