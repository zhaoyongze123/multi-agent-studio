import { describe, expect, it } from 'vitest';
import type { AgentRunActivity, GroupRunActivity, RunActivity } from '../run-activity-projection';
import {
  adaptGroupHeader,
  adaptSubagentHeader,
  adaptToolActivityItem,
  adaptWorkflowTraceHeader,
  extractAgentToolTraceItems,
  findActiveStepLabel,
  mapActivityStatusToTraceStatus,
} from './agent-trace-adapter';

const sampleAgent: AgentRunActivity = {
  id: 'act-1',
  runId: 'run-1',
  firstSeq: 1,
  lastSeq: 5,
  kind: 'agent',
  nodeId: 'node_analyst',
  attempt: 2,
  actor: { id: 'agent_analyst', name: '数据分析专家', role: 'agent' },
  status: 'succeeded',
  durationMs: 3200,
  parts: [
    {
      id: 'part-1',
      kind: 'activity',
      activity: {
        id: 'tool-1',
        runId: 'run-1',
        firstSeq: 2,
        lastSeq: 3,
        kind: 'tool',
        callId: 'call-1',
        toolName: 'query_outbound_batches',
        actor: { id: 'agent_analyst', name: '数据分析专家', role: 'agent' },
        status: 'succeeded',
        durationMs: 420,
        args: { batchId: 'B-100' },
        result: { count: 12 },
      },
    },
  ],
};

describe('agent-trace-adapter', () => {
  it('maps activity statuses to official shadcn TraceLine status values', () => {
    expect(mapActivityStatusToTraceStatus('running')).toBe('running');
    expect(mapActivityStatusToTraceStatus('retrying')).toBe('running');
    expect(mapActivityStatusToTraceStatus('failed')).toBe('error');
    expect(mapActivityStatusToTraceStatus('cancel_failed')).toBe('error');
    expect(mapActivityStatusToTraceStatus('waiting_human')).toBe('pending');
    expect(mapActivityStatusToTraceStatus('succeeded')).toBeUndefined();
    expect(mapActivityStatusToTraceStatus('completed')).toBeUndefined();
  });

  it('builds workflow header with active step shimmer while running and clean summary when completed', () => {
    const running = adaptWorkflowTraceHeader({
      workflowName: '订单核验流程',
      status: 'running',
      isRunning: true,
      activeStepLabel: '数据分析专家 · query_outbound_batches',
      countLabel: '2 位协作成员 · 第 1 轮',
    });
    expect(running.status).toBe('running');
    expect(running.title).toBe('订单核验流程');
    expect(running.description).toContain('正在执行：数据分析专家');

    const completed = adaptWorkflowTraceHeader({
      workflowName: '订单核验流程',
      status: 'completed',
      isRunning: false,
      activeStepLabel: null,
      countLabel: '2 位协作成员 · 1 次返工',
    });
    expect(completed.status).toBeUndefined();
    expect(completed.description).toBe('2 位协作成员 · 1 次返工');
  });

  it('adapts subagent step header with attempt key and supervisor turn suffix', () => {
    const header = adaptSubagentHeader({ ...sampleAgent, supervisorTurn: 2 });
    expect(header.stepKey).toBe('node_analyst-2');
    expect(header.title).toBe('数据分析专家 · 第 2 次决策');
    expect(header.traceStatus).toBeUndefined();
    expect(header.durationLabel).toBe('3.2s');
  });

  it('adapts nested tool activity items and formats JSON payloads for CodeBlock', () => {
    const extracted = extractAgentToolTraceItems(sampleAgent);
    expect(extracted).toHaveLength(1);
    const vm = adaptToolActivityItem(extracted[0]!, 'diagnostic');
    expect(vm.traceTitle).toBe('query_outbound_batches');
    expect(vm.hasDetails).toBe(true);
    expect(vm.argsText).toContain('"batchId": "B-100"');
    expect(vm.resultText).toContain('"count": 12');
    expect(vm.traceStatus).toBeUndefined();
  });

  it('detects running nested tool inside collaboration groups for active step label', () => {
    const runningGroup: GroupRunActivity = {
      id: 'group-1',
      runId: 'run-1',
      firstSeq: 1,
      lastSeq: 10,
      kind: 'group',
      groupMode: 'parallel',
      actor: { id: 'parallel-1', name: '并行核验组', role: 'system' },
      status: 'running',
      members: [
        sampleAgent,
        {
          ...sampleAgent,
          id: 'act-2',
          actor: { id: 'agent_risk', name: '风险评估专家', role: 'agent' },
          status: 'running',
          parts: [
            {
              id: 'part-2',
              kind: 'activity',
              activity: {
                id: 'tool-2',
                runId: 'run-1',
                firstSeq: 6,
                lastSeq: 7,
                kind: 'tool',
                callId: 'call-2',
                toolName: 'check_risk_rules',
                actor: { id: 'agent_risk', name: '风险评估专家', role: 'agent' },
                status: 'running',
              },
            },
          ],
        },
      ],
    };

    const activities: RunActivity[] = [runningGroup];
    expect(findActiveStepLabel(activities)).toContain('风险评估专家');

    const groupHeader = adaptGroupHeader(runningGroup);
    expect(groupHeader.completedCount).toBe(1);
    expect(groupHeader.totalCount).toBe(2);
    expect(groupHeader.description).toBe('1/2 已完成');
    expect(groupHeader.traceStatus).toBe('running');
  });
});
