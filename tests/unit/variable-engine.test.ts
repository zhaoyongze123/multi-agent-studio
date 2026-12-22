import { describe, expect, it } from 'vitest';
import {
  renderInstructionTemplate,
  resolveAvailableVariables,
} from '../../packages/variable-engine/src/index.js';
import { DEV_QA_WORKFLOW_PRESET } from '../fixtures/workflow-presets/dev-qa-workflow.mjs';
import { OUTBOUND_CALC_WORKFLOW_PRESET } from '../fixtures/workflow-presets/outbound-calc-workflow.mjs';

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

  it('merges start.config.inputs with dsl.inputs and derives loop & subflow variables', () => {
    const customDsl = structuredClone(DEV_QA_WORKFLOW_PRESET);
    const startNode = customDsl.nodes.find((n) => n.type === 'start');
    if (!startNode || startNode.type !== 'start') throw new Error('missing start');
    startNode.config.inputs = [
      { key: 'customParam', type: 'string', required: true, defaultValue: 'abc' },
    ];
    customDsl.nodes.push(
      {
        id: 'nd_loop',
        type: 'loop',
        label: '遍历循环',
        config: { mode: 'for_each', maxIterations: 5, bodyEntryNodeId: 'nd_sub' },
      },
      {
        id: 'nd_sub',
        type: 'subflow',
        label: '子流程调用',
        config: { targetWorkflowId: 'wf_sub', inputBindings: {}, propagateHumanPause: true },
      },
    );
    customDsl.edges.push(
      { id: 'e_loop', source: 'nd_start', target: 'nd_loop' },
      { id: 'e_sub', source: 'nd_loop', target: 'nd_sub' },
      { id: 'e_sub_end', source: 'nd_sub', target: 'nd_end' },
    );

    const subTokens = resolveAvailableVariables(customDsl, 'nd_sub').map((v) => v.token);
    expect(subTokens).toContain('start.customParam');
    expect(subTokens).toContain('start.requirement');
    expect(subTokens).toContain('loop.index');
    expect(subTokens).toContain('loop.iteration');
    expect(subTokens).toContain('loop.item');

    const endTokens = resolveAvailableVariables(customDsl, 'nd_end').map((v) => v.token);
    expect(endTokens).toContain('nd_sub.output');
    expect(endTokens).toContain('nd_sub.artifacts');
  });
});
