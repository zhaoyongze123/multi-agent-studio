import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plug, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { sandboxApi, type SandboxToolDefinitionDto } from './api';

export function SandboxConnectorsPage() {
  const connectorsQuery = useQuery({
    queryKey: ['sandbox', 'connectors'],
    queryFn: sandboxApi.listConnectors,
  });

  const [selectedTool, setSelectedTool] = useState<SandboxToolDefinitionDto | null>(null);

  const connectors = connectorsQuery.data?.connectors ?? [];

  return (
    <AdminPageFrame
      title="Connectors 与工具发现"
      badge={<Badge variant="info">Agent Sandbox</Badge>}
    >
      {connectorsQuery.isError && (
        <ErrorState error={connectorsQuery.error} onRetry={() => void connectorsQuery.refetch()} />
      )}

      {connectorsQuery.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="space-y-4">
          {connectors.length === 0 && (
            <EmptyState
              title="暂无可用连接器"
              description="当前 Sandbox 环境未发现连接器配置。"
            />
          )}
          {connectors.map((conn) => (
            <Card key={conn.id} data-testid={`sandbox-connector-${conn.id}`}>
              <CardHeader className="pb-3">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2">
                    <Plug className="h-4 w-4 text-[var(--primary)]" />
                    <span>{conn.name}</span>
                    <Badge className="font-mono text-[11px]">
                      {conn.id}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={conn.source === 'system' ? 'info' : 'secondary'}>
                      {conn.source === 'system' ? '系统内置' : '用户配置'}
                    </Badge>
                    <StatusBadge
                      status={conn.status === 'connected' ? 'connected' : 'failed'}
                      label={conn.status === 'connected' ? '已连接（可发现工具）' : '连接失败'}
                    />
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--muted-foreground)]">
                  <span>{conn.description}</span>
                  <span className="font-mono text-[11px]">
                    {conn.transport} · {conn.authMode}
                  </span>
                </div>

                {conn.tools.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--muted)]/20 p-4 text-center text-[var(--muted-foreground)]">
                    {conn.status === 'connected'
                      ? '该 MCP Server 当前未暴露可用工具。'
                      : '连接器当前不可用，请检查 MCP Server 配置与运行状态。'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                    {conn.tools.map((tool) => (
                      <div
                        key={tool.name}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--foreground)]">
                              <Wrench className="h-3.5 w-3.5 text-[var(--primary)]" />
                              {tool.name}
                            </span>
                            {tool.sideEffectLevel !== 'read' ? (
                              <Badge variant="warning" className="gap-1 text-[10px]">
                                <ShieldAlert className="h-3 w-3" />
                                {tool.sideEffectLevel === 'approval' ? '审批写操作' : '写操作'}
                              </Badge>
                            ) : (
                              <Badge variant="success" className="gap-1 text-[10px]">
                                <ShieldCheck className="h-3 w-3" />
                                只读
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                            {tool.description}
                          </p>
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => setSelectedTool(tool)}
                          >
                            查看参数 Schema
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FormDrawer
        open={Boolean(selectedTool)}
        onOpenChange={(open) => {
          if (!open) setSelectedTool(null);
        }}
        title={selectedTool?.name ?? ''}
        subtitle={selectedTool ? `所属 Connector: ${selectedTool.connectorId}` : undefined}
      >
        {selectedTool && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted-foreground)]">工具类型</span>
              <Badge variant={selectedTool.sideEffectLevel !== 'read' ? 'warning' : 'success'}>
                {selectedTool.sideEffectLevel === 'approval'
                  ? '审批写操作（需显式授权与幂等校验）'
                  : selectedTool.sideEffectLevel === 'write'
                    ? '带副作用写操作（需显式授权）'
                    : '只读查询工具'}
              </Badge>
            </div>
            <div>
              <div className="mb-1 font-medium">能力描述</div>
              <p className="text-[var(--muted-foreground)]">{selectedTool.description}</p>
            </div>
            <div>
              <div className="mb-1.5 font-medium">输入参数 JSON Schema</div>
              <pre className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 p-3 font-mono text-[11px] leading-relaxed">
                {JSON.stringify(selectedTool.inputSchema, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </FormDrawer>
    </AdminPageFrame>
  );
}
