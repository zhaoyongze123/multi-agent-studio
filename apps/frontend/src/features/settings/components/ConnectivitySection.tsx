import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMessageTime } from '@/lib/format-time';
import type { useSystemStatusQuery } from '../queries';

interface ConnectivitySectionProps {
  statusQuery: ReturnType<typeof useSystemStatusQuery>;
}

/** 系统与集成状态分区：默认展示业务级服务状态，技术诊断详情按需展开 */
export function ConnectivitySection({ statusQuery }: ConnectivitySectionProps) {
  const status = statusQuery.data;
  const [showDetails, setShowDetails] = useState(false);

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
                <span className="font-medium">数据存储</span>
                <StatusBadge data-testid="status-database" status={status.database.status} />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="font-medium">工作流引擎</span>
                <StatusBadge data-testid="status-engine" status={status.workflowEngine.status} />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="font-medium">Agent 服务</span>
                <StatusBadge data-testid="status-a2a" status={status.a2aAdapter.status} />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="font-medium">外部平台集成</span>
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

              <div className="pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)]"
                  onClick={() => setShowDetails((prev) => !prev)}
                >
                  {showDetails ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  查看技术诊断详情
                </Button>
                {showDetails && (
                  <div className="mt-2 space-y-1.5 rounded-md bg-[var(--muted)]/40 p-2.5 text-[11px] text-[var(--muted-foreground)]">
                    <div>PostgreSQL: {status.database.detail}</div>
                    <div>
                      执行引擎 ({status.workflowEngine.name}): {status.workflowEngine.detail}
                    </div>
                    <div>A2A 协议适配器: {status.a2aAdapter.detail}</div>
                    <div>外部平台运行时: {status.workbenchAdapter.detail}</div>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
