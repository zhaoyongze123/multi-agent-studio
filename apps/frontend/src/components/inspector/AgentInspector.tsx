import { useState } from 'react';
import { CheckCircle2, FileText, Terminal, UserCheck, X } from 'lucide-react';
import { resolveAvailableVariables } from '@studio/variable-engine';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import type { HumanTaskDto } from '@studio/contracts';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { InstructionEditor } from '../editor/InstructionEditor.tsx';

interface AgentInspectorProps {
  dsl: WorkflowDSL;
  pendingHumanTasks: HumanTaskDto[];
  onUpdateNodeLabel?: (nodeId: string, label: string) => void;
  onUpdateNodeInstruction?: (nodeId: string, templateText: string) => void;
  onResolveHumanTask?: (taskId: string, decision: string, comment: string) => Promise<void>;
}

export function AgentInspector({
  dsl,
  pendingHumanTasks,
  onUpdateNodeLabel,
  onUpdateNodeInstruction,
  onResolveHumanTask,
}: AgentInspectorProps) {
  const mode = useRuntimeStore((s) => s.mode);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const nodeRuntime = useRuntimeStore((s) =>
    s.selectedNodeId ? s.snapshot?.nodes[s.selectedNodeId] : undefined,
  );

  const [decision, setDecision] = useState('人工线下调账后放行');
  const [comment, setComment] = useState('已核对仓库单据，确认处理完成');
  const [submitting, setSubmitting] = useState(false);

  if (!selectedNodeId) return null;
  const node = dsl.nodes.find((n) => n.id === selectedNodeId);
  if (!node) return null;

  const availableVars = resolveAvailableVariables(dsl, node.id);
  const activeTask = pendingHumanTasks.find(
    (t) => t.nodeId === node.id && t.status === 'pending',
  );

  return (
    <aside
      data-testid="agent-inspector"
      className="flex h-full w-[420px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--card)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div>
          <div className="text-xs font-medium uppercase text-[var(--muted-foreground)]">
            {node.type} · {node.id}
          </div>
          <div className="text-sm font-semibold">{node.label}</div>
        </div>
        <button
          type="button"
          onClick={() => setSelectedNodeId(null)}
          className="rounded-md p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {mode === 'design' && (
          <>
            <div>
              <label className="mb-1.5 block font-medium text-[var(--foreground)]">节点名称</label>
              <input
                type="text"
                value={node.label}
                onChange={(e) => onUpdateNodeLabel?.(node.id, e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs"
              />
            </div>

            {node.type === 'agent' && (
              <>
                <div>
                  <div className="mb-1.5 font-medium text-[var(--foreground)]">绑定 Agent</div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 font-mono text-xs">
                    {node.config.agentRef.workbenchAgentId}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-medium">任务指令模板（输入 {"{{"} 触发变量补全）</span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      可用变量 {availableVars.length}
                    </span>
                  </div>
                  <InstructionEditor
                    value={
                      node.config.instructionTemplate.kind === 'template'
                        ? node.config.instructionTemplate.template
                        : ''
                    }
                    variables={availableVars}
                    onChange={(val) => onUpdateNodeInstruction?.(node.id, val)}
                  />
                </div>
                <div>
                  <div className="mb-1.5 font-medium">Session 策略</div>
                  <div className="rounded-lg border border-[var(--border)] px-3 py-2 text-[var(--muted-foreground)]">
                    模式:{' '}
                    <span className="font-mono text-[var(--foreground)]">
                      {node.config.sessionPolicy.mode}
                    </span>
                    {' · '}并发: {node.config.sessionPolicy.concurrencyMode}
                  </div>
                </div>
              </>
            )}

            {node.type === 'condition' && (
              <div>
                <div className="mb-1.5 font-medium">FEEL 条件分支</div>
                <div className="space-y-2">
                  {node.config.branches.map((b) => (
                    <div key={b.id} className="rounded-lg border border-[var(--border)] p-2.5">
                      <div className="font-medium">{b.label}</div>
                      <div className="mt-1 font-mono text-[11px] text-[var(--muted-foreground)]">
                        {b.condition.expression}
                      </div>
                    </div>
                  ))}
                </div>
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
              超限人工介入处理
            </div>
            <p className="mt-1.5 text-xs text-orange-900/90 dark:text-orange-200">
              {activeTask.prompt}
            </p>
            <input
              type="text"
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              placeholder="处理结论"
              className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="处理备注"
              className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs"
            />
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                data-testid="resolve-human-task-btn"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    await onResolveHumanTask?.(activeTask.taskId, decision, comment);
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="flex-1 rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? '提交中...' : '确认处理并恢复流程'}
              </button>
            </div>
          </div>
        )}

        {mode !== 'design' && (
          <div className="space-y-3">
            <div className="font-medium text-[var(--foreground)]">
              执行轮次记录（{nodeRuntime?.attempts.length ?? 0} 轮）
            </div>
            {(nodeRuntime?.attempts ?? []).map((att) => (
              <div
                key={att.attempt}
                data-testid={`attempt-card-${att.attempt}`}
                className="space-y-2 rounded-lg border border-[var(--border)] p-3"
              >
                <div className="flex items-center justify-between font-medium">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-blue-500" />
                    第 {att.attempt} 轮执行
                  </span>
                  <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[10px]">
                    {att.status}
                  </span>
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

                {att.artifacts.length > 0 && (
                  <div>
                    <div className="mb-1 flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                      <FileText className="h-3 w-3" /> 产物 ({att.artifacts.length})
                    </div>
                    {att.artifacts.map((art) => (
                      <div
                        key={art.artifactId}
                        className="mt-1 rounded border border-[var(--border)] bg-[var(--background)] p-2"
                      >
                        <div className="font-medium">
                          {art.name} (v{art.version})
                        </div>
                        {art.previewText && (
                          <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-[10px] text-[var(--muted-foreground)]">
                            {art.previewText}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
