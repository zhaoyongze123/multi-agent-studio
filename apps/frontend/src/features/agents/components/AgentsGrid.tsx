import { Bot } from 'lucide-react';
import type { AgentItem } from '@/lib/api';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { getAgentSourceLabel } from '../provider-boundary';

interface AgentsGridProps {
  agents: AgentItem[];
  isLoading: boolean;
  provider: 'workbench' | 'sandbox';
  onSelect: (agent: AgentItem) => void;
}

/** Agent 目录网格：加载骨架、空状态与 Agent 卡片列表 */
export function AgentsGrid({ agents, isLoading, provider, onSelect }: AgentsGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Bot aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>
            {provider === 'workbench' ? 'Workbench 暂未返回可用 Agent' : '未找到匹配的 Agent'}
          </EmptyTitle>
          <EmptyDescription>
            {provider === 'workbench'
              ? '当前为正式 Workbench 模式，Agent 目录仅从 Workbench 平台只读发现，不会自动回退到测试环境。'
              : '可在 Native Agent 管理中创建或发布 Agent 后刷新查看。'}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {agents.map((ag) => (
        <Card
          key={ag.agentId}
          data-testid={`agent-card-${ag.agentId}`}
          className="cursor-pointer transition-colors hover:border-primary/50"
          onClick={() => onSelect(ag)}
        >
          <CardHeader>
            <CardTitle className="flex items-start justify-between gap-2 text-sm">
              <div className="flex min-w-0 items-center gap-2.5">
                <ResourceAvatar
                  avatar={ag.avatar}
                  name={ag.name}
                  fallbackIcon="sparkles"
                  size="md"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-semibold">{ag.name}</span>
                    {ag.version ? (
                      <span className="font-mono text-xs font-normal text-muted-foreground">
                        v{ag.version}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 truncate text-xs font-normal text-muted-foreground">
                    {ag.category ? `${ag.category} · ` : ''}
                    <span className="font-mono">{ag.agentId}</span>
                  </div>
                </div>
              </div>
              <StatusBadge
                status="connected"
                label={getAgentSourceLabel(ag.source)}
                className="shrink-0"
              />
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5 text-xs">
            <p className="line-clamp-2 leading-relaxed text-muted-foreground">
              {ag.summary || ag.description}
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              {ag.model && (
                <span className="font-mono font-medium text-foreground">{ag.model}</span>
              )}
              {(ag.capabilities ?? []).length > 0 && (
                <span className="truncate">{ag.capabilities.slice(0, 3).join(' · ')}</span>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
