import { Bot } from 'lucide-react';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import { AgentCard } from './AgentCard';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** Agent 卡片列表：统一承载错误重试、加载骨架、空状态与卡片网格 */
export function AgentsGrid() {
  const { agentsQuery, filtered } = useSandboxAgents();

  return (
    <>
      {agentsQuery.isError && (
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      )}

      {agentsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title="暂无匹配的 Sandbox Agent"
          description="点击「新建 Agent」配置品牌头像、模型、Markdown Skills 和授权工具。"
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((ag) => (
            <AgentCard key={ag.id} agent={ag} />
          ))}
        </div>
      )}
    </>
  );
}
