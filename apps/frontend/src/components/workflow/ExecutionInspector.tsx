import { CheckCircle2, Terminal, X } from 'lucide-react';
import type { HumanTaskDto } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { useRuntimeStore } from '../../stores/runtime-store.ts';
import { EmptyState } from '../composite/EmptyState.tsx';
import { HumanTaskForm } from '../composite/HumanTaskForm.tsx';
import { StatusBadge } from '../composite/StatusBadge.tsx';
import { Button } from '../ui/button.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.tsx';
import { ArtifactViewer } from './ArtifactViewer.tsx';

export interface ExecutionInspectorProps {
  dsl: WorkflowDSL;
  runId?: string | null;
  pendingHumanTasks: HumanTaskDto[];
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  className?: string;
}

/**
 * L3 ExecutionInspector: 运行态/回放态节点检查器（严格按 runId + nodeId 隔离人工待办，复用 HumanTaskForm、StatusBadge、ArtifactViewer）。
 */
export function ExecutionInspector({
  dsl,
  runId,
  pendingHumanTasks,
  onResolveHumanTask,
  className,
}: ExecutionInspectorProps) {
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);
  const snapshotRunId = useRuntimeStore((s) => s.snapshot?.runId);
  const nodeRuntime = useRuntimeStore((s) =>
    s.selectedNodeId ? s.snapshot?.nodes[s.selectedNodeId] : undefined,
  );

  if (!selectedNodeId) return null;
  const node = dsl.nodes.find((n) => n.id === selectedNodeId);
  if (!node) return null;

  const effectiveRunId = runId ?? snapshotRunId;
  const activeTask = effectiveRunId
    ? pendingHumanTasks.find(
        (t) => t.runId === effectiveRunId && t.nodeId === node.id && t.status === 'pending',
      )
    : undefined;

  const attempts = nodeRuntime?.attempts ?? [];
  const allArtifacts = attempts.flatMap((att) => att.artifacts);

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
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium uppercase text-[var(--muted-foreground)]">
              {node.type} · {node.id}
            </span>
            {nodeRuntime && <StatusBadge status={nodeRuntime.status} />}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold">{node.label}</div>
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
              attempts.map((att) => (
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
              ))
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
