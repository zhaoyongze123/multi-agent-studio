import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil } from 'lucide-react';
import type { UserDto } from '@studio/contracts';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { USER_ROLE_LABELS } from '../schema';
import { useUsersDialog } from './UsersProvider';

export function useUsersColumns(): Array<ColumnDef<UserDto>> {
  const { setOpen, setCurrentRow } = useUsersDialog();

  return useMemo<Array<ColumnDef<UserDto>>>(
    () => [
      {
        accessorKey: 'displayName',
        header: '用户',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-medium text-[var(--foreground)]">{row.original.displayName}</div>
            <div className="truncate text-xs text-[var(--muted-foreground)]">
              {row.original.id}
              {row.original.email ? ` · ${row.original.email}` : ''}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'role',
        header: '角色',
        cell: ({ row }) => <Badge>{USER_ROLE_LABELS[row.original.role]}</Badge>,
      },
      {
        accessorKey: 'status',
        header: '状态',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: 'actions',
        header: '操作',
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setCurrentRow(row.original);
              setOpen('edit');
            }}
            className="h-7 gap-1 px-2 text-xs"
            data-testid={`edit-user-${row.original.id}`}
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑权限
          </Button>
        ),
      },
    ],
    [setCurrentRow, setOpen],
  );
}
