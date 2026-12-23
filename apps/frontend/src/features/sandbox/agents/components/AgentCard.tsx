import { Cpu, Pencil, Play, Trash2 } from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import type { SandboxAgentConfigDto } from '../../api';
import { getAssetKindLabel, isSystemAsset } from '../../asset-kind';
import { resolveAgentStatus } from '../adapters';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** Agent 配置卡片：展示身份、模型/Skills/Tools 摘要与配置、生命周期操作 */
export function AgentCard({ agent }: { agent: SandboxAgentConfigDto }) {
  const { modelMap, lifecycleBusy, openEdit, handleLifecycle, setDeleteTarget } =
    useSandboxAgents();
  const model = modelMap.get(agent.modelConfigId);
  const st = resolveAgentStatus(agent);
  const ver = agent.publishedVersion ?? agent.version ?? 1;
  const systemAsset = isSystemAsset(agent);
  const readonlyHint = systemAsset ? '系统内置资产在管理端只读' : undefined;

  return (
    <Card data-testid={`sandbox-agent-card-${agent.id}`} className="flex flex-col">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-start justify-between gap-2 text-sm">
          <div className="flex min-w-0 items-center gap-3">
            <ResourceAvatar
              avatar={agent.avatar}
              name={agent.name}
              fallbackIcon="sparkles"
              size="md"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate font-semibold text-[var(--foreground)]">
                  {agent.name}
                </span>
                <span className="font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
                  v{ver}
                </span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
                {agent.category ? `${agent.category} · ` : ''}
                {agent.id}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {systemAsset && <Badge variant="info">{getAssetKindLabel(agent.assetKind)}</Badge>}
            <StatusBadge status={st} />
            {agent.hasUnpublishedChanges && (
              <span className="text-[10px] font-medium text-[var(--warning)]">有未发布变更</span>
            )}
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between space-y-3 text-xs">
        <div className="space-y-2.5">
          <p className="line-clamp-2 leading-relaxed text-[var(--muted-foreground)]">
            {agent.summary || agent.description || '未填写能力描述'}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1 font-mono text-[var(--foreground)]">
              <Cpu className="h-3 w-3 text-[var(--primary)]" />
              {model ? model.model : agent.modelConfigId}
            </span>
            <span>{agent.skillIds.length} Skills</span>
            <span>{agent.allowedToolNames.length} Tools</span>
            {agent.tags && agent.tags.length > 0 && (
              <span className="truncate">{agent.tags.slice(0, 3).join(' · ')}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`sandbox-edit-agent-${agent.id}`}
              className="h-7 gap-1 px-2 text-xs"
              disabled={systemAsset}
              title={readonlyHint}
              onClick={() => openEdit(agent)}
            >
              <Pencil className="h-3.5 w-3.5" />
              配置
            </Button>
            {st === 'published' ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid={`sandbox-disable-agent-${agent.id}`}
                disabled={systemAsset || lifecycleBusy}
                title={readonlyHint}
                className="h-7 px-2 text-xs"
                onClick={() => void handleLifecycle(agent, 'disable')}
              >
                停用
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={systemAsset || lifecycleBusy}
                title={readonlyHint}
                className="h-7 px-2 text-xs"
                onClick={() => void handleLifecycle(agent, 'restore')}
              >
                恢复
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`删除 ${agent.name}`}
              disabled={systemAsset}
              title={readonlyHint}
              className="h-7 px-2 text-xs text-[var(--destructive)] hover:text-[var(--destructive)]"
              onClick={() => setDeleteTarget(agent)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          <Button asChild variant="outline" size="sm" className="h-7 gap-1 px-2.5 text-xs">
            <Link
              to={`/sandbox/playground?agentId=${encodeURIComponent(agent.id)}`}
              data-testid={`sandbox-agent-playground-${agent.id}`}
            >
              <Play className="h-3 w-3" />
              Playground 调试
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
