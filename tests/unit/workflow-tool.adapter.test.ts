import { describe, expect, it, vi } from 'vitest';
import { compileWorkflowToToolDefinition } from '../../packages/agent-protocol/src/index.js';
import { OUTBOUND_CALC_WORKFLOW_PRESET } from '../fixtures/workflow-presets/outbound-calc-workflow.mjs';
import {
  WorkflowToolAdapter,
  type BoundWorkflowCapability,
} from '../../apps/backend/src/modules/workflow-tool.adapter.js';

function makeCapability(): BoundWorkflowCapability {
  const dsl = OUTBOUND_CALC_WORKFLOW_PRESET;
  const toolDefinition = compileWorkflowToToolDefinition({
    workflowId: dsl.workflowId,
    workflowName: dsl.meta.name,
    workflowDescription: dsl.meta.description ?? '',
    dsl,
  });
  return {
    workflowId: dsl.workflowId,
    workflowName: dsl.meta.name,
    workflowDescription: dsl.meta.description ?? '',
    versionId: 'ver_1',
    dsl,
    toolName: toolDefinition.name,
    toolDefinition,
  };
}

function makeFakeDb(activeRuns: Array<{ id: string; status: string }>) {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => activeRuns,
        }),
      }),
    }),
  };
}

describe('WorkflowToolAdapter guardrails', () => {
  it('returns missing_parameters without starting a run when required batchId is absent', async () => {
    const startWorkflowRun = vi.fn();
    const adapter = new WorkflowToolAdapter(
      makeFakeDb([]) as never,
      { startWorkflowRun } as never,
    );

    const out = await adapter.executeStartWorkflow({
      applicationId: 'app_outbound_calc',
      conversationId: 'conv_1',
      capability: makeCapability(),
      args: { requirement: '帮我核对一个出库批次', businessRule: '差异率 <= 2%' },
    });

    expect(out.runId).toBeUndefined();
    expect(out.result.status).toBe('missing_parameters');
    expect(startWorkflowRun).not.toHaveBeenCalled();
  });

  it('blocks duplicate concurrent runs of the same workflow in the same conversation', async () => {
    const startWorkflowRun = vi.fn();
    const adapter = new WorkflowToolAdapter(
      makeFakeDb([{ id: 'run_existing', status: 'running' }]) as never,
      { startWorkflowRun } as never,
    );

    const out = await adapter.executeStartWorkflow({
      applicationId: 'app_outbound_calc',
      conversationId: 'conv_1',
      capability: makeCapability(),
      args: { batchId: 'BATCH-2026-001', businessRule: '差异率 <= 2%' },
    });

    expect(out.runId).toBeUndefined();
    expect(out.result.status).toBe('already_running');
    expect(out.result.activeRunId).toBe('run_existing');
    expect(startWorkflowRun).not.toHaveBeenCalled();
  });

  it('starts an asynchronous workflow run and immediately returns accepted with runId', async () => {
    const startWorkflowRun = vi.fn().mockResolvedValue({
      runId: 'run_new_123',
      dbosWorkflowId: 'dbos_run_new_123',
      workflowVersionId: 'ver_1',
    });
    const adapter = new WorkflowToolAdapter(
      makeFakeDb([]) as never,
      { startWorkflowRun } as never,
    );

    const out = await adapter.executeStartWorkflow({
      applicationId: 'app_outbound_calc',
      conversationId: 'conv_1',
      capability: makeCapability(),
      args: { batchId: 'BATCH-2026-001', businessRule: '差异率 <= 2%', requirement: '核对差异' },
    });

    expect(out.runId).toBe('run_new_123');
    expect(out.result.status).toBe('accepted');
    expect(startWorkflowRun).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowId: 'wf_outbound_calc_maintenance',
        conversationId: 'conv_1',
        applicationId: 'app_outbound_calc',
      }),
    );
  });
});
