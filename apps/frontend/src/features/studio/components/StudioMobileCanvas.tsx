import { Monitor } from 'lucide-react';
import type { RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { WorkflowCanvas } from '@/components/graph/WorkflowCanvas';
import { Badge } from '@/components/ui/badge';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/upstream/drawer';
import type { AgentItem } from '@/lib/api';

export interface StudioMobileCanvasProps {
  dsl: WorkflowDSL;
  snapshot: RunSnapshot | null;
  invalidNodeIds: Set<string>;
  selectedNodeId: string | null;
  agents: AgentItem[] | undefined;
  onSelectNode: (nodeId: string | null) => void;
  onCanvasNodeSelect: () => void;
}

/**
 * 移动端只读画布：优先展示运行监控与节点配置摘要，完整编排能力仅桌面端提供。
 */
export function StudioMobileCanvas({
  dsl,
  snapshot,
  invalidNodeIds,
  selectedNodeId,
  agents,
  onSelectNode,
  onCanvasNodeSelect,
}: StudioMobileCanvasProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        data-testid="studio-mobile-readonly-banner"
        className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-xs text-[var(--muted-foreground)]"
      >
        <Monitor className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
        <span className="min-w-0 flex-1">
          移动端为优先查看与运行监控模式，完整工作流编排请使用桌面端。点击画布节点可查看配置摘要。
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <WorkflowCanvas
          dsl={dsl}
          snapshot={snapshot}
          mode="replay"
          compact
          invalidNodeIds={invalidNodeIds}
          onNodeSelect={onCanvasNodeSelect}
        />
      </div>
      <Drawer
        open={Boolean(selectedNodeId)}
        onOpenChange={(open) => {
          if (!open) onSelectNode(null);
        }}
      >
        <DrawerContent className="pb-safe">
          {(() => {
            const node = dsl.nodes.find((n) => n.id === selectedNodeId);
            if (!node) return null;
            const boundAgentId =
              node.type === 'agent' ? node.config.agentRef.workbenchAgentId : null;
            const boundAgentName = boundAgentId
              ? (agents?.find((a) => a.agentId === boundAgentId)?.name ?? boundAgentId)
              : null;
            return (
              <>
                <DrawerHeader className="text-left">
                  <div className="flex items-center gap-2">
                    <DrawerTitle>{node.label}</DrawerTitle>
                    <Badge variant="outline">{node.type}</Badge>
                  </div>
                  <DrawerDescription className="font-mono text-xs">
                    节点 ID: {node.id}
                  </DrawerDescription>
                </DrawerHeader>
                <div className="space-y-2.5 px-4 pb-6 text-xs">
                  {boundAgentName && (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/35 p-3">
                      <div className="text-[11px] text-[var(--muted-foreground)]">绑定 Agent</div>
                      <div className="mt-0.5 font-medium text-[var(--foreground)]">
                        {boundAgentName}
                      </div>
                    </div>
                  )}
                  {node.type === 'agent' &&
                    node.config.instructionTemplate?.kind === 'template' &&
                    node.config.instructionTemplate.template && (
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/35 p-3">
                        <div className="text-[11px] text-[var(--muted-foreground)]">指令模板</div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-[var(--foreground)]">
                          {node.config.instructionTemplate.template}
                        </p>
                      </div>
                    )}
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    如需修改节点参数、变量映射或拖拽连线，请在桌面端打开流程设计器。
                  </p>
                </div>
              </>
            );
          })()}
        </DrawerContent>
      </Drawer>
    </div>
  );
}
