import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronDown, ChevronRight, Eye, Plug, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { DataTable, type DataTableColumnMeta } from '@/components/composite/DataTable';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { sandboxApi, type SandboxConnectorDto } from './api';

/** Connectors 与工具发现：L1 统一 DataTable，L2 Sheet(Tabs) 展示工具列表与连接配置，L3 按需展开 Schema */
export function SandboxConnectorsPage() {
  const connectorsQuery = useQuery({
    queryKey: ['sandbox', 'connectors'],
    queryFn: sandboxApi.listConnectors,
  });

  const [selectedConnector, setSelectedConnector] = useState<SandboxConnectorDto | null>(null);
  const [expandedToolName, setExpandedToolName] = useState<string | null>(null);

  const connectors = connectorsQuery.data?.connectors ?? [];

  const handleOpenDetail = (connector: SandboxConnectorDto) => {
    setExpandedToolName(null);
    setSelectedConnector(connector);
  };

  const columns = useMemo<Array<ColumnDef<SandboxConnectorDto>>>(
    () => [
      {
        accessorKey: 'name',
        header: '连接器',
        meta: { className: 'w-[280px] max-w-[280px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const conn = row.original;
          return (
            <div data-testid={`sandbox-connector-${conn.id}`} className="flex min-w-0 items-center gap-2.5">
              <Plug className="h-4 w-4 shrink-0 text-[var(--primary)]" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-[var(--foreground)]">{conn.name}</div>
                <div className="line-clamp-1 text-[11px] text-[var(--muted-foreground)]">
                  {conn.description || '无描述'}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'source',
        header: '来源',
        meta: { className: 'w-[120px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <Badge variant={row.original.source === 'system' ? 'info' : 'secondary'}>
            {row.original.source === 'system' ? '系统内置' : '用户配置'}
          </Badge>
        ),
      },
      {
        id: 'toolCount',
        header: '工具数',
        meta: { className: 'w-[110px] whitespace-nowrap text-xs' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <span className="text-[var(--muted-foreground)]">{row.original.tools.length} 个工具</span>
        ),
      },
      {
        accessorKey: 'status',
        header: '连接状态',
        meta: { className: 'w-[130px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.status === 'connected' ? 'connected' : 'failed'}
            label={row.original.status === 'connected' ? '已连接' : '连接失败'}
          />
        ),
      },
      {
        id: 'actions',
        header: '操作',
        meta: { className: 'w-[110px] text-right', thClassName: 'text-right' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => handleOpenDetail(row.original)}
            >
              <Eye className="h-3.5 w-3.5" />
              查看详情
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <AdminPageFrame
      title="Connectors 与工具发现"
      badge={<Badge variant="info">Native Agent</Badge>}
    >
      <DataTable
        columns={columns}
        data={connectors}
        isLoading={connectorsQuery.isLoading}
        error={connectorsQuery.isError ? connectorsQuery.error : null}
        onRetry={() => void connectorsQuery.refetch()}
        onRowClick={handleOpenDetail}
        searchable
        searchPlaceholder="搜索连接器名称或说明..."
        emptyTitle="暂无可用连接器"
        emptyDescription="当前 Native 运行环境未发现连接器配置。"
      />

      <FormDrawer
        open={Boolean(selectedConnector)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedConnector(null);
            setExpandedToolName(null);
          }
        }}
        title={selectedConnector?.name ?? ''}
        subtitle={
          selectedConnector
            ? `${selectedConnector.transport} · ${selectedConnector.authMode}`
            : undefined
        }
      >
        {selectedConnector && (
          <Tabs defaultValue="tools" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="tools">
                工具列表 ({selectedConnector.tools.length})
              </TabsTrigger>
              <TabsTrigger value="config">连接配置</TabsTrigger>
            </TabsList>

            <TabsContent value="tools" className="mt-4 space-y-2.5">
              {selectedConnector.tools.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--muted)]/20 p-4 text-center text-xs text-[var(--muted-foreground)]">
                  {selectedConnector.status === 'connected'
                    ? '该连接器当前未暴露可用工具。'
                    : '连接器当前不可用，请检查配置与运行状态。'}
                </div>
              ) : (
                selectedConnector.tools.map((tool) => {
                  const isExpanded = expandedToolName === tool.name;
                  return (
                    <div
                      key={tool.name}
                      className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[var(--foreground)]">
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
                      <p className="mt-1.5 leading-relaxed text-[var(--muted-foreground)]">
                        {tool.description}
                      </p>
                      <div className="mt-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 gap-1 px-1.5 text-[11px] text-[var(--muted-foreground)]"
                          onClick={() =>
                            setExpandedToolName(isExpanded ? null : tool.name)
                          }
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3 w-3" />
                          ) : (
                            <ChevronRight className="h-3 w-3" />
                          )}
                          {isExpanded ? '收起参数 Schema' : '查看参数 Schema'}
                        </Button>
                        {isExpanded && (
                          <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-[var(--muted)]/50 p-2.5 font-mono text-[11px] text-[var(--foreground)]">
                            {JSON.stringify(tool.inputSchema, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </TabsContent>

            <TabsContent value="config" className="mt-4 space-y-3 text-xs">
              <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--muted-foreground)]">内部标识</span>
                  <span className="font-mono">{selectedConnector.id}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--muted-foreground)]">传输协议</span>
                  <span className="font-mono">{selectedConnector.transport}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--muted-foreground)]">鉴权方式</span>
                  <span className="font-mono">{selectedConnector.authMode}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--muted-foreground)]">来源</span>
                  <span>
                    {selectedConnector.source === 'system' ? '系统内置' : '用户配置'}
                  </span>
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border)] p-3">
                <div className="mb-1 text-[var(--muted-foreground)]">完整说明</div>
                <p className="leading-relaxed text-[var(--foreground)]">
                  {selectedConnector.description || '无补充说明'}
                </p>
              </div>
            </TabsContent>
          </Tabs>
        )}
      </FormDrawer>
    </AdminPageFrame>
  );
}
