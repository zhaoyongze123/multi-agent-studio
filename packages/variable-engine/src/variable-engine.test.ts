import { describe, expect, it } from 'vitest';
import { DEV_QA_WORKFLOW_PRESET, OUTBOUND_CALC_WORKFLOW_PRESET } from '@studio/workflow-dsl';
import {
  renderInstructionTemplate,
  resolveAvailableVariables,
} from './index.js';

describe('variable-engine', () => {
  it('resolves upstream scoped variables for developer node including rework feedback', () => {
    const vars = resolveAvailableVariables(DEV_QA_WORKFLOW_PRESET, 'nd_dev');
    const tokens = vars.map((v) => v.token);
    expect(tokens).toContain('start.requirement');
    expect(tokens).toContain('nd_req.output.tasks');
    expect(tokens).toContain('nd_biz.output.issues');
    expect(tokens).not.toContain('nd_report.output');
  });

  it('resolves rework feedback variable for outbound data-calculation node', () => {
    const vars = resolveAvailableVariables(OUTBOUND_CALC_WORKFLOW_PRESET, 'nd_calc');
    const tokens = vars.map((v) => v.token);
    expect(tokens).toContain('start.batchId');
    expect(tokens).toContain('start.businessRule');
    expect(tokens).toContain('nd_maintain.output.feedback');
    expect(tokens).not.toContain('nd_approval.output');
  });

  it('renders instruction template safely with runtime context', () => {
    const reqNode = DEV_QA_WORKFLOW_PRESET.nodes.find((n) => n.id === 'nd_req');
    if (!reqNode || reqNode.type !== 'agent') throw new Error('missing nd_req');
    if (reqNode.config.instructionTemplate.kind !== 'template') {
      throw new Error('expected template');
    }

    const text = renderInstructionTemplate(reqNode.config.instructionTemplate, {
      start: { requirement: '支持多智能体协作审批' },
      nodes: {},
      state: {},
    });
    expect(text).toContain('支持多智能体协作审批');
  });
});
