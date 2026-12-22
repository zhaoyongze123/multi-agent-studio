import { toast } from 'sonner';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { ResizableHandle, ResizablePanel } from '@/components/ui/resizable';
import { NodeConfigForm } from '@/components/workflow/NodeConfigForm';
import type { AgentItem, WorkflowRecord } from '@/lib/api';
import { connectEdgeCommand, updateNodeCommand } from '../graph-commands';

export interface StudioNodePanelProps {
  dsl: WorkflowDSL;
  agents: AgentItem[];
  workflows: WorkflowRecord[];
  commitDsl: (next: WorkflowDSL, coalesceKey?: string) => void;
}

/**
 * 桌面端节点检查器面板：将 NodeConfigForm 的节点配置回调映射为 DSL 命令并提交历史栈。
 */
export function StudioNodePanel({ dsl, agents, workflows, commitDsl }: StudioNodePanelProps) {
  return (
    <>
      <ResizableHandle withHandle />
      <ResizablePanel defaultSize="30%" minSize="22%" maxSize="45%">
        <NodeConfigForm
          className="workspace-pane-enter flex h-full w-full flex-col bg-[var(--card)]"
          dsl={dsl}
          agents={agents}
          workflows={workflows}
          onUpdateNode={(nodeId, updater) => {
            commitDsl(updateNodeCommand(dsl, nodeId, updater), `node:${nodeId}`);
          }}
          onUpdateDsl={(updater) => {
            commitDsl(updater(dsl), 'dsl:update');
          }}
          onUpdateNodeLabel={(nodeId, label) => {
            commitDsl(
              updateNodeCommand(dsl, nodeId, (n) => ({ ...n, label })),
              `label:${nodeId}`,
            );
          }}
          onUpdateAgentBinding={(nodeId, agentId) => {
            commitDsl(
              updateNodeCommand(dsl, nodeId, (n) =>
                n.type === 'agent'
                  ? {
                      ...n,
                      config: {
                        ...n.config,
                        agentRef: { ...n.config.agentRef, workbenchAgentId: agentId },
                      },
                    }
                  : n,
              ),
            );
          }}
          onUpdateSessionPolicy={(nodeId, sessionPolicy) => {
            commitDsl(
              updateNodeCommand(dsl, nodeId, (n) =>
                n.type === 'agent' ? { ...n, config: { ...n.config, sessionPolicy } } : n,
              ),
            );
          }}
          onUpdateConditionConfig={(nodeId, config) => {
            commitDsl(
              updateNodeCommand(dsl, nodeId, (n) =>
                n.type === 'condition' ? { ...n, config } : n,
              ),
            );
          }}
          onUpdateLoopMaxIterations={(nodeId, maxIterations) => {
            commitDsl(
              updateNodeCommand(dsl, nodeId, (n) =>
                n.type === 'loop' ? { ...n, config: { ...n.config, maxIterations } } : n,
              ),
            );
          }}
          onUpdateNodeInstruction={(nodeId, templateText, refs) => {
            commitDsl(
              updateNodeCommand(dsl, nodeId, (n) =>
                n.type === 'agent'
                  ? {
                      ...n,
                      config: {
                        ...n.config,
                        instructionTemplate: {
                          kind: 'template',
                          template: templateText,
                          refs,
                        },
                      },
                    }
                  : n,
              ),
              `instruction:${nodeId}`,
            );
          }}
          onAddEdge={(sourceId, targetId, sourcePort, label) => {
            const res = connectEdgeCommand(dsl, {
              source: sourceId,
              target: targetId,
              sourcePort,
              label,
            });
            if (res.ok) {
              commitDsl(res.nextDsl);
            } else {
              toast.error(res.reason);
            }
          }}
        />
      </ResizablePanel>
    </>
  );
}
