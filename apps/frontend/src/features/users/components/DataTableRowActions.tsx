import type { Row } from '@tanstack/react-table';
import { MoreHorizontal, UserPen } from 'lucide-react';
import type { UserDto } from '@studio/contracts';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useUsersDialog } from './UsersProvider';

interface DataTableRowActionsProps {
  row: Row<UserDto>;
}

/**
 * 复用上游 shadcn-admin features/users/components/data-table-row-actions.tsx：
 * 仅暴露真实后端支持的编辑权限动作，不伪造删除操作。
 */
export function DataTableRowActions({ row }: DataTableRowActionsProps) {
  const { setOpen, setCurrentRow } = useUsersDialog();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="flex h-8 w-8 p-0 data-[state=open]:bg-muted"
          data-testid={`user-actions-${row.original.id}`}
        >
          <MoreHorizontal className="h-4 w-4" />
          <span className="sr-only">打开操作菜单</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem
          data-testid={`edit-user-${row.original.id}`}
          onClick={() => {
            setCurrentRow(row.original);
            setOpen('edit');
          }}
        >
          编辑权限
          <DropdownMenuShortcut>
            <UserPen size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
