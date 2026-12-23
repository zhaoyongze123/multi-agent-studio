import { History } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { AdminBackButton } from '@/applications/admin/components/AdminBackButton';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import type { RunUsageSummary } from '@studio/contracts';
import type { StreamConnectionState } from '@/hooks/useRunStream';
import type { RunMetricsVM } from '@/features/runtime/view-models';
import { RunUsageBadge } from './RunUsageBadge';

interface LiveExecutionToolbarProps {
  runId: string | undefined;
  metrics: RunMetricsVM;
  connectionState: StreamConnectionState;
  usage: RunUsageSummary | undefined;
}

/** 实时监控工作区顶部摘要条：运行状态、连接状态、事件与用量概览 */
export function LiveExecutionToolbar({
  runId,
  metrics,
  connectionState,
  usage,
}: LiveExecutionToolbarProps) {
  return (
    <div
      data-testid="run-summary-bar"
      className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs sm:px-4"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
        <AdminBackButton />
        <span className="max-w-[180px] truncate font-mono font-semibold sm:max-w-none">
          {runId}
        </span>
        <StatusBadge data-testid="run-status" status={metrics.status} />
        <StatusBadge status={connectionState} />
        <span className="hidden sm:inline">事件序号: {metrics.appliedSeq}</span>
        <span className="hidden md:inline">返工次数: {metrics.reworkCount}</span>
        <span className="hidden md:inline">产物: {metrics.artifactCount} 份</span>
        <RunUsageBadge usage={usage} />
      </div>

      {runId && (
        <Button asChild variant="outline" size="sm" className="h-8 shrink-0 text-xs">
          <Link to="/replay/$runId" params={{ runId }}>
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">打开历史回放</span>
            <span className="sm:hidden">回放</span>
          </Link>
        </Button>
      )}
    </div>
  );
}
