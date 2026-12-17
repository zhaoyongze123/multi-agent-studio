import { useMemo, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { resolveAvailableVariables } from '@studio/variable-engine';
import type {
  SessionPolicy,
  WorkflowDSL,
} from '@studio/workflow-dsl';
import type { AgentItem } from '../../lib/api.ts';
import { syncInstructionRefs } from '../../lib/dsl-utils.ts';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { InstructionEditor } from '../editor/InstructionEditor.tsx';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { ConditionEditor, type ConditionNodeConfig } from './ConditionEditor.tsx';
import { SessionPolicyEditor } from './SessionPolicyEditor.tsx';
import { VariablePicker } from './VariablePicker.tsx';

export interface NodeConfigFormProps {
  dsl: WorkflowDSL;
  agents: AgentItem[];
  onUpdateNodeLabel: (nodeId: string, label: string) => void;
  onUpdateAgentBinding: (nodeId: string, agentId: string) => void;
  onUpdateSessionPolicy: (nodeId: string, policy: SessionPolicy) => void;
  onUpdateConditionConfig: (nodeId: string, config: ConditionNodeConfig) => void;
  onUpdateLoopMaxIterations: (nodeId: string, maxIterations: number) => void;
  onUpdateNodeInstruction: (
    nodeId: string,
    templateText: string,
    refs: ReturnType<typeof syncInstructionRefs>,
  ) => void;
  onAddEdge: (sourceId: string, targetId: string, sourcePort?: string, label?: string) => void;
  className?: string;
}

/**
 * L3 NodeConfigForm: 设计态节点属性配置器（复用 InstructionEditor、VariablePicker、SessionPolicyEditor、ConditionEditor）。
 */
export function NodeConfigForm({
  dsl,
  agents,
  onUpdateNodeLabel,
  onUpdateAgentBinding,
  onUpdateSessionPolicy,
  onUpdateConditionConfig,
  onUpdateLoopMaxIterations,
  onUpdateNodeInstruction,
  onAddEdge,
  className,
}: NodeConfigFormProps) {
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const [selectedSourcePort, setSelectedSourcePort] = useState<string>('');

  const node = dsl.nodes.find((n) => n.id === selectedNodeId);

  const sourcePorts = useMemo(() => {
    if (!node) return [];
    if (node.type === 'condition') {
      return [
        ...node.config.branches.map((b) => ({ id: b.id, label: b.label })),
        { id: node.config.defaultBranchId, label: '默认兜底分支' },
      ];
    }
    if (node.type === 'parallel') {
      return node.config.branches.map((b) => ({ id: b, label: b }));
    }
    return [];
  }, [node]);

  if (!selectedNodeId || !node) return null;

  const availableVars = resolveAvailableVariables(dsl, node.id);

  const instructionText =
    node.type === 'agent' && node.config.instructionTemplate.kind === 'template'
      ? node.config.instructionTemplate.template
      : '';

  const handleInstructionChange = (text: string) => {
    const refs = syncInstructionRefs(text, dsl, node.id);
    onUpdateNodeInstruction(node.id, text, refs);
  };

  const insertVariableToken = (token: string) => {
    const nextText = `${instructionText}${instructionText.endsWith('\n') || !instructionText ? '' : ' '}{{${token}}}`;
    handleInstructionChange(nextText);
  };

  return (
    <aside
      data-testid="agent-inspector"
      className={
        className ??
        'flex h-full w-[420px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--card)]'
      }
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase text-[var(--muted-foreground)]">
            {node.type} · {node.id}
          </div>
          <div className="truncate text-sm font-semibold">{node.label}</div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setSelectedNodeId(null)}
          aria-label="关闭检查器"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <div>
          <label className="mb-1.5 block font-medium text-[var(--foreground)]">节点名称</label>
          <Input
            data-testid="inspector-node-label"
            value={node.label}
            onChange={(e) => onUpdateNodeLabel(node.id, e.target.value)}
          />
        </div>

        {node.type !== 'end' && (
          <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3">
            <div className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
              <Link2 className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>连接下游节点</span>
            </div>

            {sourcePorts.length > 0 && (
              <div>
                <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                  源输出端口
                </label>
                <Select
                  value={selectedSourcePort || sourcePorts[0]?.id}
                  onValueChange={setSelectedSourcePort}
                >
                  <SelectTrigger data-testid="inspector-source-port-select">
                    <SelectValue placeholder="选择输出端口" />
                  </SelectTrigger>
                  <SelectContent>
                    {sourcePorts.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.label} ({p.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <Select
              onValueChange={(targetId) => {
                const portId =
                  sourcePorts.length > 0 ? selectedSourcePort || sourcePorts[0]?.id : undefined;
                const portLabel = sourcePorts.find((p) => p.id === portId)?.label;
                onAddEdge(node.id, targetId, portId, portLabel);
              }}
            >
              <SelectTrigger data-testid="inspector-connect-target">
                <SelectValue placeholder="选择要连接的下游节点..." />
              </SelectTrigger>
              <SelectContent>
                {dsl.nodes
                  .filter((n) => n.id !== node.id && n.type !== 'start')
                  .map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.label} ({n.id})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {node.type === 'agent' && (
          <>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--foreground)]">
                绑定 Workbench / A2A Agent
              </label>
              <Select
                value={node.config.agentRef.workbenchAgentId}
                onValueChange={(val) => onUpdateAgentBinding(node.id, val)}
              >
                <SelectTrigger data-testid="inspector-agent-select">
                  <SelectValue placeholder="请选择可用 Agent" />
                </SelectTrigger>
                <SelectContent>
                  {agents.map((ag) => (
                    <SelectItem key={ag.agentId} value={ag.agentId}>
                      {ag.name} ({ag.agentId})
                    </SelectItem>
                  ))}
                  {node.config.agentRef.workbenchAgentId &&
                    !agents.some((a) => a.agentId === node.config.agentRef.workbenchAgentId) && (
                      <SelectItem value={node.config.agentRef.workbenchAgentId}>
                        {node.config.agentRef.workbenchAgentId}
                      </SelectItem>
                    )}
                </SelectContent>
              </Select>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-medium">任务指令模板</span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    引用{' '}
                    {node.config.instructionTemplate.kind === 'template'
                      ? node.config.instructionTemplate.refs.length
                      : 0}{' '}
                    项
                  </span>
                  <VariablePicker variables={availableVars} onSelect={insertVariableToken} />
                </div>
              </div>
              <InstructionEditor
                value={instructionText}
                variables={availableVars}
                onChange={handleInstructionChange}
              />
            </div>

            <SessionPolicyEditor
              policy={node.config.sessionPolicy}
              onChange={(nextPolicy) => onUpdateSessionPolicy(node.id, nextPolicy)}
            />
          </>
        )}

        {node.type === 'condition' && (
          <ConditionEditor
            config={node.config}
            availableVariables={availableVars}
            onChange={(nextConfig) => onUpdateConditionConfig(node.id, nextConfig)}
          />
        )}

        {node.type === 'loop' && (
          <div className="space-y-1.5 rounded-lg border border-[var(--border)] p-3">
            <label className="block font-medium text-[var(--foreground)]">最大循环次数</label>
            <Input
              type="number"
              min={1}
              max={20}
              value={node.config.maxIterations}
              onChange={(e) =>
                onUpdateLoopMaxIterations(node.id, Math.max(1, Number(e.target.value) || 1))
              }
            />
          </div>
        )}
      </div>
    </aside>
  );
}
