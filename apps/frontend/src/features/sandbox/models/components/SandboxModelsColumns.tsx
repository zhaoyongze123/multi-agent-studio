import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Cpu, KeyRound, Pencil, Trash2 } from 'lucide-react';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { SandboxModelConfigViewDto } from '../api';
import { getAssetKindLabel, isSystemAsset } from '../../asset-kind';

interface UseSandboxModelsColumnsOptions {
  onEdit: (model: SandboxModelConfigViewDto) => void;
  onDelete: (model: SandboxModelConfigViewDto) => void;
}

export function useSandboxModelsColumns({
  onEdit,
  onDelete,
}: UseSandboxModelsColumnsOptions): Array<ColumnDef<SandboxModelConfigViewDto>> {
  return useMemo<Array<ColumnDef<SandboxModelConfigViewDto>>>(
    () => [
      {
        accessorKey: 'name',
        header: '配置名称',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-medium text-[var(--foreground)]">
              <Cpu className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
              <span>{row.original.name}</span>
              {isSystemAsset(row.original) && (
                <Badge variant="info">{getAssetKindLabel(row.original.assetKind)}</Badge>
              )}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
              {row.original.id}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'model',
        header: '模型与端点',
        cell: ({ row }) => (
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1.5">
              <Badge variant="primary">{row.original.model}</Badge>
              <Badge>{row.original.provider}</Badge>
            </div>
            <div className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
              {row.original.baseUrl}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'apiKeyEnvRef',
        header: '凭证环境变量引用',
        cell: ({ row }) => (
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--muted)]/40 px-2 py-0.5 font-mono text-[11px]">
              <KeyRound className="h-3 w-3 text-[var(--muted-foreground)]" />
              {row.original.apiKeyEnvRef}
            </span>
            <StatusBadge
              status={row.original.apiKeyConfigured ? 'connected' : 'pending'}
              label={row.original.apiKeyConfigured ? '已配置' : '未配置'}
            />
          </div>
        ),
      },
      {
        id: 'params',
        header: '推理参数',
        cell: ({ row }) => (
          <div className="font-mono text-xs text-[var(--muted-foreground)]">
            temp={row.original.temperature} · max={row.original.maxTokens ?? '默认'}
          </div>
        ),
      },
      {
        id: 'actions',
        header: '操作',
        cell: ({ row }) => {
          const systemAsset = isSystemAsset(row.original);
          const readonlyHint = systemAsset ? '系统内置资产在管理端只读' : undefined;
          return (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                disabled={systemAsset}
                title={readonlyHint}
                onClick={() => onEdit(row.original)}
              >
                <Pencil className="h-3.5 w-3.5" />
                编辑
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs text-[var(--destructive)] hover:text-[var(--destructive)]"
                disabled={systemAsset}
                title={readonlyHint}
                onClick={() => onDelete(row.original)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除
              </Button>
            </div>
          );
        },
      },
    ],
    [onEdit, onDelete],
  );
}
