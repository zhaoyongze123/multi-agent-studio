import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Bot, Play, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/composite/EmptyState.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { FormDrawer } from '../components/composite/FormDrawer.tsx';
import { ResourceAvatar } from '../components/composite/ResourceAvatar.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { useProviderCapabilities } from '../hooks/useProviderCapabilities.ts';
import { studioApi, type AgentItem } from '../lib/api.ts';

/**
 * Studio 只读 Agent 目录：
 * 展示当前激活 Provider（Workbench 或 Agent Sandbox）发现的所有可用 Agent，
 * 供应用管理（选择主 Agent）与工作流编排（选择专业 Agent）引用。
 */
export function AgentsPage() {
  const [keyword, setKeyword] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<AgentItem | null>(null);
  const { sandboxEnabled, provider } = useProviderCapabilities();

  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });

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
    <ContentLayout
      title="Agent 目录"
      badge={
        <Badge variant="info">
          {provider === 'sandbox' ? '发现来源：Agent Sandbox' : '发现来源：Workbench'}
        </Badge>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索 Agent 名称、分类或能力..."
              className="pl-8"
            />
          </div>
          {sandboxEnabled && (
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link to="/sandbox/agents" data-testid="go-sandbox-agents-btn">
                在 Agent Sandbox 中管理
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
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
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title={provider === 'workbench' ? 'Workbench 暂未返回可用 Agent' : '未找到匹配的 Agent'}
          description={
            provider === 'workbench'
              ? '当前为正式 Workbench 模式，Agent 目录仅从 Workbench 平台只读发现，不会自动回退到测试环境。'
              : '可在 Agent Sandbox 中创建或发布 Agent 后刷新查看。'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {filtered.map((ag) => (
            <Card
              key={ag.agentId}
              data-testid={`agent-card-${ag.agentId}`}
              className="cursor-pointer transition-colors hover:border-[var(--primary)]/50"
              onClick={() => setSelectedAgent(ag)}
            >
              <CardHeader className="pb-2">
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
                          <span className="font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
                            v{ag.version}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--muted-foreground)]">
                        {ag.category ? `${ag.category} · ` : ''}
                        <span className="font-mono">{ag.agentId}</span>
                      </div>
                    </div>
                  </div>
                  <StatusBadge status="connected" label={ag.source} className="shrink-0" />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <p className="line-clamp-2 leading-relaxed text-[var(--muted-foreground)]">
                  {ag.summary || ag.description}
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                  {ag.model && (
                    <span className="font-mono font-medium text-[var(--foreground)]">
                      {ag.model}
                    </span>
                  )}
                  {(ag.capabilities ?? []).length > 0 && (
                    <span className="truncate">{ag.capabilities.slice(0, 3).join(' · ')}</span>
                  )}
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
            <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3">
              <ResourceAvatar
                avatar={selectedAgent.avatar}
                name={selectedAgent.name}
                fallbackIcon="sparkles"
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--foreground)]">
                    {selectedAgent.name}
                  </span>
                  {selectedAgent.version && (
                    <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      v{selectedAgent.version}
                    </span>
                  )}
                  <StatusBadge status="connected" label={selectedAgent.source} />
                </div>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {selectedAgent.summary || selectedAgent.description}
                </p>
              </div>
            </div>

            {selectedAgent.category && (
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted-foreground)]">业务分类</span>
                <span className="font-medium text-[var(--foreground)]">
                  {selectedAgent.category}
                </span>
              </div>
            )}

            <div>
              <div className="mb-1 font-medium">能力描述</div>
              <p className="leading-relaxed text-[var(--muted-foreground)]">
                {selectedAgent.description}
              </p>
            </div>

            <div>
              <div className="mb-1.5 font-medium">声明能力 / Capabilities</div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedAgent.capabilities ?? []).map((cap) => (
                  <Badge key={cap}>{cap}</Badge>
                ))}
              </div>
            </div>

            {selectedAgent.model && (
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted-foreground)]">接入模型</span>
                <Badge variant="primary">{selectedAgent.model}</Badge>
              </div>
            )}

            {selectedAgent.systemPrompt && (
              <div>
                <div className="mb-1.5 font-medium">系统提示词（只读快照）</div>
                <div className="whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-relaxed text-[var(--foreground)]">
                  {selectedAgent.systemPrompt}
                </div>
              </div>
            )}

            {sandboxEnabled && (
              <div className="flex items-center gap-2 pt-2">
                <Button asChild size="sm" variant="outline" className="gap-1.5">
                  <Link
                    to={`/sandbox/playground?agentId=${encodeURIComponent(selectedAgent.agentId)}`}
                  >
                    <Play className="h-3.5 w-3.5" />
                    在 Playground 调试
                  </Link>
                </Button>
                <Button asChild size="sm" variant="ghost" className="gap-1.5">
                  <Link to="/sandbox/agents">前往 Sandbox 配置</Link>
                </Button>
              </div>
            )}

            <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-[11px] text-[var(--muted-foreground)]">
              Studio 仅负责只读发现与业务编排引用；Agent 的品牌头像、生命周期、模型、Skills 与工具授权统一由当前 Provider（正式环境 Workbench / 测试环境 Agent Sandbox）托管。
            </div>
          </div>
        )}
      </FormDrawer>
    </ContentLayout>
  );
}
