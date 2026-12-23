import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { resolveAgentStatus } from '../adapters';
import { AGENT_STATUS_FILTERS, type AgentStatusFilter } from '../schema';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 生命周期状态筛选条：复用官方 ToggleGroup，按状态统计数量并切换过滤条件 */
export function AgentsStatusFilter() {
  const { agents, statusFilter, setStatusFilter } = useSandboxAgents();

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={2}
        aria-label="Agent 状态筛选"
        value={statusFilter}
        onValueChange={(value) => {
          if (value) setStatusFilter(value as AgentStatusFilter);
        }}
      >
        {AGENT_STATUS_FILTERS.map((opt) => {
          const count =
            opt.value === 'all'
              ? agents.length
              : agents.filter((a) => resolveAgentStatus(a) === opt.value).length;
          return (
            <ToggleGroupItem key={opt.value} value={opt.value}>
              {opt.label}
              <span className="ml-1 tabular-nums opacity-70">{count}</span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}
