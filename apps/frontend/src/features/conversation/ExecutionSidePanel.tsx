import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { WorkflowCanvas } from '@/components/graph/WorkflowCanvas';
import { Button } from '@/components/ui/button';
import { ExecutionInspector } from '@/components/workflow/ExecutionInspector';
import { useRunStream } from '@/hooks/useRunStream';
import { studioApi } from '@/lib/api';
import { useRuntimeStore } from '@/stores/runtime-store';

export interface ExecutionSidePanelProps {
  runId: string | null;
  onClose: () => void;
}

/**
 * 共享侧边执行拓扑与详情面板：
 * - 复用 useRunStream 进行 SSE 订阅与断线补偿
 * - 复用 WorkflowCanvas + ExecutionInspector 实现节点、产物与汇报消息的双向联动
 */
export function ExecutionSidePanel({ runId, onClose }: ExecutionSidePanelProps) {
  const queryClient = useQueryClient();
  const { dsl, connectionState, error, retry } = useRunStream(runId);
  const snapshot = useRuntimeStore((s) => s.snapshot);
  const setMode = useRuntimeStore((s) => s.setMode);
  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);

  const isTerminal =
    snapshot?.status === 'completed' ||
    snapshot?.status === 'failed' ||
    snapshot?.status === 'cancelled';

  useEffect(() => {
    setMode(isTerminal ? 'replay' : 'live');
  }, [isTerminal, setMode]);

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks', runId],
    queryFn: () => studioApi.listHumanTasks(runId!),
    enabled: Boolean(runId),
    refetchInterval: runId && !isTerminal ? 2500 : false,
  });

  async function handleResolveHumanTask(
    taskId: string,
    response: Record<string, unknown>,
  ) {
    await studioApi.resolveHumanTask(taskId, response);
    toast.success('人工确认已提交，流程已恢复');
    await queryClient.invalidateQueries({ queryKey: ['human-tasks', runId] });
  }

  return (
    <aside
      data-testid="execution-side-panel"
      className="flex min-h-0 flex-1 flex-col border-l border-[var(--border)] bg-[var(--background)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--foreground)]">实时执行拓扑</span>
          {snapshot && <StatusBadge status={snapshot.status} />}
          {connectionState === 'reconnecting' && (
            <span className="text-xs text-[var(--muted-foreground)]">重连中...</span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="关闭执行拓扑"
          className="h-7 w-7"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {!runId ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <EmptyState
            title="暂无执行记录"
            description="发送消息启动协作任务后，可在此实时查看 Agent 执行拓扑与产物。"
          />
        </div>
      ) : error ? (
        <div className="p-4">
          <ErrorState
            title="执行流加载失败"
            error={error}
            onRetry={retry}
          />
        </div>
      ) : !dsl ? (
        <div className="flex flex-1 items-center justify-center p-4 text-xs text-[var(--muted-foreground)]">
          正在加载流程拓扑与执行快照...
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <WorkflowCanvas dsl={dsl} />
          </div>
          {selectedNodeId && (
            <div className="max-h-[48%] min-h-[200px] overflow-y-auto border-t border-[var(--border)]">
              <ExecutionInspector
                dsl={dsl}
                runId={runId}
                pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
                onResolveHumanTask={handleResolveHumanTask}
                className="flex h-full w-full flex-col bg-[var(--card)]"
              />
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
