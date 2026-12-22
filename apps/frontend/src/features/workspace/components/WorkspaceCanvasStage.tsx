import type { RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { EmptyState } from '@/components/composite/EmptyState';
import { WorkflowCanvas } from '@/components/graph/WorkflowCanvas';

export interface WorkspaceCanvasStageProps {
  dsl: WorkflowDSL | null;
  snapshot: RunSnapshot | null;
}

/**
 * 工作台中央实时协作画布：无可用 DSL 时展示流程选择引导。
 */
export function WorkspaceCanvasStage({ dsl, snapshot }: WorkspaceCanvasStageProps) {
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {dsl ? (
        <WorkflowCanvas dsl={dsl} snapshot={snapshot} />
      ) : (
        <div className="flex flex-1 items-center justify-center p-8">
          <EmptyState title="请选择流程并提交任务" />
        </div>
      )}
    </div>
  );
}
