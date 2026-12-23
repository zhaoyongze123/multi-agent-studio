import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { useSystemStatusQuery } from '../queries';

interface RuntimeSectionProps {
  statusQuery: ReturnType<typeof useSystemStatusQuery>;
}

/** Provider 与部署形态分区：仅展示当前部署启用的 Provider 能力与默认模型 */
export function RuntimeSection({ statusQuery }: RuntimeSectionProps) {
  const status = statusQuery.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>运行环境与能力声明</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
        {statusQuery.isError && (
          <ErrorState error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
        )}
        {statusQuery.isLoading || !status ? (
          <div className="space-y-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-[var(--foreground)]">部署运行模式</span>
              <StatusBadge
                data-testid="status-provider"
                status={
                  status.providerCapabilities?.sandboxEnabled ||
                  status.providerCapabilities?.workbenchReady
                    ? 'connected'
                    : 'pending'
                }
                label={
                  status.providerCapabilities?.sandboxEnabled
                    ? 'Native 运行模式'
                    : 'Workbench 外部接入模式'
                }
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-[var(--foreground)]">当前 Provider</span>
              <span>
                {status.providerCapabilities?.providerDisplayName ??
                  (status.providerCapabilities?.sandboxEnabled ? 'Native Agent' : 'Workbench')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-[var(--foreground)]">默认模型</span>
              <span className="font-mono">
                {status.providerCapabilities?.defaultModel || '未配置'}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
