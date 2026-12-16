import { describe, expect, it } from 'vitest';
import {
  DEV_QA_WORKFLOW_PRESET,
  OUTBOUND_CALC_WORKFLOW_PRESET,
  WorkflowDSLSchema,
  validateWorkflow,
} from './index.js';

describe('workflow-dsl', () => {
  it('validates the preset dev-qa workflow successfully', () => {
    const parsed = WorkflowDSLSchema.parse(DEV_QA_WORKFLOW_PRESET);
    const result = validateWorkflow(parsed);
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('validates the customer outbound-calc-maintenance workflow successfully', () => {
    const parsed = WorkflowDSLSchema.parse(OUTBOUND_CALC_WORKFLOW_PRESET);
    const result = validateWorkflow(parsed);
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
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
});
