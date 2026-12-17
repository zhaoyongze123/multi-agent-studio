import { useState } from 'react';
import { CheckCircle2, FileText, Plus, Terminal, UserCheck, X } from 'lucide-react';
import { resolveAvailableVariables } from '@studio/variable-engine';
import type { SessionPolicy, WorkflowDSL } from '@studio/workflow-dsl';
import type { HumanTaskDto } from '@studio/contracts';
import type { AgentItem } from '../../lib/api.ts';
import { syncInstructionRefs } from '../../lib/dsl-utils.ts';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { InstructionEditor } from '../editor/InstructionEditor.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.tsx';

interface AgentInspectorProps {
  dsl: WorkflowDSL;
  agents?: AgentItem[];
  pendingHumanTasks: HumanTaskDto[];
  onUpdateNodeLabel?: (nodeId: string, label: string) => void;
  onUpdateAgentBinding?: (nodeId: string, agentId: string) => void;
  onUpdateSessionPolicy?: (nodeId: string, mode: SessionPolicy['mode']) => void;
  onUpdateConditionExpr?: (nodeId: string, branchId: string, expression: string) => void;
  onUpdateNodeInstruction?: (
    nodeId: string,
    templateText: string,
    refs: ReturnType<typeof syncInstructionRefs>,
  ) => void;
  onAddEdge?: (sourceId: string, targetId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

export function AgentInspector({
  dsl,
  agents = [],
  pendingHumanTasks,
  onUpdateNodeLabel,
  onUpdateAgentBinding,
  onUpdateSessionPolicy,
  onUpdateConditionExpr,
  onUpdateNodeInstruction,
  onAddEdge,
  onResolveHumanTask,
}: AgentInspectorProps) {
  const mode = useRuntimeStore((s) => s.mode);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const nodeRuntime = useRuntimeStore((s) =>
    s.selectedNodeId ? s.snapshot?.nodes[s.selectedNodeId] : undefined,
  );

  const [decision, setDecision] = useState('人工确认通过并放行');
  const [comment, setComment] = useState('已核对业务上下文');
  const [submitting, setSubmitting] = useState(false);

  if (!selectedNodeId) return null;
  const node = dsl.nodes.find((n) => n.id === selectedNodeId);
  if (!node) return null;

  const availableVars = resolveAvailableVariables(dsl, node.id);
  const activeTask = pendingHumanTasks.find(
    (t) => t.nodeId === node.id && t.status === 'pending',
  );

  const instructionText =
    node.type === 'agent' && node.config.instructionTemplate.kind === 'template'
      ? node.config.instructionTemplate.template
      : '';

  const handleInstructionChange = (text: string) => {
    const refs = syncInstructionRefs(text, dsl, node.id);
    onUpdateNodeInstruction?.(node.id, text, refs);
  };

  const insertVariableToken = (token: string) => {
    const nextText = `${instructionText}${instructionText.endsWith('\n') || !instructionText ? '' : ' '}{{${token}}}`;
    handleInstructionChange(nextText);
  };

  return (
    <aside
      data-testid="agent-inspector"
      className="flex h-full w-[420px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--card)]"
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
        {mode === 'design' && (
          <>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--foreground)]">节点名称</label>
              <Input
                data-testid="inspector-node-label"
                value={node.label}
                onChange={(e) => onUpdateNodeLabel?.(node.id, e.target.value)}
              />
            </div>

            {node.type !== 'end' && onAddEdge && (
              <div>
                <label className="mb-1.5 block font-medium text-[var(--foreground)]">
                  连接下游节点
                </label>
                <Select onValueChange={(targetId) => onAddEdge(node.id, targetId)}>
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
                    onValueChange={(val) => onUpdateAgentBinding?.(node.id, val)}
                  >
                    <SelectTrigger data-testid="inspector-agent-select">
                      <SelectValue placeholder="选择 Agent" />
                    </SelectTrigger>
                    <SelectContent>
                      {agents.map((ag) => (
                        <SelectItem key={ag.agentId} value={ag.agentId}>
                          {ag.name} ({ag.agentId})
                        </SelectItem>
                      ))}
                      {!agents.some((a) => a.agentId === node.config.agentRef.workbenchAgentId) && (
                        <SelectItem value={node.config.agentRef.workbenchAgentId}>
                          {node.config.agentRef.workbenchAgentId}
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-medium">任务指令模板（输入 {"{{"} 或点击变量插入）</span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      引用 {node.config.instructionTemplate.kind === 'template' ? node.config.instructionTemplate.refs.length : 0} 项
                    </span>
                  </div>
                  <InstructionEditor
                    value={instructionText}
                    variables={availableVars}
                    onChange={handleInstructionChange}
                  />
                  {availableVars.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {availableVars.slice(0, 8).map((v) => (
                        <button
                          key={v.token}
                          type="button"
                          onClick={() => insertVariableToken(v.token)}
                          className="inline-flex items-center gap-0.5 rounded border border-[var(--border)] bg-[var(--muted)]/70 px-1.5 py-0.5 font-mono text-[10px] hover:bg-[var(--accent)] hover:text-[var(--primary)]"
                        >
                          <Plus className="h-2.5 w-2.5" />
                          {v.token}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-[var(--foreground)]">
                    Session 上下文策略
                  </label>
                  <Select
                    value={node.config.sessionPolicy.mode}
                    onValueChange={(val) =>
                      onUpdateSessionPolicy?.(node.id, val as SessionPolicy['mode'])
                    }
                  >
                    <SelectTrigger data-testid="inspector-session-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="reuse_within_run">当前 Run 节点内复用 (reuse_within_run)</SelectItem>
                      <SelectItem value="new_per_attempt">每次执行新建会话 (new_per_attempt)</SelectItem>
                      <SelectItem value="reuse_by_key">按业务键跨 Run 复用 (reuse_by_key)</SelectItem>
                      <SelectItem value="inherit_workspace">继承工作台对话 (inherit_workspace)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            {node.type === 'condition' && (
              <div className="space-y-2">
                <div className="font-medium">FEEL 条件分支配置</div>
                {node.config.branches.map((b) => (
                  <div key={b.id} className="space-y-1.5 rounded-lg border border-[var(--border)] p-2.5">
                    <div className="font-medium">{b.label}</div>
                    <Input
                      value={b.condition.expression}
                      onChange={(e) => onUpdateConditionExpr?.(node.id, b.id, e.target.value)}
                      className="font-mono text-[11px]"
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {mode !== 'design' && activeTask && (
          <div
            data-testid="human-task-panel"
            className="rounded-xl border border-orange-300 bg-orange-50/70 p-3 dark:border-orange-800 dark:bg-orange-950/30"
          >
            <div className="flex items-center gap-1.5 font-semibold text-orange-800 dark:text-orange-300">
              <UserCheck className="h-4 w-4" />
              等待人工介入处理
            </div>
            <p className="mt-1.5 text-xs text-orange-900/90 dark:text-orange-200">
              {activeTask.prompt}
            </p>
            <Input
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              placeholder="处理结论"
              className="mt-2 bg-[var(--card)]"
            />
            <Input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="处理备注"
              className="mt-2 bg-[var(--card)]"
            />
            <div className="mt-2.5">
              <Button
                type="button"
                variant="success"
                className="w-full"
                data-testid="resolve-human-task-btn"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    await onResolveHumanTask?.(activeTask.taskId, { decision, comment });
                  } finally {
                    setSubmitting(false);
                  }
                }}
              >
                {submitting ? '提交中...' : '确认处理并恢复流程'}
              </Button>
            </div>
          </div>
        )}

        {mode !== 'design' && (
          <Tabs defaultValue="attempts" className="w-full">
            <TabsList className="w-full">
              <TabsTrigger value="attempts" className="flex-1">
                执行轮次 ({nodeRuntime?.attempts.length ?? 0})
              </TabsTrigger>
              <TabsTrigger value="artifacts" className="flex-1">
                产物 ({(nodeRuntime?.attempts ?? []).reduce((sum, a) => sum + a.artifacts.length, 0)})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="attempts" className="space-y-3">
              {(nodeRuntime?.attempts ?? []).map((att) => (
                <div
                  key={att.attempt}
                  data-testid={`attempt-card-${att.attempt}`}
                  className="space-y-2 rounded-lg border border-[var(--border)] p-3"
                >
                  <div className="flex items-center justify-between font-medium">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                      第 {att.attempt} 轮执行
                    </span>
                    <Badge variant={att.status === 'succeeded' ? 'success' : 'default'}>
                      {att.status}
                    </Badge>
                  </div>

                  {att.sessionCode && (
                    <div className="truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                      Session: {att.sessionCode}
                    </div>
                  )}

                  {att.input && (
                    <div>
                      <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">输入与交接指令</div>
                      <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                        {JSON.stringify(att.input, null, 2)}
                      </pre>
                    </div>
                  )}

                  {att.streamingText && (
                    <div>
                      <div className="mb-1 flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                        <Terminal className="h-3 w-3" /> 实时流式输出
                      </div>
                      <pre className="max-h-20 overflow-auto whitespace-pre-wrap rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                        {att.streamingText}
                      </pre>
                    </div>
                  )}

                  {att.output && (
                    <div>
                      <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">结构化输出与反馈</div>
                      <pre className="max-h-40 overflow-auto rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                        {JSON.stringify(att.output, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              ))}
            </TabsContent>

            <TabsContent value="artifacts" className="space-y-2">
              {(nodeRuntime?.attempts ?? []).flatMap((att) =>
                att.artifacts.map((art) => (
                  <div
                    key={art.artifactId}
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5"
                  >
                    <div className="flex items-center gap-1.5 font-medium">
                      <FileText className="h-3.5 w-3.5 text-[var(--primary)]" />
                      <span>
                        {art.name} (v{art.version})
                      </span>
                    </div>
                    {art.previewText && (
                      <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap text-[11px] text-[var(--muted-foreground)]">
                        {art.previewText}
                      </pre>
                    )}
                  </div>
                )),
              )}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </aside>
  );
}
