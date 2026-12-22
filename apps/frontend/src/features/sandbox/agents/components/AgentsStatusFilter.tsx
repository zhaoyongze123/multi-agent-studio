import { cn } from '@/lib/utils';
import { resolveAgentStatus } from '../adapters';
import { AGENT_STATUS_FILTERS } from '../schema';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 生命周期状态筛选条：按状态统计数量并切换过滤条件 */
export function AgentsStatusFilter() {
  const { agents, statusFilter, setStatusFilter } = useSandboxAgents();

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div
        role="tablist"
        aria-label="Agent 状态筛选"
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-0.5"
      >
        {AGENT_STATUS_FILTERS.map((opt) => {
          const count =
            opt.value === 'all'
              ? agents.length
              : agents.filter((a) => resolveAgentStatus(a) === opt.value).length;
          const active = statusFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(opt.value)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                active
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
              )}
            >
              {opt.label}
              <span className="ml-1 tabular-nums opacity-70">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
