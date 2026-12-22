import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMessageTime } from '@/lib/format-time';
import type { useSystemStatusQuery } from '../queries';

interface ConnectivitySectionProps {
  statusQuery: ReturnType<typeof useSystemStatusQuery>;
}

/** 平台连通性分区：仅展示后端返回的真实连接状态与检测时间 */
export function ConnectivitySection({ statusQuery }: ConnectivitySectionProps) {
  const status = statusQuery.data;

  return (
    <>
      {statusQuery.isError && (
        <ErrorState error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>运行底座实时连通性</span>
            {status?.checkedAt && (
              <span className="text-[11px] font-normal text-[var(--muted-foreground)]">
                最近检测: {formatMessageTime(status.checkedAt)}
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {statusQuery.isLoading || !status ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">PostgreSQL 数据库</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {status.database.detail}
                  </div>
                </div>
                <StatusBadge data-testid="status-database" status={status.database.status} />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">编排执行引擎 ({status.workflowEngine.name})</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {status.workflowEngine.detail}
                  </div>
                </div>
                <StatusBadge data-testid="status-engine" status={status.workflowEngine.status} />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">A2A Agent 协议适配器</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {status.a2aAdapter.detail}
                  </div>
                </div>
                <StatusBadge data-testid="status-a2a" status={status.a2aAdapter.status} />
              </div>

              {status.providerCapabilities && (
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">Agent Provider 运行模式</div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {status.providerCapabilities.sandboxEnabled
                        ? `Sandbox 测试模式（默认模型 ${status.providerCapabilities.defaultModel || '未配置'}，管理入口已开启）`
                        : 'Workbench 正式模式（Sandbox 管理接口与页面已在服务端隔离禁用）'}
                    </div>
                  </div>
                  <StatusBadge
                    data-testid="status-provider"
                    status={
                      status.providerCapabilities.sandboxEnabled ||
                      status.providerCapabilities.workbenchReady
                        ? 'connected'
                        : 'pending'
                    }
                    label={
                      status.providerCapabilities.providerDisplayName ??
                      (status.providerCapabilities.sandboxEnabled ? 'Agent Sandbox' : 'Workbench')
                    }
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">外部平台运行时连接</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {status.workbenchAdapter.detail}
                  </div>
                </div>
                <StatusBadge
                  data-testid="status-workbench"
                  status={status.workbenchAdapter.status}
                  label={
                    status.workbenchAdapter.status === 'connected'
                      ? '已连接'
                      : status.workbenchAdapter.status === 'degraded'
                        ? '配置不完整'
                        : status.workbenchAdapter.status === 'disconnected'
                          ? '未连接'
                          : '未配置'
                  }
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
