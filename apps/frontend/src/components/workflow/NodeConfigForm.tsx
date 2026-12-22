import { lazy, Suspense, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Link2, Plus, Trash2, X } from 'lucide-react';
import { resolveAvailableVariables } from '@studio/variable-engine';
import {
  resolveWorkflowInputs,
  type BindingExpr,
  type SessionPolicy,
  type WorkflowDSL,
  type WorkflowNode,
} from '@studio/workflow-dsl';
import type { AgentItem, WorkflowRecord } from '../../lib/api.ts';
import { getSourcePorts, syncInstructionRefs } from '../../lib/dsl-utils.ts';
import { getFocusedNodeId, useCanvasWorkspace } from '../../stores/runtime-store.ts';
import { AgentPicker } from '../composite/AgentPicker.tsx';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { Skeleton } from '../ui/skeleton.tsx';
import { BindingRecordEditor, type BindingRow } from './BindingRecordEditor.tsx';
import { ConditionEditor, type ConditionNodeConfig } from './ConditionEditor.tsx';
import { EndNodeEditor } from './EndNodeEditor.tsx';
import { ExecutionPolicyEditor } from './ExecutionPolicyEditor.tsx';
import { HumanNodeEditor } from './HumanNodeEditor.tsx';
import { LoopNodeEditor } from './LoopNodeEditor.tsx';
import { ParallelNodeEditor } from './ParallelNodeEditor.tsx';
import { SessionPolicyEditor } from './SessionPolicyEditor.tsx';
import { SubflowNodeEditor } from './SubflowNodeEditor.tsx';
import { SupervisorNodeEditor } from './SupervisorNodeEditor.tsx';
import { VariablePicker } from './VariablePicker.tsx';
import { VariableSchemaEditor } from './VariableSchemaEditor.tsx';

const InstructionEditor = lazy(() =>
  import('../editor/InstructionEditor.tsx').then((m) => ({ default: m.InstructionEditor })),
);

const NODE_TYPE_TITLES: Record<WorkflowNode['type'], string> = {
  start: '开始',
  agent: '智能体',
  supervisor: '多智能体主管',
  condition: '条件分流',
  parallel: '并行执行',
  loop: '循环处理',
  human: '人工审批',
  subflow: '调用子流程',
  end: '结束',
};

export interface NodeConfigFormProps {
  dsl: WorkflowDSL;
  agents: AgentItem[];
  workflows?: WorkflowRecord[];
  onUpdateNode?: (nodeId: string, updater: (node: WorkflowNode) => WorkflowNode) => void;
  onUpdateDsl?: (updater: (dsl: WorkflowDSL) => WorkflowDSL) => void;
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
 * L3 NodeConfigForm: 渐进式披露的节点配置器（首屏极简业务配置，技术选项收进高级设置）。
 */
export function NodeConfigForm({
  dsl,
  agents,
  workflows = [],
  onUpdateNode,
  onUpdateDsl,
  onUpdateNodeLabel,
  onUpdateAgentBinding,
  onUpdateSessionPolicy,
  onUpdateConditionConfig,
  onUpdateLoopMaxIterations,
  onUpdateNodeInstruction,
  onAddEdge,
  className,
}: NodeConfigFormProps) {
  const selectedNodeId = useCanvasWorkspace((s) => getFocusedNodeId(s.focus));
  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const [selectedSourcePort, setSelectedSourcePort] = useState<string>('');
  const [agentAdvancedOpen, setAgentAdvancedOpen] = useState(false);
  const [startAdvancedOpen, setStartAdvancedOpen] = useState(false);

  const node = dsl.nodes.find((n) => n.id === selectedNodeId);

  const sourcePorts = useMemo(() => {
    if (!node) return [];
    if (node.type === 'condition' || node.type === 'parallel') {
      return getSourcePorts(node, { defaultBranchLabel: '默认兜底分支' });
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
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {NODE_TYPE_TITLES[node.type]} · <span className="font-mono text-[10px]">{node.id}</span>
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

        {node.type === 'start' && (
          <div className="space-y-4" data-testid="start-node-editor">
            <div>
              <label className="mb-1.5 block font-medium text-[var(--foreground)]">触发方式</label>
              <Select
                value={node.config.trigger}
                onValueChange={(val) =>
                  onUpdateNode?.(node.id, (n) =>
                    n.type === 'start'
                      ? { ...n, config: { ...n.config, trigger: val as typeof node.config.trigger } }
                      : n,
                  )
                }
              >
                <SelectTrigger data-testid="start-trigger-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="chat">对话触发</SelectItem>
                  <SelectItem value="form">表单填报</SelectItem>
                  <SelectItem value="api">接口调用</SelectItem>
                  <SelectItem value="subflow">被其他流程调用</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <VariableSchemaEditor
              title="用户需要填写的信息"
              addLabel="添加输入项"
              emptyHint="暂无输入项，点击右上角添加"
              variables={resolveWorkflowInputs(dsl)}
              onChange={(nextInputs) => {
                if (onUpdateDsl) {
                  onUpdateDsl((prev) => ({
                    ...prev,
                    inputs: nextInputs,
                    nodes: prev.nodes.map((n) =>
                      n.id === node.id && n.type === 'start'
                        ? { ...n, config: { ...n.config, inputs: nextInputs } }
                        : n,
                    ),
                  }));
                } else {
                  onUpdateNode?.(node.id, (n) =>
                    n.type === 'start' ? { ...n, config: { ...n.config, inputs: nextInputs } } : n,
                  );
                }
              }}
              testIdPrefix="start-inputs-schema"
            />

            <div className="rounded-lg border border-[var(--border)] bg-[var(--background)]/40 p-3">
              <button
                type="button"
                className="flex w-full items-center justify-between text-left text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                onClick={() => setStartAdvancedOpen((v) => !v)}
                data-testid="start-advanced-toggle"
              >
                <span>高级设置（全局共享状态）</span>
                {startAdvancedOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {startAdvancedOpen && (
                <div className="mt-3">
                  <VariableSchemaEditor
                    title="全局共享状态变量"
                    variables={dsl.flowStateSchema}
                    onChange={(nextState) =>
                      onUpdateDsl?.((prev) => ({ ...prev, flowStateSchema: nextState }))
                    }
                    showRequired={false}
                    testIdPrefix="flow-state-schema"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {node.type === 'agent' && (
          <>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--foreground)]">执行智能体</label>
              <AgentPicker
                agents={agents}
                value={node.config.agentRef.workbenchAgentId}
                onChange={(val) => onUpdateAgentBinding(node.id, val)}
                placeholder="请选择要指派的智能体"
                data-testid="inspector-agent-select"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-medium">任务指令</span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    已引用{' '}
                    {node.config.instructionTemplate.kind === 'template'
                      ? node.config.instructionTemplate.refs.length
                      : 0}{' '}
                    项
                  </span>
                  <VariablePicker
                    variables={availableVars}
                    triggerLabel="引用数据"
                    onSelect={insertVariableToken}
                  />
                </div>
              </div>
              <Suspense fallback={<Skeleton className="h-28 w-full rounded-md" />}>
                <InstructionEditor
                  value={instructionText}
                  variables={availableVars}
                  onChange={handleInstructionChange}
                />
              </Suspense>
            </div>

            <VariableSchemaEditor
              title="期望输出字段（供后续分流或卡片展示）"
              addLabel="添加输出字段"
              emptyHint="如只需输出文本结论，此处可留空"
              variables={node.config.outputSchema}
              onChange={(outputSchema) =>
                onUpdateNode?.(node.id, (n) =>
                  n.type === 'agent' ? { ...n, config: { ...n.config, outputSchema } } : n,
                )
              }
              showRequired={false}
              showDefaultValue={false}
              testIdPrefix="agent-output-schema"
            />

            <div className="rounded-lg border border-[var(--border)] bg-[var(--background)]/40 p-3">
              <button
                type="button"
                className="flex w-full items-center justify-between text-left text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                onClick={() => setAgentAdvancedOpen((v) => !v)}
                data-testid="agent-advanced-toggle"
              >
                <span>高级设置（参数映射、上下文与容错）</span>
                {agentAdvancedOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>

              {agentAdvancedOpen && (
                <div className="mt-3 space-y-3 border-t border-[var(--border)] pt-3">
                  <BindingRecordEditor
                    title="结构化输入映射"
                    rows={Object.entries(node.config.inputBindings).map(([key, value]) => ({
                      key,
                      value,
                    }))}
                    availableVariables={availableVars}
                    onChange={(rows: BindingRow[]) => {
                      const next: Record<string, BindingExpr> = {};
                      for (const r of rows) {
                        if (r.key.trim()) next[r.key.trim()] = r.value;
                      }
                      onUpdateNode?.(node.id, (n) =>
                        n.type === 'agent'
                          ? { ...n, config: { ...n.config, inputBindings: next } }
                          : n,
                      );
                    }}
                    testIdPrefix="agent-input-bindings"
                  />

                  <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--foreground)]">
                        传递上游产物
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          onUpdateNode?.(node.id, (n) =>
                            n.type === 'agent'
                              ? {
                                  ...n,
                                  config: {
                                    ...n.config,
                                    artifactBindings: [
                                      ...n.config.artifactBindings,
                                      { kind: 'ref', scope: 'node', sourceId: '', path: ['artifacts'] },
                                    ],
                                  },
                                }
                              : n,
                          )
                        }
                      >
                        <Plus className="h-3 w-3" /> 添加
                      </Button>
                    </div>
                    {node.config.artifactBindings.length === 0 ? (
                      <div className="rounded border border-dashed border-[var(--border)] px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
                        暂无上游产物绑定
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {node.config.artifactBindings.map((ab, idx) => {
                          const text =
                            ab.kind === 'ref'
                              ? ab.scope === 'node' && ab.sourceId
                                ? `${ab.sourceId}.${ab.path.join('.')}`
                                : `${ab.scope}.${ab.path.join('.')}`
                              : '';
                          return (
                            <div key={idx} className="flex items-center gap-1.5">
                              <Input
                                value={text}
                                onChange={(e) => {
                                  const parts = e.target.value.split('.');
                                  const nextRef: BindingExpr = {
                                    kind: 'ref',
                                    scope: 'node',
                                    sourceId: parts[0],
                                    path: parts.slice(1),
                                  };
                                  onUpdateNode?.(node.id, (n) =>
                                    n.type === 'agent'
                                      ? {
                                          ...n,
                                          config: {
                                            ...n.config,
                                            artifactBindings: n.config.artifactBindings.map(
                                              (item, i) => (i === idx ? nextRef : item),
                                            ),
                                          },
                                        }
                                      : n,
                                  );
                                }}
                                placeholder="选择上游产物"
                                className="h-7 font-mono text-[11px]"
                              />
                              <VariablePicker
                                variables={availableVars.filter(
                                  (v) =>
                                    v.token.endsWith('.artifacts') ||
                                    v.type === 'artifact_ref' ||
                                    v.type === 'array',
                                )}
                                triggerLabel="选择"
                                onSelect={(token) => {
                                  const matched = availableVars.find((v) => v.token === token);
                                  const nextRef: BindingExpr = matched
                                    ? {
                                        kind: 'ref',
                                        scope: matched.scope,
                                        ...(matched.sourceId ? { sourceId: matched.sourceId } : {}),
                                        path: matched.path,
                                      }
                                    : {
                                        kind: 'ref',
                                        scope: 'node',
                                        sourceId: token,
                                        path: ['artifacts'],
                                      };
                                  onUpdateNode?.(node.id, (n) =>
                                    n.type === 'agent'
                                      ? {
                                          ...n,
                                          config: {
                                            ...n.config,
                                            artifactBindings: n.config.artifactBindings.map(
                                              (item, i) => (i === idx ? nextRef : item),
                                            ),
                                          },
                                        }
                                      : n,
                                  );
                                }}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 shrink-0"
                                onClick={() =>
                                  onUpdateNode?.(node.id, (n) =>
                                    n.type === 'agent'
                                      ? {
                                          ...n,
                                          config: {
                                            ...n.config,
                                            artifactBindings: n.config.artifactBindings.filter(
                                              (_, i) => i !== idx,
                                            ),
                                          },
                                        }
                                      : n,
                                  )
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1.5 block font-medium text-[var(--foreground)]">
                      结果解析方式
                    </label>
                    <Select
                      value={node.config.outputExtraction}
                      onValueChange={(val) =>
                        onUpdateNode?.(node.id, (n) =>
                          n.type === 'agent'
                            ? {
                                ...n,
                                config: {
                                  ...n.config,
                                  outputExtraction: val as typeof node.config.outputExtraction,
                                },
                              }
                            : n,
                        )
                      }
                    >
                      <SelectTrigger data-testid="agent-output-extraction">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="post_parse">自动提取结构化内容</SelectItem>
                        <SelectItem value="prompt_enforced">按提示词格式约束</SelectItem>
                        <SelectItem value="native_json">模型原生 JSON 输出</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <SessionPolicyEditor
                    policy={node.config.sessionPolicy}
                    onChange={(nextPolicy) => onUpdateSessionPolicy(node.id, nextPolicy)}
                  />

                  <ExecutionPolicyEditor
                    policy={node.config.executionPolicy}
                    onChange={(executionPolicy) =>
                      onUpdateNode?.(node.id, (n) =>
                        n.type === 'agent' ? { ...n, config: { ...n.config, executionPolicy } } : n,
                      )
                    }
                  />
                </div>
              )}
            </div>
          </>
        )}

        {node.type === 'supervisor' && (
          <SupervisorNodeEditor
            nodeId={node.id}
            dsl={dsl}
            config={node.config}
            agents={agents}
            availableVariables={availableVars}
            onChange={(config) =>
              onUpdateNode?.(node.id, (n) => (n.type === 'supervisor' ? { ...n, config } : n))
            }
          />
        )}

        {node.type === 'condition' && (
          <ConditionEditor
            config={node.config}
            availableVariables={availableVars}
            onChange={(nextConfig) => onUpdateConditionConfig(node.id, nextConfig)}
          />
        )}

        {node.type === 'parallel' && (
          <ParallelNodeEditor
            config={node.config}
            onChange={(config) =>
              onUpdateNode?.(node.id, (n) => (n.type === 'parallel' ? { ...n, config } : n))
            }
          />
        )}

        {node.type === 'loop' && (
          <LoopNodeEditor
            nodeId={node.id}
            dsl={dsl}
            config={node.config}
            availableVariables={availableVars}
            onChange={(config) => {
              if (onUpdateNode) {
                onUpdateNode(node.id, (n) => (n.type === 'loop' ? { ...n, config } : n));
              } else {
                onUpdateLoopMaxIterations(node.id, config.maxIterations);
              }
            }}
          />
        )}

        {node.type === 'human' && (
          <HumanNodeEditor
            nodeId={node.id}
            dsl={dsl}
            config={node.config}
            availableVariables={availableVars}
            onChange={(config) =>
              onUpdateNode?.(node.id, (n) => (n.type === 'human' ? { ...n, config } : n))
            }
          />
        )}

        {node.type === 'subflow' && (
          <SubflowNodeEditor
            currentWorkflowId={dsl.workflowId}
            config={node.config}
            workflows={workflows}
            availableVariables={availableVars}
            onChange={(config) =>
              onUpdateNode?.(node.id, (n) => (n.type === 'subflow' ? { ...n, config } : n))
            }
          />
        )}

        {node.type === 'end' && (
          <EndNodeEditor
            nodeId={node.id}
            dsl={dsl}
            config={node.config}
            availableVariables={availableVars}
            onChange={(config) =>
              onUpdateNode?.(node.id, (n) => (n.type === 'end' ? { ...n, config } : n))
            }
          />
        )}

        {node.type !== 'end' && (
          <div className="space-y-2 rounded-lg border border-dashed border-[var(--border)] bg-[var(--background)]/40 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]">
              <Link2 className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>连接到下一步（也可在画布右侧点 + 直接添加）</span>
            </div>

            {sourcePorts.length > 0 && (
              <Select
                value={selectedSourcePort || sourcePorts[0]?.id}
                onValueChange={setSelectedSourcePort}
              >
                <SelectTrigger className="h-8 text-[11px]" data-testid="inspector-source-port-select">
                  <SelectValue placeholder="选择输出路径" />
                </SelectTrigger>
                <SelectContent>
                  {sourcePorts.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              // 切换选中节点时重置下拉内部值，否则不同上游节点连接同一目标时不会再次触发 onValueChange
              key={node.id}
              onValueChange={(targetId) => {
                const portId =
                  sourcePorts.length > 0 ? selectedSourcePort || sourcePorts[0]?.id : undefined;
                const portLabel = sourcePorts.find((p) => p.id === portId)?.label;
                onAddEdge(node.id, targetId, portId, portLabel);
              }}
            >
              <SelectTrigger className="h-8 text-[11px]" data-testid="inspector-connect-target">
                <SelectValue placeholder="选择要连接的下游节点..." />
              </SelectTrigger>
              <SelectContent>
                {dsl.nodes
                  .filter((n) => n.id !== node.id && n.type !== 'start')
                  .map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.label}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </aside>
  );
}
