import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { ModelDefinitionDto } from '@studio/contracts';
import { DataTable, type DataTableColumnMeta } from '@/components/composite/DataTable';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface ModelsTabProps {
  mode: 'sandbox' | 'workbench';
  models: ModelDefinitionDto[];
  onToggleEnabled: (model: ModelDefinitionDto) => void;
  onEdit: (model: ModelDefinitionDto) => void;
  onDelete: (model: ModelDefinitionDto) => void;
}

/** 模型目录标签页：统一复用 DataTable 呈现模型名称、供应商、状态与管理操作 */
export function ModelsTab({ mode, models, onToggleEnabled, onEdit, onDelete }: ModelsTabProps) {
  const columns = useMemo<Array<ColumnDef<ModelDefinitionDto>>>(() => {
    const base: Array<ColumnDef<ModelDefinitionDto>> = [
      {
        accessorKey: 'name',
        header: '模型名称',
        meta: { className: 'w-[260px] max-w-[260px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium text-[var(--foreground)]">{m.name}</span>
              {m.isDefault && <Badge variant="secondary">默认</Badge>}
            </div>
          );
        },
      },
      {
        accessorKey: 'providerName',
        header: '供应商',
        meta: { className: 'w-[160px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => (
          <span className="text-xs text-[var(--muted-foreground)]">{row.original.providerName}</span>
        ),
      },
      {
        accessorKey: 'enabled',
        header: '状态',
        meta: { className: 'w-[140px]' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const m = row.original;
          if (!m.configured) {
            return <StatusBadge status="pending" label="未配置凭证" />;
          }
          return (
            <StatusBadge
              status={m.enabled ? 'active' : 'disabled'}
              label={m.enabled ? '已启用' : '已停用'}
            />
          );
        },
      },
    ];

    if (mode === 'sandbox') {
      base.push({
        id: 'actions',
        header: '操作',
        meta: { className: 'w-[120px] text-right', thClassName: 'text-right' } satisfies DataTableColumnMeta,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onEdit(m)}
                className="h-7 gap-1 px-2 text-xs"
              >
                <Pencil className="h-3.5 w-3.5" />
                配置
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`更多操作：${m.name}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-36">
                  <DropdownMenuItem onClick={() => onToggleEnabled(m)}>
                    <CheckCircle2 className="mr-2 h-3.5 w-3.5" />
                    {m.enabled ? '停用模型' : '启用模型'}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onDelete(m)}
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
      });
    }

    return base;
  }, [mode, onDelete, onEdit, onToggleEnabled]);

  return (
    <DataTable
      columns={columns}
      data={models}
      searchable
      searchPlaceholder="搜索模型名称或供应商..."
      emptyTitle="暂无模型"
      emptyDescription="请先在供应商标签页添加供应商或同步模型目录。"
    />
  );
}
