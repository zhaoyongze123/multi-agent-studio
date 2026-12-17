import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { ExecutionEvent } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { AgentInspector } from '../components/inspector/AgentInspector.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { studioApi } from '../lib/api.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export function LiveExecutionPage() {
  const { runId } = useParams<{ runId: string }>();
  const queryClient = useQueryClient();
  const [versionDsl, setVersionDsl] = useState<WorkflowDSL | null>(null);
  const { setMode, setSnapshot, applyLiveEvent, snapshot } = useRuntimeStore();

  useEffect(() => {
    setMode('live');
  }, [setMode]);

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: studioApi.listHumanTasks,
    refetchInterval: 2000,
  });

  useEffect(() => {
    if (!runId) return;
    let source: EventSource | null = null;
    let cancelled = false;

    (async () => {
      const snapRes = await studioApi.getRunSnapshot(runId);
      if (cancelled) return;
      setVersionDsl(snapRes.dsl);
      setSnapshot(snapRes.snapshot);

      const afterSeq = snapRes.snapshot?.appliedSeq ?? 0;
      source = new EventSource(`/api/runs/${runId}/events?afterSeq=${afterSeq}`);
      source.onmessage = (msg) => {
        try {
          const ev = JSON.parse(msg.data) as ExecutionEvent;
          applyLiveEvent(ev);
          if (ev.type === 'human.waiting' || ev.type === 'workflow.completed' || ev.type === 'workflow.failed') {
            queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
            queryClient.invalidateQueries({ queryKey: ['runs'] });
          }
        } catch {
          // ignore
        }
      };
    })();

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [runId, applyLiveEvent, queryClient, setSnapshot]);

  const reworkEdgeIds = (versionDsl?.edges ?? []).filter((e) => e.isRework).map((e) => e.id);
  const reworkCount = reworkEdgeIds.reduce(
    (sum, id) => sum + (snapshot?.edges[id]?.traversedCount ?? 0),
    0,
  );

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div
        data-testid="run-summary-bar"
        className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4 text-xs"
      >
        <div className="flex items-center gap-5">
          <span className="font-mono font-semibold">{runId}</span>
          <span>
            状态:{' '}
            <Badge
              data-testid="run-status"
              variant={
                snapshot?.status === 'completed'
                  ? 'success'
                  : snapshot?.status === 'waiting_human'
                    ? 'warning'
                    : snapshot?.status === 'failed'
                      ? 'danger'
                      : 'info'
              }
            >
              {snapshot?.status ?? 'loading'}
            </Badge>
          </span>
          <span>事件序号: {snapshot?.appliedSeq ?? 0}</span>
          <span>返工次数: {reworkCount}</span>
          <span>产物: {snapshot?.artifacts.length ?? 0} 份</span>
        </div>

        {runId && (
          <Button asChild variant="outline" size="sm">
            <Link to={`/replay/${runId}`}>
              <History className="h-3.5 w-3.5" /> 打开历史回放
            </Link>
          </Button>
        )}
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-hidden">
          {versionDsl ? (
            <WorkflowCanvas dsl={versionDsl} />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-[var(--muted-foreground)]">
              正在加载执行版本快照...
            </div>
          )}
        </div>

        {versionDsl && (
          <AgentInspector
            dsl={versionDsl}
            pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
            onResolveHumanTask={async (taskId, response) => {
              await studioApi.resolveHumanTask(taskId, response);
              queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
            }}
          />
        )}
      </div>
    </div>
  );
}
