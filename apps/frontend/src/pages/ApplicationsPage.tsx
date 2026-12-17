import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ExternalLink, Pencil, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { ApplicationDto, ApplicationStatus } from '@studio/contracts';
import { DataTable } from '@/components/composite/DataTable';
import { FormDialog } from '@/components/composite/FormDialog';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { studioApi } from '@/lib/api';

export function ApplicationsPage() {
  const queryClient = useQueryClient();
  const appsQuery = useQuery({
    queryKey: ['applications'],
    queryFn: () => studioApi.listApplications(),
  });
  const workflowsQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: () => studioApi.listWorkflows(),
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<ApplicationDto | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [workflowId, setWorkflowId] = useState('');
  const [status, setStatus] = useState<ApplicationStatus>('published');
  const [saving, setSaving] = useState(false);

  const workflows = workflowsQuery.data?.workflows ?? [];
  const workflowNameMap = useMemo(
    () => new Map(workflows.map((w) => [w.id, w.name])),
    [workflows],
  );

  function openCreateDialog() {
    setEditingApp(null);
    setName('');
    setDescription('');
    setWorkflowId(workflows[0]?.id ?? '');
    setStatus('published');
    setDialogOpen(true);
  }

  function openEditDialog(app: ApplicationDto) {
    setEditingApp(app);
    setName(app.name);
    setDescription(app.description);
    setWorkflowId(app.workflowId);
    setStatus(app.status);
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!name.trim() || !workflowId) return;
    setSaving(true);
    try {
      if (editingApp) {
        await studioApi.updateApplication(editingApp.id, {
          name: name.trim(),
          description: description.trim(),
          workflowId,
          status,
        });
        toast.success('应用配置已更新');
      } else {
        await studioApi.createApplication({
          name: name.trim(),
          description: description.trim(),
          workflowId,
          status,
        });
        toast.success('应用已创建');
      }
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  const columns: Array<ColumnDef<ApplicationDto>> = [
    {
      accessorKey: 'name',
      header: '应用名称',
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="font-medium text-[var(--foreground)]">{row.original.name}</div>
          <div className="truncate text-xs text-[var(--muted-foreground)]">
            {row.original.description || '-'}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'workflowId',
      header: '绑定工作流',
      cell: ({ row }) => (
        <span className="text-xs text-[var(--muted-foreground)]">
          {workflowNameMap.get(row.original.workflowId) ?? row.original.workflowId}
        </span>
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
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openEditDialog(row.original)}
            className="h-7 gap-1 px-2 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
          <Button asChild variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs">
            <Link to={`/apps/${row.original.id}/chat`}>
              打开用户端
              <ExternalLink className="h-3 w-3" />
            </Link>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <ContentLayout
      title="应用管理"
      actions={
        <Button type="button" size="sm" onClick={openCreateDialog} className="gap-1.5">
          <Plus className="h-4 w-4" />
          新建应用
        </Button>
      }
    >
      <DataTable
        columns={columns}
        data={appsQuery.data?.applications ?? []}
        searchable
        searchPlaceholder="搜索应用名称..."
        emptyTitle="暂无应用"
        emptyDescription="点击右上角「新建应用」将已发布工作流暴露给业务用户。"
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editingApp ? '编辑应用' : '新建应用'}
        submitLabel={editingApp ? '保存修改' : '创建应用'}
        submitting={saving}
        submitDisabled={!name.trim() || !workflowId}
        onSubmit={() => void handleSave()}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="app-name" className="text-xs font-medium text-[var(--foreground)]">
              应用名称
            </label>
            <Input
              id="app-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：出库数据计算与维护助手"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="app-desc" className="text-xs font-medium text-[var(--foreground)]">
              应用描述
            </label>
            <Textarea
              id="app-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="说明该应用面向业务用户解决的任务..."
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--foreground)]">绑定工作流</span>
            <Select value={workflowId} onValueChange={setWorkflowId}>
              <SelectTrigger>
                <SelectValue placeholder="选择工作流" />
              </SelectTrigger>
              <SelectContent>
                {workflows.map((wf) => (
                  <SelectItem key={wf.id} value={wf.id}>
                    {wf.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--foreground)]">发布状态</span>
            <Select
              value={status}
              onValueChange={(val) => setStatus(val as ApplicationStatus)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="published">已发布 (published)</SelectItem>
                <SelectItem value="draft">草稿 (draft)</SelectItem>
                <SelectItem value="archived">已归档 (archived)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </FormDialog>
    </ContentLayout>
  );
}
