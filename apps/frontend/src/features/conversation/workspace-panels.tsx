import type {
  ArtifactRefDto,
  AttachmentRefDto,
  HumanTaskDto,
  RunSnapshot,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { CheckCircle2, Clock, FileText, GitBranch, ListChecks, Paperclip, XCircle } from 'lucide-react';
import { EmptyState } from '@/components/composite/EmptyState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export type CoreWorkspacePanelId = 'overview' | 'files' | 'runs';

export interface ConversationRunSummary {
  runId: string;
  workflowName: string;
  createdAt: string;
}

export interface WorkspacePanelDescriptor {
  id: CoreWorkspacePanelId;
  title: string;
  description: string;
}

export const CORE_WORKSPACE_PANELS: WorkspacePanelDescriptor[] = [
  { id: 'files', title: '产物与附件', description: '会话附件与运行生成产物预览' },
  { id: 'runs', title: '执行记录', description: '会话执行历史、节点明细与待审批任务' },
  { id: 'overview', title: '任务概览', description: '执行进度、用量统计与关键交付物' },
];

export function TaskOverviewPanel({
  runId,
  snapshot,
  humanTasks,
  artifacts,
  attachments,
  onSelectCoreTab,
  onOpenArtifact,
  onOpenAttachment,
}: {
  runId: string | null;
  snapshot: RunSnapshot | null;
  humanTasks: HumanTaskDto[];
  artifacts: ArtifactRefDto[];
  attachments: AttachmentRefDto[];
  onSelectCoreTab: (panelId: CoreWorkspacePanelId) => void;
  onOpenArtifact: (art: ArtifactRefDto) => void;
  onOpenAttachment: (att: AttachmentRefDto) => void;
}) {
  if (!runId && attachments.length === 0) {
    return (
      <div className="p-4">
        <EmptyState
          title="暂无运行概览"
          description="发起工作流协作或上传附件后，这里将汇总任务进度、待办审批与关键产物。"
        />
      </div>
    );
  }

  const nodes = Object.values(snapshot?.nodes ?? {});
  const succeededNodes = nodes.filter((n) => n.status === 'succeeded').length;
  const pendingHumans =
    snapshot?.status === 'waiting_human' ? humanTasks.filter((t) => t.status === 'pending') : [];

  return (
    <div data-testid="workspace-overview-panel" className="h-full space-y-4 overflow-y-auto p-4 text-xs">
      {runId && (
        <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
              {runId}
            </span>
            {snapshot ? (
              <StatusBadge status={snapshot.status} />
            ) : (
              <Badge variant="default">加载中</Badge>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-lg bg-[var(--muted)]/40 p-2">
              <div className="text-[10px] text-[var(--muted-foreground)]">节点进度</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)]">
                {succeededNodes}/{nodes.length}
              </div>
            </div>
            <div className="rounded-lg bg-[var(--muted)]/40 p-2">
              <div className="text-[10px] text-[var(--muted-foreground)]">待人工审批</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)]">
                {pendingHumans.length}
              </div>
            </div>
            <div className="rounded-lg bg-[var(--muted)]/40 p-2">
              <div className="text-[10px] text-[var(--muted-foreground)]">产物数量</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)]">
                {artifacts.length}
              </div>
            </div>
          </div>
          {snapshot?.usage && snapshot.usage.invocationsWithUsage > 0 && (
            <div className="flex items-center justify-between border-t border-[var(--border)] pt-2 text-[11px] text-[var(--muted-foreground)]">
              <span>累计 Token 用量</span>
              <span className="font-mono text-[var(--foreground)]">
                {snapshot.usage.totalTokens.toLocaleString()}
                {snapshot.usage.credits > 0 ? ` · ${snapshot.usage.credits} credits` : ''}
              </span>
            </div>
          )}
        </div>
      )}

      {pendingHumans.length > 0 && (
        <div className="space-y-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--foreground)]">
              待处理人工审批 ({pendingHumans.length})
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onSelectCoreTab('runs')}
              className="h-6 px-2 text-[11px]"
            >
              去处理
            </Button>
          </div>
          {pendingHumans.map((task) => (
            <div key={task.taskId} className="rounded bg-[var(--background)]/80 px-2.5 py-1.5">
              <div className="font-medium text-[var(--foreground)]">{task.nodeLabel}</div>
              <div className="line-clamp-2 text-[11px] text-[var(--muted-foreground)]">
                {task.prompt}
              </div>
            </div>
          ))}
        </div>
      )}

      {artifacts.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--muted-foreground)]">
            <span>关键交付产物</span>
            <button
              type="button"
              onClick={() => onSelectCoreTab('files')}
              className="hover:text-[var(--foreground)]"
            >
              查看全部
            </button>
          </div>
          <div className="space-y-1">
            {artifacts.slice(0, 4).map((art) => (
              <button
                key={art.artifactId}
                type="button"
                onClick={() => onOpenArtifact(art)}
                className="interactive-surface flex w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-left hover:border-[var(--primary)]/40"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
                  <span className="truncate font-medium text-[var(--foreground)]">{art.name}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)]">
                  v{art.version}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--muted-foreground)]">会话附件</div>
          <div className="space-y-1">
            {attachments.slice(0, 4).map((att) => (
              <button
                key={att.id}
                type="button"
                onClick={() => onOpenAttachment(att)}
                className="interactive-surface flex w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-left hover:border-[var(--primary)]/40"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
                  <span className="truncate font-medium text-[var(--foreground)]">{att.name}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)]">
                  {att.sizeBytes} B
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function resolveBusinessNodeLabel(
  nodeId: string,
  dsl?: WorkflowDSL | null,
  snapshot?: RunSnapshot | null,
): string {
  const dslNode = dsl?.nodes?.find((n) => n.id === nodeId);
  if (dslNode?.label?.trim()) {
    return dslNode.label.trim();
  }
  const snapNode = snapshot?.nodes?.[nodeId] as { label?: string } | undefined;
  if (snapNode?.label?.trim()) {
    return snapNode.label.trim();
  }
  return nodeId;
}

export function RunRecordsPanel({
  runId,
  snapshot,
  dsl,
  conversationRuns = [],
  humanTasks,
  onResolveHumanTask,
  onInspectNode,
  onOpenTopology,
}: {
  runId: string | null;
  snapshot: RunSnapshot | null;
  dsl?: WorkflowDSL | null;
  conversationRuns?: ConversationRunSummary[];
  humanTasks: HumanTaskDto[];
  onResolveHumanTask: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  onInspectNode: (nodeId: string, targetRunId: string, label?: string, attempt?: number) => void;
  onOpenTopology?: (targetRunId: string, title?: string) => void;
}) {
  if ((!runId || !snapshot) && conversationRuns.length === 0) {
    return (
      <div className="p-4">
        <EmptyState
          title="暂无执行记录"
          description="启动协作流程后，这里将按执行记录展示拓扑入口、节点明细与人工审批操作。"
        />
      </div>
    );
  }

  const pendingHumans =
    snapshot?.status === 'waiting_human' ? humanTasks.filter((t) => t.status === 'pending') : [];
  const nodes = Object.values(snapshot?.nodes ?? {});

  return (
    <div data-testid="workspace-runs-panel" className="h-full space-y-4 overflow-y-auto p-4 text-xs">
      {conversationRuns.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 font-medium text-[var(--muted-foreground)]">
            <GitBranch className="h-3.5 w-3.5" />
            <span>会话执行历史 ({conversationRuns.length})</span>
          </div>
          <div className="space-y-1.5">
            {conversationRuns.map((item, idx) => (
              <div
                key={item.runId}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-[var(--foreground)]">
                    {item.workflowName} #{idx + 1}
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {new Date(item.createdAt).toLocaleTimeString('zh-CN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {item.runId === runId ? ' · 当前检视' : ''}
                  </div>
                </div>
                {onOpenTopology && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid={`run-history-open-topology-${item.runId}`}
                    onClick={() => onOpenTopology(item.runId, item.workflowName)}
                    className="h-7 shrink-0 gap-1 px-2 text-xs"
                  >
                    <GitBranch className="h-3 w-3" />
                    查看拓扑
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {pendingHumans.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
            <Clock className="h-3.5 w-3.5 text-[var(--warning)]" />
            <span>待审批任务 ({pendingHumans.length})</span>
          </div>
          {pendingHumans.map((task) => (
            <div
              key={task.taskId}
              className="space-y-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3"
            >
              <div className="font-medium text-[var(--foreground)]">{task.nodeLabel}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">{task.prompt}</div>
              <div className="flex items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void onResolveHumanTask(task.taskId, { approved: true })}
                  className="h-7 gap-1 px-2.5 text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  批准通过
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void onResolveHumanTask(task.taskId, { approved: false })}
                  className="h-7 gap-1 px-2.5 text-xs"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  驳回
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 font-medium text-[var(--muted-foreground)]">
          <ListChecks className="h-3.5 w-3.5" />
          <span>节点执行明细 ({nodes.length})</span>
        </div>
        {nodes.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border)] p-4 text-center text-[var(--muted-foreground)]">
            暂无节点执行记录
          </div>
        ) : (
          <div className="space-y-1.5">
            {nodes.map((node) => {
              const lastAttempt = node.attempts[node.attempts.length - 1];
              const nodeLabel = resolveBusinessNodeLabel(node.nodeId, dsl, snapshot);
              return (
                <button
                  key={node.nodeId}
                  type="button"
                  onClick={() =>
                    runId && onInspectNode(node.nodeId, runId, nodeLabel, node.currentAttempt || 1)
                  }
                  className="interactive-surface flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-left hover:border-[var(--primary)]/40"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--foreground)]">
                      {nodeLabel}
                    </div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      第 {node.currentAttempt || 1} 轮
                      {typeof lastAttempt?.durationMs === 'number'
                        ? ` · ${lastAttempt.durationMs} ms`
                        : ''}
                    </div>
                  </div>
                  <StatusBadge status={node.status} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function renderCorePanelIcon(kind: CoreWorkspacePanelId) {
  switch (kind) {
    case 'files':
      return <FileText className="h-3.5 w-3.5" />;
    case 'overview':
      return <ListChecks className="h-3.5 w-3.5" />;
    case 'runs':
      return <Clock className="h-3.5 w-3.5" />;
  }
}
