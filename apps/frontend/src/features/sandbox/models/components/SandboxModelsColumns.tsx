import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Cpu, Eye, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { DataTableColumnMeta } from '@/components/composite/DataTable';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
        meta: { className: 'w-[240px] max-w-[240px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2 font-medium text-[var(--foreground)]">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <span className="truncate">{row.original.name}</span>
            {isSystemAsset(row.original) && (
              <Badge variant="info">{getAssetKindLabel(row.original.assetKind)}</Badge>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'model',
        header: '供应商与模型',
        meta: { className: 'w-[220px] max-w-[220px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 text-xs">
            <Badge variant="primary">{row.original.model}</Badge>
            <Badge>{row.original.provider}</Badge>
          </div>
        ),
      },
      {
        accessorKey: 'apiKeyConfigured',
        header: '凭证状态',
        meta: { className: 'w-[120px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.apiKeyConfigured ? 'configured' : 'pending'}
            label={row.original.apiKeyConfigured ? '已配置' : '未配置'}
          />
        ),
      },
      {
        id: 'actions',
        header: '操作',
        meta: { className: 'w-[120px] text-right', thClassName: 'text-right' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const systemAsset = isSystemAsset(row.original);
          if (systemAsset) {
            return (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={() => onEdit(row.original)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  查看
                </Button>
              </div>
            );
          }
          return (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => onEdit(row.original)}
              >
                <Pencil className="h-3.5 w-3.5" />
                编辑
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`更多操作：${row.original.name}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-32">
                  <DropdownMenuItem
                    onClick={() => onDelete(row.original)}
                    className="text-[var(--destructive)] focus:text-[var(--destructive)]"
                  >
                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                    删除
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    [onEdit, onDelete],
  );
}
