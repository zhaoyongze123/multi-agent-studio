import type { WorkflowDSL } from '@studio/workflow-dsl';
import { ResizableHandle, ResizablePanel } from '@/components/ui/resizable';
import { EdgeInspector } from '../EdgeInspector';
import { deleteEdgeCommand, updateEdgeCommand } from '../graph-commands';

export interface StudioEdgePanelProps {
  dsl: WorkflowDSL;
  edgeId: string;
  commitDsl: (next: WorkflowDSL, coalesceKey?: string) => void;
  onClose: () => void;
}

/**
 * 桌面端连线检查器面板：封装 ResizablePanel 与 EdgeInspector 的 DSL 命令映射。
 */
export function StudioEdgePanel({ dsl, edgeId, commitDsl, onClose }: StudioEdgePanelProps) {
  return (
    <>
      <ResizableHandle withHandle />
      <ResizablePanel
        defaultSize="26%"
        minSize="20%"
        maxSize="40%"
        className="workspace-pane-enter"
      >
        <EdgeInspector
          dsl={dsl}
          edgeId={edgeId}
          onUpdateEdge={(edgeId, patch) => {
            commitDsl(
              updateEdgeCommand(dsl, edgeId, patch),
              patch.label !== undefined ? `edge-label:${edgeId}` : undefined,
            );
          }}
          onDeleteEdge={(edgeId) => {
            commitDsl(deleteEdgeCommand(dsl, edgeId));
            onClose();
          }}
          onClose={onClose}
        />
      </ResizablePanel>
    </>
  );
}
