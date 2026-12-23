import { Cpu, MoreHorizontal, Pencil, Play, Power, RotateCcw, Trash2 } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { SandboxAgentConfigDto } from '../../api';
import { getAssetKindLabel, isSystemAsset } from '../../asset-kind';
import { resolveAgentStatus } from '../adapters';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** Native Agent 轻量资源卡片：默认仅展示头像、名称、一行简介、模型与状态，完整配置进抽屉 */
export function AgentCard({ agent }: { agent: SandboxAgentConfigDto }) {
  const { modelMap, lifecycleBusy, openEdit, handleLifecycle, setDeleteTarget } =
    useSandboxAgents();
  const model = modelMap.get(agent.modelConfigId);
  const st = resolveAgentStatus(agent);
  const systemAsset = isSystemAsset(agent);

  return (
    <Card
      data-testid={`sandbox-agent-card-${agent.id}`}
      className="flex cursor-pointer flex-col transition-shadow hover:shadow-sm"
      onClick={() => openEdit(agent)}
    >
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
              <div className="truncate font-semibold text-[var(--foreground)]">{agent.name}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs font-normal text-[var(--muted-foreground)]">
                <Cpu className="h-3 w-3 shrink-0" />
                <span className="truncate">{model ? model.modelId : agent.modelConfigId}</span>
              </div>
            </div>
          </div>
          <div
            className="flex shrink-0 items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {systemAsset && <Badge variant="info">{getAssetKindLabel(agent.assetKind)}</Badge>}
            <StatusBadge status={st} />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`操作菜单：${agent.name}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  data-testid={`sandbox-edit-agent-${agent.id}`}
                  disabled={systemAsset}
                  onClick={() => openEdit(agent)}
                >
                  <Pencil className="mr-2 h-3.5 w-3.5" />
                  {systemAsset ? '只读详情' : '配置'}
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link
                    to="/sandbox/playground"
                    search={{ agentId: agent.id }}
                    data-testid={`sandbox-agent-playground-${agent.id}`}
                  >
                    <Play className="mr-2 h-3.5 w-3.5" />
                    Playground 调试
                  </Link>
                </DropdownMenuItem>
                {!systemAsset && (
                  <>
                    <DropdownMenuSeparator />
                    {st === 'published' ? (
                      <DropdownMenuItem
                        data-testid={`sandbox-disable-agent-${agent.id}`}
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycle(agent, 'disable')}
                      >
                        <Power className="mr-2 h-3.5 w-3.5" />
                        停用
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        disabled={lifecycleBusy}
                        onClick={() => void handleLifecycle(agent, 'restore')}
                      >
                        <RotateCcw className="mr-2 h-3.5 w-3.5" />
                        恢复
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      onClick={() => setDeleteTarget(agent)}
                      className="text-[var(--destructive)] focus:text-[var(--destructive)]"
                    >
                      <Trash2 className="mr-2 h-3.5 w-3.5" />
                      删除
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 text-xs">
        <p className="line-clamp-1 text-[var(--muted-foreground)]">
          {agent.summary || agent.description || '未填写能力描述'}
        </p>
      </CardContent>
    </Card>
  );
}
