import { CheckCircle2, Terminal, X } from 'lucide-react';
import type { HumanTaskDto, RunSnapshot } from '@studio/contracts';
import type { VariableDef, WorkflowDSL } from '@studio/workflow-dsl';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { MarkdownContent } from '../blocks/ai-elements/MarkdownContent.tsx';
import { EmptyState } from '../composite/EmptyState.tsx';
import { HumanTaskForm } from '../composite/HumanTaskForm.tsx';
import { StatusBadge } from '../composite/StatusBadge.tsx';
import { Button } from '../ui/button.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.tsx';
import { ArtifactViewer } from './ArtifactViewer.tsx';

export interface ExecutionInspectorProps {
  dsl: WorkflowDSL;
  runId?: string | null;
  nodeId?: string | null;
  attempt?: number;
  invocationId?: string;
  snapshot?: RunSnapshot | null;
  viewMode?: 'business' | 'developer';
  pendingHumanTasks: HumanTaskDto[];
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  className?: string;
}

const NODE_TYPE_LABELS: Record<string, string> = {
  agent: '智能体节点',
  supervisor: '协调智能体',
  human: '人工核验',
  condition: '条件分支',
  parallel: '并行执行',
  merge: '结果汇聚',
  loop: '循环控制',
  subflow: '子流程',
  start: '流程起点',
  end: '流程终点',
};

function extractBusinessSummary(output: Record<string, unknown> | undefined): string | null {
  if (!output) return null;
  for (const key of ['summary', 'message', 'feedback', 'conclusion', 'reason', 'text']) {
    const val = output[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

function extractBusinessMetrics(
  output: Record<string, unknown> | undefined,
  outputSchema?: VariableDef[],
): Array<{ key: string; label: string; value: string }> {
  if (!output) return [];
  const schemaLabelMap = new Map<string, VariableDef>();
  for (const def of outputSchema ?? []) {
    schemaLabelMap.set(def.key, def);
  }
  const ignoredKeys = new Set([
    'summary',
    'message',
    'feedback',
    'conclusion',
    'reason',
    'text',
    'raw',
    'content',
    'model',
    'finishReason',
    'llmModel',
    'sessionCode',
    'nodeId',
    'runId',
  ]);
  const items: Array<{ key: string; label: string; value: string }> = [];
  for (const [key, val] of Object.entries(output)) {
    if (ignoredKeys.has(key) || val === null || val === undefined) continue;
    if (typeof val === 'object') continue;
    const def = schemaLabelMap.get(key);
    const label = def?.description || key;
    const formatted = typeof val === 'boolean' ? (val ? '是 / 通过' : '否') : String(val);
    items.push({
      key,
      label,
      value: formatted,
    });
  }
  return items.slice(0, 8);
}

/**
 * L3 ExecutionInspector: 运行态/回放态节点检查器（严格按 runId + nodeId 隔离人工待办，复用 HumanTaskForm、StatusBadge、ArtifactViewer）。
 */
export function ExecutionInspector({
  dsl,
  runId,
  nodeId,
  attempt,
  invocationId,
  snapshot: snapshotProp,
  viewMode = 'developer',
  pendingHumanTasks,
  onResolveHumanTask,
  className,
}: ExecutionInspectorProps) {
  const storeSelectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const storeSnapshot = useRuntimeStore((s) => s.snapshot);
  const effectiveNodeId = nodeId ?? storeSelectedNodeId;
  const effectiveSnapshot = snapshotProp !== undefined ? snapshotProp : storeSnapshot;
  const snapshotRunId = effectiveSnapshot?.runId;
  const nodeRuntime = effectiveNodeId ? effectiveSnapshot?.nodes[effectiveNodeId] : undefined;

  if (!effectiveNodeId) return null;
  const node = dsl.nodes.find((n) => n.id === effectiveNodeId);
  if (!node) return null;

  const effectiveRunId = runId ?? snapshotRunId;
  const activeTask = effectiveRunId
    ? pendingHumanTasks.find(
        (t) => t.runId === effectiveRunId && t.nodeId === node.id && t.status === 'pending',
      )
    : undefined;

  const scopedInvocations = Object.values(effectiveSnapshot?.invocations ?? {}).filter(
    (inv) =>
      inv.nodeId === effectiveNodeId &&
      (!invocationId || inv.invocationId === invocationId) &&
      (!attempt || inv.attempt === attempt),
  );
  const focusedInvocation = invocationId ? scopedInvocations[0] : undefined;
  const attempts = scopedInvocations.length
    ? scopedInvocations.map((inv) => ({
        attempt: inv.attempt,
        status: inv.status,
        startedAt: inv.startedAt,
        finishedAt: inv.finishedAt,
        durationMs: inv.durationMs,
        output: inv.output,
        error: inv.error,
        streamingText: inv.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join(''),
        toolCalls: inv.parts.flatMap((p) => (p.kind === 'tool' ? [p.tool] : [])),
        artifacts: inv.parts.flatMap((p) => (p.kind === 'artifact' ? [p.artifact] : [])),
        sessionCode: inv.contextId,
        input: undefined,
        invocationId: inv.invocationId,
        name: inv.name,
      }))
    : invocationId
      ? []
      : (nodeRuntime?.attempts ?? []).filter((a) => !attempt || a.attempt === attempt);
  const allArtifacts = attempts.flatMap((att) => att.artifacts);

  return (
    <aside
      data-testid="agent-inspector"
      data-view-mode={viewMode}
      className={
        className ??
        'flex h-full w-[420px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--card)]'
      }
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {viewMode === 'business'
                ? (NODE_TYPE_LABELS[node.type] ?? node.type)
                : `${node.type.toUpperCase()} · ${node.id}`}
            </span>
            {focusedInvocation ? (
              <StatusBadge status={focusedInvocation.status} />
            ) : (
              nodeRuntime && <StatusBadge status={nodeRuntime.status} />
            )}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold">
            {focusedInvocation?.name ?? node.label}
          </div>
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
        {activeTask && onResolveHumanTask && (
          <HumanTaskForm
            task={activeTask}
            onResolve={onResolveHumanTask}
            testIdPrefix={`inspector-human-${activeTask.taskId}`}
            submitTestId="resolve-human-task-btn"
          />
        )}

        <Tabs defaultValue="attempts" className="w-full">
          <TabsList className="w-full">
            <TabsTrigger value="attempts" className="flex-1">
              执行轮次 ({attempts.length})
            </TabsTrigger>
            <TabsTrigger value="artifacts" className="flex-1">
              产物 ({allArtifacts.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="attempts" className="space-y-3">
            {attempts.length === 0 ? (
              <EmptyState title="暂无执行记录" description="该节点尚未开始执行。" />
            ) : (
              attempts.map((att) => {
                if (viewMode === 'business') {
                  const summary = extractBusinessSummary(att.output);
                  const nodeOutputSchema =
                    node.type === 'agent' || node.type === 'supervisor'
                      ? node.config.outputSchema
                      : undefined;
                  const metrics = extractBusinessMetrics(att.output, nodeOutputSchema);
                  return (
                    <div
                      key={'invocationId' in att ? String(att.invocationId) : att.attempt}
                      data-testid={`attempt-card-${att.attempt}`}
                      className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] p-3"
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span className="inline-flex items-center gap-1.5 text-[var(--foreground)]">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                          {'name' in att && <span>{String(att.name)} · </span>}第 {att.attempt}{' '}
                          轮执行
                        </span>
                        <StatusBadge status={att.status} />
                      </div>

                      {summary && (
                        <div className="text-xs leading-relaxed text-[var(--foreground)]">
                          <MarkdownContent content={summary} />
                        </div>
                      )}

                      {att.streamingText && (
                        <div className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                          <MarkdownContent
                            content={att.streamingText.trim()}
                            isAnimating={att.status === 'running'}
                          />
                        </div>
                      )}

                      {metrics.length > 0 && (
                        <div className="grid grid-cols-2 gap-2 rounded-md bg-[var(--muted)]/50 p-2.5">
                          {metrics.map((m) => (
                            <div key={m.key} className="min-w-0">
                              <div className="text-[10px] text-[var(--muted-foreground)]">
                                {m.label}
                              </div>
                              <div className="truncate text-xs font-medium text-[var(--foreground)]">
                                {m.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {att.error && (
                        <div className="rounded-md bg-[var(--destructive)]/10 px-2.5 py-2 text-xs text-[var(--destructive)]">
                          {att.error}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={'invocationId' in att ? String(att.invocationId) : att.attempt}
                    data-testid={`attempt-card-${att.attempt}`}
                    className="space-y-2 rounded-lg border border-[var(--border)] p-3"
                  >
                    <div className="flex items-center justify-between font-medium">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                        {'name' in att && <span>{String(att.name)} · </span>}第 {att.attempt} 轮执行
                      </span>
                      <StatusBadge status={att.status} />
                    </div>

                    {att.sessionCode && (
                      <div className="truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                        Session: {att.sessionCode}
                      </div>
                    )}

                    {att.input && (
                      <div>
                        <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">
                          输入与交接指令
                        </div>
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
                        <pre className="max-h-24 overflow-auto whitespace-pre-wrap rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                          {att.streamingText}
                        </pre>
                      </div>
                    )}

                    {att.output && (
                      <div>
                        <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">
                          结构化输出与反馈
                        </div>
                        <pre className="max-h-40 overflow-auto rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                          {JSON.stringify(att.output, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="artifacts">
            <ArtifactViewer artifacts={allArtifacts} />
          </TabsContent>
        </Tabs>
      </div>
    </aside>
  );
}
