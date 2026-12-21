import { describe, expect, it } from 'vitest';
import { OUTBOUND_CALC_WORKFLOW_PRESET } from '@studio/workflow-dsl';
import {
  buildStandardWorkflowLifecycleTools,
  compileWorkflowToToolDefinition,
  validateWorkflowToolArgs,
} from './main-agent.js';

describe('Main Agent Workflow Tool Compiler', () => {
  it('derives JSON Schema directly from WorkflowDSL start inputs', () => {
    const dsl = OUTBOUND_CALC_WORKFLOW_PRESET;
    const tool = compileWorkflowToToolDefinition({
      workflowId: dsl.workflowId,
      workflowName: dsl.meta.name,
      workflowDescription: dsl.meta.description,
      dsl,
    });

    expect(tool.kind).toBe('workflow_start');
    expect(tool.name).toBe('start_workflow_wf_outbound_calc_maintenance');
    expect(tool.workflowId).toBe('wf_outbound_calc_maintenance');
    const schema = tool.parametersSchema as {
      properties: Record<string, { type?: string }>;
      required: string[];
    };
    expect(schema.properties.batchId?.type).toBe('string');
    expect(schema.required).toContain('batchId');
    expect(schema.properties.requirement?.type).toBe('string');
  });

  it('rejects missing required fields and normalizes valid arguments', () => {
    const dsl = OUTBOUND_CALC_WORKFLOW_PRESET;

    const missing = validateWorkflowToolArgs(
      dsl,
      { requirement: '核对出库' },
      { businessRule: '差异率 <= 2%' },
    );
    expect(missing.ok).toBe(false);
    expect(missing.missingFields.map((f) => f.key)).toEqual(['batchId']);

    const valid = validateWorkflowToolArgs(
      dsl,
      { batchId: '  BATCH-2026-001  ' },
      { businessRule: '差异率 <= 2%' },
    );
    expect(valid.ok).toBe(true);
    expect(valid.normalizedArgs.batchId).toBe('BATCH-2026-001');
  });

  it('provides standard lifecycle tools for async status, node detail, cancel, and human input', () => {
    const tools = buildStandardWorkflowLifecycleTools();
    expect(tools.map((t) => t.name)).toEqual([
      'get_workflow_status',
      'get_workflow_result',
      'get_workflow_node_detail',
      'cancel_workflow',
      'provide_human_input',
    ]);
  });
});
