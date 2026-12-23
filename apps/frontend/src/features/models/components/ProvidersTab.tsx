import { Activity, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { ModelProviderDto } from '@studio/contracts';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface ProvidersTabProps {
  mode: 'sandbox' | 'workbench';
  providers: ModelProviderDto[];
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  testingProvId: string | null;
  syncingProvId: string | null;
  onCreate: () => void;
  onEdit: (provider: ModelProviderDto) => void;
  onDelete: (provider: ModelProviderDto) => void;
  onTest: (provider: ModelProviderDto) => void;
  onSync: (provider: ModelProviderDto) => void;
}

function renderProviderStatus(provider: ModelProviderDto) {
  if (provider.status === 'connected') {
    return <StatusBadge status="connected" label="已连通" />;
  }
  if (provider.status === 'error') {
    return <StatusBadge status="failed" label="连接失败" />;
  }
  if (provider.status === 'disabled') {
    return <StatusBadge status="disabled" label="已停用" />;
  }
  return <StatusBadge status="untested" label="未检测" />;
}

/** 模型供应商标签页：默认展示名称、凭证配置与真实连通状态，操作收纳至管理入口与菜单 */
export function ProvidersTab({
  mode,
  providers,
  isError,
  error,
  onRetry,
  testingProvId,
  syncingProvId,
  onCreate,
  onEdit,
  onDelete,
  onTest,
  onSync,
}: ProvidersTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs text-[var(--muted-foreground)]">
          {mode === 'workbench'
            ? '当前处于 Workbench 外部接入模式，供应商凭证由外部平台托管，此处仅作只读展示。'
            : '管理模型服务供应商连接与凭证，完整端点与协议参数可在管理详情中查看。'}
        </div>
        {mode === 'sandbox' && (
          <Button size="sm" onClick={onCreate} data-testid="add-provider-btn">
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            添加供应商
          </Button>
        )}
      </div>

      {isError ? (
        <ErrorState title="供应商加载失败" error={error} onRetry={onRetry} />
      ) : providers.length === 0 ? (
        <EmptyState title="暂无模型供应商" description="请先添加并配置模型服务供应商。" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {providers.map((p) => (
            <Card key={p.id} data-testid={`provider-card-${p.id}`} className="flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-sm">{p.name}</CardTitle>
                    <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                      {p.hasApiKey ? '已配置凭证' : '未配置凭证'}
                    </div>
                  </div>
                  {renderProviderStatus(p)}
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-3 text-xs">
                {p.lastError ? (
                  <div className="line-clamp-2 text-[var(--destructive)]">{p.lastError}</div>
                ) : (
                  <div className="text-[var(--muted-foreground)]">
                    {p.lastTestedAt ? '已完成连通性检测' : '尚未执行连通性检测'}
                  </div>
                )}
                {mode === 'sandbox' && (
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onEdit(p)}
                      className="h-7 gap-1 px-2.5 text-xs"
                    >
                      <Pencil className="h-3 w-3" />
                      管理
                    </Button>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`更多操作：${p.name}`}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem
                          data-testid={`test-provider-${p.id}`}
                          disabled={testingProvId === p.id}
                          onClick={() => onTest(p)}
                        >
                          <Activity className="mr-2 h-3.5 w-3.5" />
                          {testingProvId === p.id ? '测试中...' : '连通测试'}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          data-testid={`sync-provider-${p.id}`}
                          disabled={syncingProvId === p.id}
                          onClick={() => onSync(p)}
                        >
                          <RefreshCw className="mr-2 h-3.5 w-3.5" />
                          {syncingProvId === p.id ? '同步中...' : '同步模型'}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => onDelete(p)}
                          className="text-[var(--destructive)] focus:text-[var(--destructive)]"
                        >
                          <Trash2 className="mr-2 h-3.5 w-3.5" />
                          删除
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
