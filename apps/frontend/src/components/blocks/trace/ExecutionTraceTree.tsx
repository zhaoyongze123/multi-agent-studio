import type { WorkflowDSL } from '@studio/workflow-dsl';
import { Bot, CheckCircle2, Clock, FileText, GitBranch, Loader2, UserCheck, XCircle } from 'lucide-react';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { cn } from '@/lib/utils';
import { useRuntimeStore } from '@/stores/runtime-store';

interface ExecutionTraceTreeProps {
  dsl: WorkflowDSL;
}

function traceIcon(status: string, type: string) {
  if (status === 'running' || status === 'retrying') {
    return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--running)]" />;
  }
  if (status === 'succeeded') {
    return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />;
  }
  if (status === 'failed') {
    return <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--destructive)]" />;
  }
  if (status === 'waiting_human') {
    return <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />;
  }
  if (type === 'condition') {
    return <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
  if (type === 'agent' || type === 'supervisor') {
    return <Bot className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
  return <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />;
}

/**
 * 参考 shadcn/ui Trace 与 Langfuse：分层展示节点及执行轮次轨迹，点击联动选中节点与 Inspector。
 */
export function ExecutionTraceTree({ dsl }: ExecutionTraceTreeProps) {
  const nodesRuntime = useRuntimeStore((s) => s.snapshot?.nodes);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);

  return (
    <aside
      data-testid="execution-trace-tree"
      className="flex h-full flex-col overflow-hidden bg-[var(--card)]"
    >
      <div className="border-b border-[var(--border)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
        执行轨迹
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5 text-xs">
        {dsl.nodes.map((node) => {
          const rt = nodesRuntime?.[node.id];
          const status = rt?.status ?? 'pending';
          const attempts = rt?.attempts ?? [];
          const isSelected = selectedNodeId === node.id;

          return (
            <div key={node.id} className="space-y-1">
              <button
                type="button"
                onClick={() => setSelectedNodeId(node.id)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--muted)]/50',
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {traceIcon(status, node.type)}
                  <span className="truncate font-medium text-[var(--foreground)]">
                    {node.label}
                  </span>
                </div>
                {status !== 'pending' && <StatusBadge status={status} />}
              </button>

              {attempts.length > 0 && (
                <div className="ml-3 space-y-1 border-l border-[var(--border)] pl-2.5">
                  {attempts.map((att) => (
                    <button
                      key={att.attempt}
                      type="button"
                      onClick={() => setSelectedNodeId(node.id)}
                      className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-[11px] text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50"
                    >
                      <span>第 {att.attempt} 轮</span>
                      <span className="flex items-center gap-2 tabular-nums">
                        {att.artifacts.length > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            <FileText className="h-3 w-3" />
                            {att.artifacts.length}
                          </span>
                        )}
                        {att.durationMs !== undefined && (
                          <span>{(att.durationMs / 1000).toFixed(2)}s</span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
