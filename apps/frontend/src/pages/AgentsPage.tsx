import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, Search } from 'lucide-react';
import { EmptyState } from '../components/composite/EmptyState.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { FormDrawer } from '../components/composite/FormDrawer.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { studioApi, type AgentItem } from '../lib/api.ts';

export function AgentsPage() {
  const [keyword, setKeyword] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<AgentItem | null>(null);
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });

  const filtered = (agentsQuery.data?.agents ?? []).filter((ag) => {
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      ag.name.toLowerCase().includes(q) ||
      ag.agentId.toLowerCase().includes(q) ||
      ag.description.toLowerCase().includes(q)
    );
  });

  return (
    <ContentLayout
      title="Agent 资源库"
      actions={
        <div className="relative w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索 Agent 名称或能力..."
            className="pl-8"
          />
        </div>
      }
    >
      {agentsQuery.isError && (
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      )}

      {agentsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Bot className="h-6 w-6" />} title="未找到匹配的 Agent" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {filtered.map((ag) => (
            <Card
              key={ag.agentId}
              data-testid={`agent-card-${ag.agentId}`}
              className="cursor-pointer transition-colors hover:border-[var(--primary)]/50"
              onClick={() => setSelectedAgent(ag)}
            >
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>{ag.name}</span>
                  <StatusBadge status="connected" label={ag.source} />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {ag.agentId}
                </div>
                <p className="text-[var(--muted-foreground)]">{ag.description}</p>
                <div className="flex flex-wrap gap-1">
                  {(ag.capabilities ?? []).map((cap) => (
                    <Badge key={cap}>{cap}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FormDrawer
        open={Boolean(selectedAgent)}
        onOpenChange={(open) => {
          if (!open) setSelectedAgent(null);
        }}
        title={selectedAgent?.name ?? ''}
        subtitle={selectedAgent ? `Agent ID: ${selectedAgent.agentId}` : undefined}
      >
        {selectedAgent && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted-foreground)]">来源适配器</span>
              <StatusBadge status="connected" label={selectedAgent.source} />
            </div>
            <div>
              <div className="mb-1 font-medium">能力描述</div>
              <p className="text-[var(--muted-foreground)]">{selectedAgent.description}</p>
            </div>
            <div>
              <div className="mb-1.5 font-medium">声明技能 / Capabilities</div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedAgent.capabilities ?? []).map((cap) => (
                  <Badge key={cap}>{cap}</Badge>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-[11px] text-[var(--muted-foreground)]">
              模型、System Prompt 与 Tools 由 Workbench / 远端 Agent 服务统一托管，Studio 仅在编排节点中注入任务交接指令。
            </div>
          </div>
        )}
      </FormDrawer>
    </ContentLayout>
  );
}
