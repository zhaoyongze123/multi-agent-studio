import { ErrorState } from '@/components/composite/ErrorState';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { useSystemStatusQuery } from '../queries';

interface RuntimeSectionProps {
  statusQuery: ReturnType<typeof useSystemStatusQuery>;
}

/** Provider 与运行信息分区：展示 Provider 运行模式、默认模型与外部平台连接详情 */
export function RuntimeSection({ statusQuery }: RuntimeSectionProps) {
  const status = statusQuery.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Provider 与运行信息</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
        {statusQuery.isError && (
          <ErrorState error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
        )}
        {statusQuery.isLoading || !status ? (
          <div className="space-y-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-[var(--foreground)]">Agent Provider 运行模式</span>
              <span>
                {status.providerCapabilities?.sandboxEnabled
                  ? `Sandbox 测试模式（${status.providerCapabilities.providerDisplayName ?? 'Agent Sandbox'}）`
                  : `Workbench 正式模式（${status.providerCapabilities?.providerDisplayName ?? 'Workbench'}）`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-[var(--foreground)]">默认模型</span>
              <span className="font-mono">
                {status.providerCapabilities?.defaultModel || '未配置'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-[var(--foreground)]">Workbench 平台连接</span>
              <span className="text-right">{status.workbenchAdapter.detail}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium text-[var(--foreground)]">工作流执行引擎</span>
              <span className="text-right">
                {status.workflowEngine.name} · {status.workflowEngine.detail}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
