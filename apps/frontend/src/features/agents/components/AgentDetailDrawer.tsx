import { Play } from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import type { AgentItem } from '@/lib/api';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getAgentSourceLabel } from '../provider-boundary';

interface AgentDetailDrawerProps {
  agent: AgentItem | null;
  sandboxEnabled: boolean;
  onClose: () => void;
}

/** Agent 详情抽屉：只读展示元信息、能力声明、系统提示词快照与 Sandbox 调试入口 */
export function AgentDetailDrawer({ agent, sandboxEnabled, onClose }: AgentDetailDrawerProps) {
  return (
    <FormDrawer
      open={Boolean(agent)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={agent?.name ?? ''}
      subtitle={agent ? `Agent ID: ${agent.agentId}` : undefined}
    >
      {agent && (
        <div className="space-y-4 text-xs">
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3">
            <ResourceAvatar
              avatar={agent.avatar}
              name={agent.name}
              fallbackIcon="sparkles"
              size="lg"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[var(--foreground)]">{agent.name}</span>
                {agent.version && (
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    v{agent.version}
                  </span>
                )}
                <StatusBadge status="connected" label={getAgentSourceLabel(agent.source)} />
              </div>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                {agent.summary || agent.description}
              </p>
            </div>
          </div>

          {agent.category && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted-foreground)]">业务分类</span>
              <span className="font-medium text-[var(--foreground)]">{agent.category}</span>
            </div>
          )}

          <div>
            <div className="mb-1 font-medium">能力描述</div>
            <p className="leading-relaxed text-[var(--muted-foreground)]">{agent.description}</p>
          </div>

          <div>
            <div className="mb-1.5 font-medium">声明能力 / Capabilities</div>
            <div className="flex flex-wrap gap-1.5">
              {(agent.capabilities ?? []).map((cap) => (
                <Badge key={cap}>{cap}</Badge>
              ))}
            </div>
          </div>

          {agent.model && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted-foreground)]">接入模型</span>
              <Badge variant="primary">{agent.model}</Badge>
            </div>
          )}

          {agent.systemPrompt && (
            <div>
              <div className="mb-1.5 font-medium">系统提示词（只读快照）</div>
              <div className="whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-relaxed text-[var(--foreground)]">
                {agent.systemPrompt}
              </div>
            </div>
          )}

          {sandboxEnabled && (
            <div className="flex items-center gap-2 pt-2">
              <Button asChild size="sm" variant="outline" className="gap-1.5">
                <Link to={`/sandbox/playground?agentId=${encodeURIComponent(agent.agentId)}`}>
                  <Play className="h-3.5 w-3.5" />在 Playground 调试
                </Link>
              </Button>
              <Button asChild size="sm" variant="ghost" className="gap-1.5">
                <Link to="/sandbox/agents">前往 Sandbox 配置</Link>
              </Button>
            </div>
          )}

          <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-[11px] text-[var(--muted-foreground)]">
            Studio 仅负责只读发现与业务编排引用；Agent 的品牌头像、生命周期、模型、Skills
            与工具授权统一由当前 Provider（正式环境 Workbench / 测试环境 Agent Sandbox）托管。
          </div>
        </div>
      )}
    </FormDrawer>
  );
}
