import { useQuery } from '@tanstack/react-query';
import { Bot, FileText, GitBranch, UserCheck } from 'lucide-react';
import type { HumanTaskDto, RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { HumanTaskForm } from '@/components/composite/HumanTaskForm';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { studioApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useRuntimeStore } from '@/stores/runtime-store';

export interface AgentReportCardProps {
  runId: string | null;
  fallbackContent?: string;
  isActiveRun: boolean;
  selectedNodeId: string | null;
  pendingHumanTasks?: HumanTaskDto[];
  onSelectNode: (nodeId: string, runId: string) => void;
  onSelectArtifact?: (nodeId: string, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

const REPORTABLE_TYPES = new Set(['agent', 'supervisor', 'human']);

function formatNodeOutput(output: Record<string, unknown> | undefined): string {
  if (!output) return '';
  if (typeof output.summary === 'string' && output.summary.trim()) return output.summary;
  if (typeof output.message === 'string' && output.message.trim()) return output.message;
  if (typeof output.feedback === 'string' && output.feedback.trim()) return output.feedback;
  const entries = Object.entries(output).slice(0, 4);
  if (entries.length === 0) return '';
  return entries
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' · ');
}

export function AgentReportCardView({
  runId,
  snapshot,
  dsl,
  fallbackContent,
  selectedNodeId,
  pendingHumanTasks = [],
  onSelectNode,
  onSelectArtifact,
  onOpenTopology,
  onResolveHumanTask,
}: {
  runId: string | null;
  snapshot: RunSnapshot | null;
  dsl: WorkflowDSL | null;
  fallbackContent?: string;
  selectedNodeId: string | null;
  pendingHumanTasks?: HumanTaskDto[];
  onSelectNode: (nodeId: string, runId: string) => void;
  onSelectArtifact?: (nodeId: string, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}) {
  if (!runId) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm text-[var(--foreground)]">
        {fallbackContent || '收到任务。'}
      </div>
    );
  }

  const reportableNodes = (dsl?.nodes ?? []).filter((n) => REPORTABLE_TYPES.has(n.type));
  const nodeEntries = reportableNodes.length > 0
    ? reportableNodes.map((n) => ({
        nodeId: n.id,
        label: n.label,
        type: n.type,
        runtime: snapshot?.nodes[n.id],
      }))
    : Object.entries(snapshot?.nodes ?? {})
        .filter(([id]) => id !== 'nd_start' && id !== 'nd_end')
        .map(([id, runtime]) => ({
          nodeId: id,
          label: id,
          type: 'agent',
          runtime,
        }));

  const runTasks = pendingHumanTasks.filter(
    (t) => t.runId === runId && t.status === 'pending',
  );

  return (
    <div
      data-testid={`agent-report-${runId}`}
      className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 text-sm shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[var(--primary)]" />
          <span className="font-medium text-[var(--foreground)]">多智能体协作汇报</span>
          <StatusBadge status={snapshot?.status ?? 'pending'} />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenTopology(runId)}
          className="h-7 gap-1.5 text-xs"
        >
          <GitBranch className="h-3.5 w-3.5" />
          执行拓扑
        </Button>
      </div>

      {nodeEntries.length === 0 ? (
        <div className="text-xs text-[var(--muted-foreground)]">
          正在初始化协作流程与 Agent 会话...
        </div>
      ) : (
        <div className="space-y-2">
          {nodeEntries.map(({ nodeId, label, type, runtime }) => {
            const latestAttempt = runtime?.attempts[runtime.attempts.length - 1];
            const streaming = latestAttempt?.streamingText?.trim();
            const outputText = formatNodeOutput(latestAttempt?.output);
            const nodeArtifacts = latestAttempt?.artifacts ?? [];
            const isSelected = selectedNodeId === nodeId;
            const status = runtime?.status ?? 'idle';

            return (
              <div
                key={nodeId}
                className={cn(
                  'rounded-md border px-3 py-2 transition-colors',
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--accent)]/40'
                    : 'border-[var(--border)] bg-[var(--background)]',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid={`report-node-${nodeId}`}
                    onClick={() => onSelectNode(nodeId, runId)}
                    className="flex min-w-0 items-center gap-2 text-left font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                  >
                    {type === 'human' ? (
                      <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
                    ) : (
                      <Bot className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    )}
                    <span className="truncate">{label}</span>
                  </button>
                  <StatusBadge status={status} />
                </div>

                {(streaming || outputText) && (
                  <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-xs text-[var(--muted-foreground)]">
                    {outputText || streaming}
                  </p>
                )}

                {nodeArtifacts.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {nodeArtifacts.map((art) => (
                      <Button
                        key={art.artifactId}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          (onSelectArtifact ?? onSelectNode)(nodeId, runId)
                        }
                        className="h-6 gap-1 px-2 text-xs"
                      >
                        <FileText className="h-3 w-3" />
                        {art.name}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {runTasks.length > 0 && onResolveHumanTask && (
        <div className="space-y-2 border-t border-[var(--border)] pt-3">
          {runTasks.map((task) => (
            <div
              key={task.taskId}
              className="rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-3"
            >
              <HumanTaskForm
                task={task}
                onResolve={onResolveHumanTask}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * 带 Agent 身份标识的流式任务汇报卡片：
 * - 当前活跃 Run 直接订阅 useRuntimeStore 实时快照
 * - 历史消息按需拉取只读快照，实现消息与执行拓扑/详情/产物的双向联动
 */
export function AgentReportCard({
  runId,
  fallbackContent,
  isActiveRun,
  selectedNodeId,
  pendingHumanTasks,
  onSelectNode,
  onSelectArtifact,
  onOpenTopology,
  onResolveHumanTask,
}: AgentReportCardProps) {
  const liveSnapshot = useRuntimeStore((s) => s.snapshot);
  const useLive = Boolean(isActiveRun && runId && liveSnapshot?.runId === runId);

  const historyQuery = useQuery({
    queryKey: ['run-snapshot', runId],
    queryFn: () => studioApi.getRunSnapshot(runId!),
    enabled: Boolean(runId && !useLive),
  });

  const snapshot = useLive ? liveSnapshot : (historyQuery.data?.snapshot ?? null);
  const dsl = historyQuery.data?.dsl ?? null;

  return (
    <AgentReportCardView
      runId={runId}
      snapshot={snapshot}
      dsl={dsl}
      fallbackContent={fallbackContent}
      selectedNodeId={selectedNodeId}
      pendingHumanTasks={pendingHumanTasks}
      onSelectNode={onSelectNode}
      onSelectArtifact={onSelectArtifact}
      onOpenTopology={onOpenTopology}
      onResolveHumanTask={onResolveHumanTask}
    />
  );
}
