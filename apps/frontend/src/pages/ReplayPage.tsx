import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useParams } from 'react-router-dom';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { AgentInspector } from '../components/inspector/AgentInspector.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Slider } from '../components/ui/slider.tsx';
import { studioApi } from '../lib/api.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export function ReplayPage() {
  const { runId } = useParams<{ runId: string }>();
  const [versionDsl, setVersionDsl] = useState<WorkflowDSL | null>(null);
  const { loadReplay, seekReplay, snapshot, replayEvents, replayCursor } = useRuntimeStore();

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    (async () => {
      const [snapRes, eventsRes] = await Promise.all([
        studioApi.getRunSnapshot(runId),
        studioApi.getRunEvents(runId, 0),
      ]);
      if (cancelled) return;
      setVersionDsl(snapRes.dsl);
      loadReplay(runId, snapRes.run.workflowId, snapRes.run.workflowVersionId, eventsRes.events);
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, loadReplay]);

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
          <span className="font-mono font-semibold">回放 · {runId}</span>
          <Badge data-testid="run-status">{snapshot?.status ?? 'pending'}</Badge>
          <span>事件序号: {snapshot?.appliedSeq ?? 0}</span>
          <span>返工次数: {reworkCount}</span>
        </div>
        <span className="text-[11px] text-[var(--muted-foreground)]">
          历史回放仅基于事件快照重建，不会重新调用任何 Agent
        </span>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-hidden">
            {versionDsl ? (
              <WorkflowCanvas dsl={versionDsl} />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[var(--muted-foreground)]">
                正在加载历史执行版本...
              </div>
            )}
          </div>

          {replayEvents.length > 0 && (
            <div className="flex items-center gap-3 border-t border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-xs">
              <Button
                variant="outline"
                size="sm"
                onClick={() => seekReplay(replayCursor - 1)}
                disabled={replayCursor <= 0}
              >
                <ChevronLeft className="h-3.5 w-3.5" /> 上一步
              </Button>
              <span data-testid="replay-cursor-label" className="w-28 shrink-0 font-mono">
                {replayCursor} / {replayEvents.length}
              </span>
              <Slider
                data-testid="replay-slider"
                min={0}
                max={replayEvents.length}
                step={1}
                value={[replayCursor]}
                onValueChange={(vals) => {
                  if (vals[0] !== undefined) seekReplay(vals[0]);
                }}
                className="flex-1"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => seekReplay(replayCursor + 1)}
                disabled={replayCursor >= replayEvents.length}
              >
                下一步 <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>

        {versionDsl && <AgentInspector dsl={versionDsl} pendingHumanTasks={[]} />}
      </div>
    </div>
  );
}
