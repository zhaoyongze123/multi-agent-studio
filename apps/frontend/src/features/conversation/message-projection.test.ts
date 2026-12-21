import { describe, expect, it } from 'vitest';
import type { HumanTaskDto, RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { extractBusinessCopyText } from './copy-text';
import { projectRunActivities } from './run-activity-projection';
import { buildBusinessPresentation } from './business-presentation';

const MOCK_DSL = {
  schemaVersion: '1.0',
  workflowId: 'wf_test',
  meta: { name: '测试流程', description: '', category: '测试' },
  inputs: [],
  outputs: [],
  layout: {},
  nodes: [
    { id: 'nd_start', type: 'start', label: '开始', config: { inputSchema: [] } },
    {
      id: 'nd_a',
      type: 'agent',
      label: '计算智能体',
      config: {
        agentRef: { workbenchAgentId: 'fixture' },
        outputSchema: [
          {
            key: 'discrepancyRate',
            type: 'number',
            required: false,
            presentation: { label: '差异率', format: 'percent' },
          },
        ],
      } as never,
    },
    {
      id: 'nd_b',
      type: 'agent',
      label: '核验智能体',
      config: { agentRef: { workbenchAgentId: 'fixture' } } as never,
    },
    {
      id: 'nd_human',
      type: 'human',
      label: '人工兜底',
      config: { agentRef: { workbenchAgentId: 'fixture' } } as never,
    },
    { id: 'nd_end', type: 'end', label: '结束', config: { outputs: [], deliverArtifacts: [] } },
  ],
  edges: [],
} as unknown as WorkflowDSL;

describe('production presentation and copy', () => {
  it('preserves independent parallel streaming without dropping running agents when another completes', () => {
    const snapshot: RunSnapshot = {
      runId: 'run_1',
      workflowId: 'wf_test',
      workflowVersionId: 'ver_1',
      status: 'running',
      appliedSeq: 5,
      nodes: {
        nd_a: {
          nodeId: 'nd_a',
          status: 'succeeded',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'succeeded',
              streamingText: 'A finished',
              output: { summary: 'A 已完成计算', totalShippedQty: 320 },
              toolCalls: [
                {
                  callId: 'tc_1',
                  toolName: 'query_outbound',
                  status: 'completed',
                  startedAt: '2026-12-17T00:00:00Z',
                },
              ],
              artifacts: [],
              startedAt: '2026-12-17T00:00:00Z',
            },
          ],
          lastUpdatedAt: '2026-12-17T00:00:01Z',
        },
        nd_b: {
          nodeId: 'nd_b',
          status: 'running',
          currentAttempt: 1,
          attempts: [
            {
              attempt: 1,
              status: 'running',
              streamingText: 'B 正在流式核验第 2 批明细...',
              toolCalls: [],
              artifacts: [],
              startedAt: '2026-12-17T00:00:00Z',
            },
          ],
          lastUpdatedAt: '2026-12-17T00:00:01Z',
        },
      },
      edges: {},
      artifacts: [],
    };

    const parts = projectRunActivities({
      runId: 'run_1',
      events: [],
      snapshot,
      dsl: MOCK_DSL,
    });

    const subagents = parts.filter((p) => p.kind === 'agent');
    expect(subagents).toHaveLength(2);
    expect(subagents[0]?.summary).toBe('A 已完成计算');
    expect(subagents[0]?.output).toEqual({ summary: 'A 已完成计算', totalShippedQty: 320 });
    expect(subagents[1]?.content).toBe('B 正在流式核验第 2 批明细...');
    expect(
      subagents[0]?.parts?.some(
        (p) =>
          p.kind === 'activity' &&
          p.activity.kind === 'tool' &&
          p.activity.toolName === 'query_outbound',
      ),
    ).toBe(true);
    // Unexecuted nd_human must not appear
    expect(subagents.some((s) => s.nodeId === 'nd_human')).toBe(false);
  });

  it('projects completed result metrics, human tasks, errors, and final vs intermediate artifacts', () => {
    const snapshot: RunSnapshot = {
      runId: 'run_2',
      workflowId: 'wf_test',
      workflowVersionId: 'ver_1',
      status: 'completed',
      appliedSeq: 10,
      nodes: {
        nd_a: {
          nodeId: 'nd_a',
          status: 'succeeded',
          currentAttempt: 2,
          attempts: [
            {
              attempt: 1,
              status: 'succeeded',
              streamingText: '',
              output: { summary: '首轮差异过大' },
              toolCalls: [],
              artifacts: [],
              startedAt: '2026-12-17T00:00:00Z',
            },
            {
              attempt: 2,
              status: 'succeeded',
              streamingText: '',
              output: { summary: '复核通过', discrepancyRate: 0, passed: true },
              toolCalls: [],
              artifacts: [],
              startedAt: '2026-12-17T00:00:02Z',
            },
          ],
          lastUpdatedAt: '2026-12-17T00:00:03Z',
        },
      },
      edges: {},
      artifacts: [
        {
          artifactId: 'art_1',
          runId: 'run_2',
          nodeId: 'nd_a',
          attempt: 1,
          name: 'draft.md',
          mimeType: 'text/markdown',
          sizeBytes: 10,
          version: 1,
        },
        {
          artifactId: 'art_2',
          runId: 'run_2',
          nodeId: 'nd_a',
          attempt: 2,
          name: 'final.md',
          mimeType: 'text/markdown',
          sizeBytes: 20,
          version: 2,
        },
      ],
    };

    const task: HumanTaskDto = {
      taskId: 'ht_1',
      runId: 'run_2',
      nodeId: 'nd_human',
      nodeLabel: '人工兜底',
      attempt: 1,
      status: 'pending',
      prompt: '请确认',
      formSchema: [],
      context: {},
      createdAt: '2026-12-17T00:00:00Z',
    };

    const parts = projectRunActivities({
      runId: 'run_2',
      events: [],
      snapshot,
      dsl: MOCK_DSL,
      pendingHumanTasks: [task],
    });

    const result = buildBusinessPresentation(
      snapshot.nodes.nd_a?.attempts[1]?.output ?? null,
      MOCK_DSL,
      snapshot.artifacts,
    );
    expect(result?.headline).toBe('复核通过');
    expect(
      result.sections
        .flatMap((s) => s.fields)
        .some((m) => m.key.endsWith('discrepancyRate') && m.value === '0.00%'),
    ).toBe(true);
    expect(parts.some((p) => p.kind === 'human')).toBe(true);
    expect(result.secondaryArtifacts[0]?.artifactId).toBe('art_1');
    expect(result.primaryArtifact?.artifactId).toBe('art_2');
  });

  it('extractBusinessCopyText returns complete structured business result without truncating >6 fields or nested arrays', () => {
    const placeholder =
      '已收到您的任务，正在协调「出库数据计算与维护助手」多智能体团队为您处理并实时汇报进度。';
    const richOutput = {
      summary: '批次 BATCH-2026-001 核验通过并已发起审批 APR-001',
      metrics: {
        f1: 1,
        f2: 2,
        f3: 3,
        f4: 4,
        f5: 5,
        f6: 6,
        f7: 7,
        f8: 8,
        nested: { warehouse: '上海临港仓', reviewer: '风控组' },
      },
      rows: [
        { sku: 'SKU-01', qty: 320 },
        { sku: 'SKU-02', qty: 180 },
      ],
    };
    const text = extractBusinessCopyText(richOutput, null, placeholder);
    expect(text).toContain('批次 BATCH-2026-001 核验通过并已发起审批 APR-001');
    expect(text).toContain('f7');
    expect(text).toContain('f8');
    expect(text).toContain('上海临港仓');
    expect(text).toContain('SKU-02');
    expect(text).not.toContain('已收到您的任务');
  });
});
