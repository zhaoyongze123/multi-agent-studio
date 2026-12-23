import { useState } from 'react';
import type { AgentItem } from '@/lib/api';
import { ErrorState } from '@/components/composite/ErrorState';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities';
import { SandboxAgentsProvider } from '@/features/sandbox/agents/components/SandboxAgentsProvider';
import { SandboxAgentsFrame } from '@/features/sandbox/agents/index.tsx';
import { AgentDetailDrawer } from './components/AgentDetailDrawer';
import { AgentsGrid } from './components/AgentsGrid';
import { AgentsToolbar } from './components/AgentsToolbar';
import { getAgentSourceLabel } from './provider-boundary';
import { useAgentsQuery } from './queries';

/**
 * 统一「Agent 管理」入口（Single Entry Point / Resource-centric / Capability-driven）：
 * - Native 模式：可编辑管理 Native Agent，并只读发现外部 Provider 接入的 Agent；
 * - External（Workbench）模式：按真实 Provider 能力只读展示已发现 Agent，不展示新建/编辑等无效操作。
 */
export function AgentsPage() {
  const { sandboxEnabled, provider } = useProviderCapabilities();

  if (sandboxEnabled) {
    return (
      <SandboxAgentsProvider>
        <SandboxAgentsFrame>
          <ExternalAgentsSection mode="native" />
        </SandboxAgentsFrame>
      </SandboxAgentsProvider>
    );
  }

  return <ExternalAgentsPage provider={provider} />;
}

function filterAgents(agents: AgentItem[], keyword: string): AgentItem[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return agents;
  return agents.filter(
    (ag) =>
      ag.name.toLowerCase().includes(q) ||
      ag.agentId.toLowerCase().includes(q) ||
      (ag.summary ?? '').toLowerCase().includes(q) ||
      ag.description.toLowerCase().includes(q) ||
      (ag.category ?? '').toLowerCase().includes(q),
  );
}

/** Native 模式下的外部接入 Agent 只读区块：无外部 Agent 时整体隐藏，不展示空壳占位 */
function ExternalAgentsSection({ mode }: { mode: 'native' | 'workbench' }) {
  const [selectedAgent, setSelectedAgent] = useState<AgentItem | null>(null);
  const agentsQuery = useAgentsQuery();
  const all = agentsQuery.data?.agents ?? [];
  const external = all.filter((ag) => ag.source !== 'native');

  if (mode === 'native' && !agentsQuery.isLoading && external.length === 0) {
    return null;
  }

  return (
    <section aria-label="外部接入 Agent" className="flex flex-col gap-3 pt-2">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-sm font-semibold">外部接入 Agent</h2>
        <span className="text-xs text-muted-foreground">
          由外部 Provider 托管，可查看详情并参与工作流，编辑权限取决于 Provider 能力
        </span>
      </div>
      {agentsQuery.isError && (
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      )}
      <AgentsGrid
        agents={external}
        isLoading={agentsQuery.isLoading}
        provider="workbench"
        onSelect={setSelectedAgent}
      />
      <AgentDetailDrawer
        agent={selectedAgent}
        sandboxEnabled={false}
        onClose={() => setSelectedAgent(null)}
      />
    </section>
  );
}

/** External（Workbench）模式：只读发现当前 Provider 返回的可用 Agent */
function ExternalAgentsPage({ provider }: { provider: 'sandbox' | 'workbench' }) {
  const [keyword, setKeyword] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<AgentItem | null>(null);
  const agentsQuery = useAgentsQuery();
  const filtered = filterAgents(agentsQuery.data?.agents ?? [], keyword);

  return (
    <AdminPageFrame
      title="Agent 管理"
      badge={
        <Badge variant="info">
          {provider === 'sandbox' ? '发现来源：Native 运行模式' : 'Workbench 外部接入（只读）'}
        </Badge>
      }
      actions={<AgentsToolbar keyword={keyword} onKeywordChange={setKeyword} />}
    >
      {agentsQuery.isError && (
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      )}

      <AgentsGrid
        agents={filtered}
        isLoading={agentsQuery.isLoading}
        provider={provider}
        onSelect={setSelectedAgent}
      />

      <AgentDetailDrawer
        agent={selectedAgent}
        sandboxEnabled={false}
        onClose={() => setSelectedAgent(null)}
      />
    </AdminPageFrame>
  );
}

export { getAgentSourceLabel };
