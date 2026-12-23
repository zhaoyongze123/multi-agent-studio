import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import type { UserDto } from '@studio/contracts';
import { DataTableColumnHeader } from '@/applications/admin/upstream/components/data-table';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { USER_ROLE_LABELS } from '../schema';
import { DataTableRowActions } from './DataTableRowActions';

export function useUsersColumns(): Array<ColumnDef<UserDto>> {
  return useMemo<Array<ColumnDef<UserDto>>>(
    () => [
      {
        accessorKey: 'displayName',
        header: ({ column }) => <DataTableColumnHeader column={column} title="用户" />,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-medium text-foreground">{row.original.displayName}</div>
            <div className="truncate text-xs text-muted-foreground">
              {row.original.id}
              {row.original.email ? ` · ${row.original.email}` : ''}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'role',
        header: ({ column }) => <DataTableColumnHeader column={column} title="角色" />,
        filterFn: (row, id, value: string[]) => value.includes(String(row.getValue(id))),
        cell: ({ row }) => <Badge>{USER_ROLE_LABELS[row.original.role]}</Badge>,
      },
      {
        accessorKey: 'status',
        header: ({ column }) => <DataTableColumnHeader column={column} title="状态" />,
        filterFn: (row, id, value: string[]) => value.includes(String(row.getValue(id))),
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: 'actions',
        cell: ({ row }) => <DataTableRowActions row={row} />,
      },
    ],
    [],
  );
}
