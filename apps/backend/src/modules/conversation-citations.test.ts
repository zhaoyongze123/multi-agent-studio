import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, reduceExecutionEvents, type RunSnapshot } from '@studio/contracts';
import {
  buildFileLocator,
  buildRunCitations,
  citationToContextReference,
} from './conversation-citations.js';

function buildSnapshot(runId: string): RunSnapshot {
  const init = createInitialSnapshot(runId, 'wf_1', 'ver_1');
  return reduceExecutionEvents(init, [
    {
      eventId: 'e1',
      runId,
      seq: 1,
      timestamp: '2026-12-20T10:00:00Z',
      type: 'workflow.started',
      payload: {},
    },
    {
      eventId: 'e2',
      runId,
      seq: 2,
      timestamp: '2026-12-20T10:00:01Z',
      nodeId: 'nd_calc',
      attempt: 1,
      type: 'node.started',
      payload: {},
    },
    {
      eventId: 'e2b',
      runId,
      seq: 3,
      timestamp: '2026-12-20T10:00:01Z',
      nodeId: 'nd_calc',
      attempt: 1,
      type: 'invocation.started',
      payload: {
        invocation: {
          invocationId: 'inv_calc_1',
          nodeExecutionId: `${runId}:nd_calc:1`,
          nodeId: 'nd_calc',
          attempt: 1,
          techAttempt: 1,
          agentId: 'ag_calc',
          name: '出库核算 Agent',
          role: 'agent',
        },
      },
    },
    {
      eventId: 'e3',
      runId,
      seq: 4,
      timestamp: '2026-12-20T10:00:02Z',
      nodeId: 'nd_calc',
      attempt: 1,
      type: 'node.completed',
      payload: {
        output: { summary: '完成出库核算，发现 1 项差异', discrepancyRate: 0.015, dataRevision: 2 },
      },
    },
  ]);
}

describe('buildFileLocator', () => {
  it('parses markdown heading and line range', () => {
    const { locator, excerpt } = buildFileLocator(
      '核验报告.md',
      'text/markdown',
      '# 测试出库核验报告\n\n第一段内容\n第二段内容',
    );
    expect(locator).toEqual({ heading: '测试出库核验报告', lineStart: 1, lineEnd: 4 });
    expect(excerpt).toContain('测试出库核验报告');
  });

  it('parses csv/excel cell range and only includes sheet when explicitly marked', () => {
    const csv = buildFileLocator(
      '明细.csv',
      'text/csv',
      '合同编号,合同金额,付款金额\nHT001,12000,12000\nHT002,8000,9500',
    );
    expect(csv.locator).toEqual({ range: 'A1:C3' });

    const withSheet = buildFileLocator(
      '明细.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Sheet: Revenue\n季度,金额\nQ1,100',
    );
    expect(withSheet.locator).toEqual({ sheet: 'Revenue', range: 'A1:B2' });

    const opaqueBinarySummary = buildFileLocator(
      '报表.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '[二进制文件: 报表.xlsx]',
    );
    expect(opaqueBinarySummary.locator).toBeUndefined();
  });

  it('parses json path, explicit pdf page only, and code line range', () => {
    expect(buildFileLocator('result.json', 'application/json', '{"a":1}').locator).toEqual({
      jsonPath: '$',
    });
    expect(buildFileLocator('contract.pdf', 'application/pdf', 'PDF text').locator).toBeUndefined();
    expect(
      buildFileLocator('contract.pdf', 'application/pdf', 'Page 2\n条款内容').locator,
    ).toEqual({ page: 2 });
    expect(
      buildFileLocator('calc.ts', 'text/plain', 'const a = 1;\nconst b = 2;\n').locator,
    ).toEqual({ lineStart: 1, lineEnd: 3 });
  });
});

describe('buildRunCitations', () => {
  it('builds execution and artifact citations only from real run records', () => {
    const runId = 'run_real_1';
    const snapshot = buildSnapshot(runId);
    const citations = buildRunCitations({
      runId,
      workflowName: '出库核验流程',
      snapshot,
      runOutput: {
        entities: [
          {
            id: 'ORD-001',
            type: 'order',
            label: '订单 ORD-001',
            status: 'approved',
            fields: { amount: 12000 },
          },
          {
            id: 'DOC-2026-001',
            type: 'document',
            label: '文档 DOC-2026-001',
            status: 'verified',
          },
        ],
      },
      artifacts: [
        {
          id: 'art_1',
          runId,
          nodeId: 'nd_calc',
          attempt: 1,
          name: '核验报告.md',
          mimeType: 'text/markdown',
          sizeBytes: 128,
          version: 1,
          contentText: '# 测试出库核验报告\n差异 1 项',
        },
        {
          id: 'art_2',
          runId,
          nodeId: 'nd_calc',
          attempt: 1,
          name: '核验报告.md',
          mimeType: 'text/markdown',
          sizeBytes: 160,
          version: 2,
          contentText: '# 测试出库核验报告\n差异 1 项（修订）',
        },
      ],
    });

    const execution = citations.filter((c) => c.refType === 'execution');
    expect(execution).toHaveLength(1);
    expect(execution[0]).toMatchObject({
      runId,
      nodeId: 'nd_calc',
      nodeLabel: '出库核算 Agent',
      invocationId: 'inv_calc_1',
      attempt: 1,
      round: 1,
      dataRevision: 2,
    });
    expect(execution[0]?.excerpt).toContain('完成出库核算');

    const artifacts = citations.filter((c) => c.refType === 'artifact');
    // 同名产物仅引用最新版本，且定位信息来自真实文件内容解析
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]).toMatchObject({
      artifactId: 'art_2',
      version: 2,
      mimeType: 'text/markdown',
      runId,
      locator: { heading: '测试出库核验报告', lineStart: 1, lineEnd: 2 },
    });

    const entities = citations.filter((c) => c.refType === 'entity');
    expect(entities.map((c) => c.entityId)).toEqual(['ORD-001', 'DOC-2026-001']);
    expect(entities.every((c) => c.runId === runId)).toBe(true);
  });

  it('returns no citations for missing snapshot/artifacts/output and never fabricates ids', () => {
    expect(buildRunCitations({ runId: 'run_empty', snapshot: null })).toEqual([]);
    const noArtifact = buildRunCitations({
      runId: 'run_only_node',
      snapshot: buildSnapshot('run_only_node'),
    });
    expect(noArtifact.every((c) => c.refType === 'execution')).toBe(true);
    expect(noArtifact.every((c) => c.runId === 'run_only_node')).toBe(true);
  });
});

describe('citationToContextReference', () => {
  it('converts artifact/execution/entity citations into validated ContextReference shapes', () => {
    const artifactRef = citationToContextReference({
      kind: 'citation',
      id: 'cit_art_1',
      refType: 'artifact',
      label: '核验报告.md',
      detail: 'v2',
      runId: 'run_1',
      artifactId: 'art_2',
      version: 2,
      locator: { heading: '报告', lineStart: 1, lineEnd: 3 },
      excerpt: '摘录',
    });
    expect(artifactRef).toEqual({
      kind: 'artifact',
      sourceId: 'art_2',
      label: '核验报告.md',
      excerpt: '摘录',
      runId: 'run_1',
      version: 2,
      locator: { heading: '报告', lineStart: 1, lineEnd: 3 },
    });

    const runRef = citationToContextReference({
      kind: 'citation',
      id: 'cit_exec_1',
      refType: 'execution',
      label: '出库核算 Agent',
      detail: '第 1 轮',
      runId: 'run_1',
      nodeId: 'nd_calc',
      nodeLabel: '出库核算 Agent',
      invocationId: 'inv_calc_1',
      attempt: 1,
    });
    expect(runRef).toMatchObject({
      kind: 'run',
      sourceId: 'run_1',
      runId: 'run_1',
      label: '出库核算 Agent',
      locator: { nodeId: 'nd_calc', invocationId: 'inv_calc_1', attempt: 1 },
    });

    const entityRef = citationToContextReference({
      kind: 'citation',
      id: 'cit_entity_1',
      refType: 'entity',
      label: '审批单 APR-001',
      detail: '已通过',
      runId: 'run_1',
      entityType: 'approval',
      entityId: 'APR-001',
      payload: { 审批单号: 'APR-001' },
    });
    expect(entityRef).toMatchObject({ kind: 'run', runId: 'run_1', label: '审批单 APR-001' });
    expect(entityRef?.excerpt).toContain('APR-001');

    // 缺少必要资源标识时返回 null，不构造伪引用
    expect(
      citationToContextReference({
        kind: 'citation',
        id: 'cit_bad',
        refType: 'artifact',
        label: '缺失产物',
        detail: 'v1',
      }),
    ).toBeNull();
    expect(
      citationToContextReference({
        kind: 'citation',
        id: 'cit_bad_run',
        refType: 'execution',
        label: '缺失执行',
        detail: '',
      }),
    ).toBeNull();
  });
});
