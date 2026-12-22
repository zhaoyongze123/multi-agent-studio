import { useMemo } from 'react';
import { validateWorkflow, type WorkflowDSL } from '@studio/workflow-dsl';
import type { AgentItem, WorkflowRecord } from '@/lib/api';

/** 画布实时校验：注入已加载的资源目录，并提取错误节点集合用于画布高亮 */
export function useStudioValidation(
  dsl: WorkflowDSL | null,
  agents: AgentItem[] | undefined,
  workflows: WorkflowRecord[] | undefined,
) {
  const validation = useMemo(() => {
    if (!dsl) return null;
    // 资源引用校验上下文：Agent 目录与工作流清单加载完成后才注入，避免加载期间误报
    return validateWorkflow(dsl, {
      ...(agents ? { agentIds: agents.map((a) => a.agentId) } : {}),
      ...(workflows ? { workflowIds: workflows.map((w) => w.id) } : {}),
    });
  }, [dsl, agents, workflows]);

  const invalidNodeIds = useMemo(
    () =>
      new Set(
        (validation?.issues ?? [])
          .filter((i) => i.severity === 'error' && i.nodeId)
          .map((i) => i.nodeId!),
      ),
    [validation],
  );

  return { validation, invalidNodeIds };
}
