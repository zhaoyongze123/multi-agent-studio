import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import type { UserDto, UserRole, UserStatus } from '@studio/contracts';
import { DataTable } from '@/components/composite/DataTable';
import { FormDialog } from '@/components/composite/FormDialog';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { studioApi } from '@/lib/api';

const ROLE_LABELS: Record<UserRole, string> = {
  admin: '系统管理员',
  designer: '流程设计员',
  operator: '运行管理员',
  end_user: '业务用户',
};

export function UsersPage() {
  const queryClient = useQueryClient();
  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: studioApi.listUsers,
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [userId, setUserId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('end_user');
  const [status, setStatus] = useState<UserStatus>('active');
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditingUser(null);
    setUserId('');
    setDisplayName('');
    setEmail('');
    setRole('end_user');
    setStatus('active');
    setDialogOpen(true);
  }

  function openEdit(user: UserDto) {
    setEditingUser(user);
    setUserId(user.id);
    setDisplayName(user.displayName);
    setEmail(user.email);
    setRole(user.role);
    setStatus(user.status);
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!displayName.trim() || (!editingUser && !userId.trim())) return;
    setSaving(true);
    try {
      if (editingUser) {
        await studioApi.updateUser(editingUser.id, {
          displayName: displayName.trim(),
          email: email.trim(),
          role,
          status,
        });
        toast.success('用户权限已更新');
      } else {
        await studioApi.createUser({
          id: userId.trim(),
          displayName: displayName.trim(),
          email: email.trim(),
          role,
          status,
        });
        toast.success('用户已创建');
      }
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  const columns: Array<ColumnDef<UserDto>> = [
    {
      accessorKey: 'displayName',
      header: '用户',
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="font-medium text-[var(--foreground)]">
            {row.original.displayName}
          </div>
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
      cell: ({ row }) => (
        <Badge>{ROLE_LABELS[row.original.role]}</Badge>
      ),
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
          onClick={() => openEdit(row.original)}
          className="h-7 gap-1 px-2 text-xs"
        >
          <Pencil className="h-3.5 w-3.5" />
          编辑权限
        </Button>
      ),
    },
  ];

  return (
    <ContentLayout
      title="用户与权限"
      actions={
        <Button type="button" size="sm" onClick={openCreate} className="gap-1.5">
          <UserPlus className="h-4 w-4" />
          新增用户
        </Button>
      }
    >
      <DataTable
        columns={columns}
        data={usersQuery.data?.users ?? []}
        isLoading={usersQuery.isLoading}
        error={usersQuery.error}
        onRetry={() => void usersQuery.refetch()}
        searchable
        searchPlaceholder="搜索用户名或 ID..."
        emptyTitle="暂无用户记录"
        emptyDescription="点击右上角「新增用户」分配平台角色。"
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editingUser ? '编辑用户与角色' : '新增用户'}
        submitLabel={editingUser ? '保存修改' : '创建用户'}
        submitting={saving}
        submitDisabled={!displayName.trim() || (!editingUser && !userId.trim())}
        onSubmit={() => void handleSave()}
      >
        <div className="space-y-4">
          {!editingUser && (
            <div className="space-y-1.5">
              <label htmlFor="user-id" className="text-xs font-medium text-[var(--foreground)]">
                用户 ID
              </label>
              <Input
                id="user-id"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="例如：emp_zhangsan"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="user-name" className="text-xs font-medium text-[var(--foreground)]">
              显示名称
            </label>
            <Input
              id="user-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="例如：张三"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="user-email" className="text-xs font-medium text-[var(--foreground)]">
              邮箱
            </label>
            <Input
              id="user-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--foreground)]">系统角色</span>
            <Select value={role} onValueChange={(v) => setRole(v as UserRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="end_user">业务用户 (end_user)</SelectItem>
                <SelectItem value="designer">流程设计员 (designer)</SelectItem>
                <SelectItem value="operator">运行管理员 (operator)</SelectItem>
                <SelectItem value="admin">系统管理员 (admin)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--foreground)]">账号状态</span>
            <Select value={status} onValueChange={(v) => setStatus(v as UserStatus)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">启用 (active)</SelectItem>
                <SelectItem value="disabled">停用 (disabled)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </FormDialog>
    </ContentLayout>
  );
}
