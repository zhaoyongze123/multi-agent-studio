import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Server, ShieldCheck } from 'lucide-react';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { SettingsLayout } from '../components/patterns/SettingsLayout.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { studioApi } from '../lib/api.ts';
import { formatMessageTime } from '../lib/format-time.ts';

const SECTIONS = [
  { id: 'connectivity', label: '平台连通性', icon: <Server className="h-3.5 w-3.5" /> },
  { id: 'runtime', label: 'Provider 与运行信息', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
];

export function SettingsPage() {
  const [activeSection, setActiveSection] = useState('connectivity');

  const statusQuery = useQuery({
    queryKey: ['system-status'],
    queryFn: studioApi.getSystemStatus,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const status = statusQuery.data;

  return (
    <ContentLayout
      title="系统设置与平台集成"
      maxWidth="6xl"
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void statusQuery.refetch()}
          disabled={statusQuery.isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${statusQuery.isFetching ? 'animate-spin' : ''}`} />
          刷新检测
        </Button>
      }
    >
      <SettingsLayout
        sections={SECTIONS}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
      >
        {activeSection === 'connectivity' && (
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
                      <StatusBadge
                        data-testid="status-database"
                        status={status.database.status}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="font-medium">
                          编排执行引擎 ({status.workflowEngine.name})
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {status.workflowEngine.detail}
                        </div>
                      </div>
                      <StatusBadge
                        data-testid="status-engine"
                        status={status.workflowEngine.status}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="font-medium">A2A Agent 协议适配器</div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {status.a2aAdapter.detail}
                        </div>
                      </div>
                      <StatusBadge
                        data-testid="status-a2a"
                        status={status.a2aAdapter.status}
                      />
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
                            (status.providerCapabilities.sandboxEnabled
                              ? 'Agent Sandbox'
                              : 'Workbench')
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
        )}

        {activeSection === 'runtime' && (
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
                    <span className="font-mono">{status.providerCapabilities?.defaultModel || '未配置'}</span>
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
        )}
      </SettingsLayout>
    </ContentLayout>
  );
}
