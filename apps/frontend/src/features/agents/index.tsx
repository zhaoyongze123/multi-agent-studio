import { useState } from 'react';
import type { AgentItem } from '@/lib/api';
import { ErrorState } from '@/components/composite/ErrorState';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities';
import { AgentDetailDrawer } from './components/AgentDetailDrawer';
import { AgentsGrid } from './components/AgentsGrid';
import { AgentsToolbar } from './components/AgentsToolbar';
import { useAgentsQuery } from './queries';

/**
 * Studio 只读 Agent 目录：
 * 展示当前激活 Provider（Workbench 外部接入模式或 Native 运行模式）发现的所有可用 Agent，
 * 供应用管理（选择主 Agent）与工作流编排（选择专业 Agent）引用。
 */
export function AgentsPage() {
  const [keyword, setKeyword] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<AgentItem | null>(null);
  const { sandboxEnabled, provider } = useProviderCapabilities();

  const agentsQuery = useAgentsQuery();

  const filtered = (agentsQuery.data?.agents ?? []).filter((ag) => {
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      ag.name.toLowerCase().includes(q) ||
      ag.agentId.toLowerCase().includes(q) ||
      (ag.summary ?? '').toLowerCase().includes(q) ||
      ag.description.toLowerCase().includes(q) ||
      (ag.category ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <AdminPageFrame
      title="Agent 目录"
      badge={
        <Badge variant="info">
          {provider === 'sandbox' ? '发现来源：Native 运行模式' : '发现来源：Workbench 外部接入模式'}
        </Badge>
      }
      actions={
        <AgentsToolbar
          keyword={keyword}
          onKeywordChange={setKeyword}
          sandboxEnabled={sandboxEnabled}
        />
      }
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
        sandboxEnabled={sandboxEnabled}
        onClose={() => setSelectedAgent(null)}
      />
    </AdminPageFrame>
  );
}
