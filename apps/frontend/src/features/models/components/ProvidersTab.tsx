import { Activity, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { ModelProviderDto } from '@studio/contracts';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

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

/** 模型供应商标签页：展示供应商卡片与连通测试、模型同步、编辑删除操作 */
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
            ? '当前处于 Workbench 生产模式，供应商凭证由平台统一托管，此处仅作只读展示。'
            : '配置模型服务连接、API Key 引用与模型动态发现，密钥不返回前端。'}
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
        <EmptyState title="暂无模型供应商" description="请先添加模型服务供应商。" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {providers.map((p) => (
            <Card key={p.id} data-testid={`provider-card-${p.id}`} className="flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-sm">{p.name}</CardTitle>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                      {p.baseUrl}
                    </div>
                  </div>
                  <StatusBadge
                    status={
                      p.status === 'connected'
                        ? 'succeeded'
                        : p.status === 'error'
                          ? 'failed'
                          : 'pending'
                    }
                  />
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-3 text-xs">
                <div className="space-y-1 text-[var(--muted-foreground)]">
                  <div>协议：{p.protocol}</div>
                  <div>
                    密钥：{p.apiKeyEnvRef}（{p.hasApiKey ? '已就绪' : '未配置'}）
                  </div>
                  {p.lastError && (
                    <div className="line-clamp-2 text-[var(--destructive)]">{p.lastError}</div>
                  )}
                </div>
                {mode === 'sandbox' && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={testingProvId === p.id}
                      onClick={() => onTest(p)}
                      data-testid={`test-provider-${p.id}`}
                      className="h-7 px-2 text-xs"
                    >
                      <Activity className="mr-1 h-3 w-3" />
                      {testingProvId === p.id ? '测试中...' : '连通测试'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={syncingProvId === p.id}
                      onClick={() => onSync(p)}
                      data-testid={`sync-provider-${p.id}`}
                      className="h-7 px-2 text-xs"
                    >
                      <RefreshCw className="mr-1 h-3 w-3" />
                      {syncingProvId === p.id ? '同步中...' : '同步模型'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onEdit(p)}
                      className="h-7 w-7 p-0"
                      aria-label="编辑供应商"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onDelete(p)}
                      className="h-7 w-7 p-0 text-[var(--destructive)]"
                      aria-label="删除供应商"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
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
