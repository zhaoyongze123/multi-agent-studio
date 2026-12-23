import type { RunUsageSummary } from '@studio/contracts';
import { AdminBackButton } from '@/applications/admin/components/AdminBackButton';
import { StatusBadge } from '@/components/composite/StatusBadge';
import type { RunMetricsVM } from '@/features/runtime/view-models';
import { RunUsageBadge } from './RunUsageBadge';

interface ReplayToolbarProps {
  runId: string | undefined;
  metrics: RunMetricsVM;
  usage: RunUsageSummary | undefined;
}

/** 历史回放工作区顶部摘要条：回放游标快照的状态与用量概览 */
export function ReplayToolbar({ runId, metrics, usage }: ReplayToolbarProps) {
  return (
    <div
      data-testid="run-summary-bar"
      className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs sm:px-4"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-5">
        <AdminBackButton />
        <span className="max-w-[180px] truncate font-mono font-semibold sm:max-w-none">
          回放 · {runId}
        </span>
        <StatusBadge data-testid="run-status" status={metrics.status} />
        <span className="hidden sm:inline">事件序号: {metrics.appliedSeq}</span>
        <span className="hidden md:inline">返工次数: {metrics.reworkCount}</span>
        <RunUsageBadge usage={usage} />
      </div>
      <span className="hidden text-[11px] text-[var(--muted-foreground)] lg:inline">
        历史回放仅基于事件快照重建，不会重新调用任何 Agent
      </span>
    </div>
  );
}
