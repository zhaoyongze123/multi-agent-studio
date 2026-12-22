import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Archive, History, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { DataTableColumnHeader } from '../components/blocks/data-table/DataTableColumnHeader.tsx';
import { ConfirmDialog } from '../components/composite/ConfirmDialog.tsx';
import { DataTable } from '../components/composite/DataTable.tsx';
import { EmptyState } from '../components/composite/EmptyState.tsx';
import { FormDialog } from '../components/composite/FormDialog.tsx';
import { FormDrawer } from '../components/composite/FormDrawer.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Input } from '../components/ui/input.tsx';
import { studioApi, type WorkflowRecord } from '../lib/api.ts';
import {
  createWorkflowFromTemplate,
  WORKFLOW_STARTER_TEMPLATES,
  type WorkflowTemplateId,
} from '../lib/dsl-utils.ts';
import { formatFullTimestamp } from '../lib/format-time.ts';
import { prefetchAdminRoute } from '@/applications/admin/navigation';

const columnHelper = createColumnHelper<WorkflowRecord>();

export function WorkflowsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<WorkflowTemplateId>('single_agent');
  const [versionsWfId, setVersionsWfId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkflowRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleArchive(wf: WorkflowRecord) {
    try {
      await studioApi.archiveWorkflow(wf.id);
      toast.success(`已归档流程「${wf.name}」`);
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '归档失败');
    }
  }

  async function handleRestore(wf: WorkflowRecord) {
    try {
      await studioApi.restoreWorkflow(wf.id);
      toast.success(`已恢复流程「${wf.name}」`);
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '恢复失败');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await studioApi.deleteWorkflow(deleteTarget.id);
      toast.success(`已删除流程「${deleteTarget.name}」`);
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeleting(false);
    }
  }

  const workflowsQuery = useQuery({
    queryKey: ['workflows', 'summary'],
    queryFn: () => studioApi.listWorkflows({ summary: true }),
  });
  const versionDetailQuery = useQuery({
    queryKey: ['workflow', versionsWfId],
    queryFn: () => studioApi.getWorkflow(versionsWfId!),
    enabled: Boolean(versionsWfId),
  });

  const data = workflowsQuery.data?.workflows ?? [];

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="流程名称" />,
        cell: (info) => (
          <div>
            <div className="font-medium text-[var(--foreground)]">{info.getValue()}</div>
            <div className="max-w-md truncate text-[11px] text-[var(--muted-foreground)]">
              {info.row.original.description}
            </div>
          </div>
        ),
      }),
      columnHelper.accessor('category', {
        header: '分类',
        cell: (info) => <Badge>{info.getValue() || '通用'}</Badge>,
      }),
      columnHelper.accessor('status', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="状态" />,
        filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.display({
        id: 'actions',
        header: '操作',
        cell: (info) => {
          const wf = info.row.original;
          return (
            <div className="flex items-center gap-1.5">
              <Button asChild variant="outline" size="sm">
                <Link
                  to={`/studio/${wf.id}`}
                  onMouseEnter={() => prefetchAdminRoute(`/studio/${wf.id}`)}
                >
                  设计器
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setVersionsWfId(wf.id)}
              >
                <History className="h-3.5 w-3.5" /> 版本
              </Button>
              {wf.publishedVersionId && wf.status !== 'archived' && (
                <Button asChild size="sm">
                  <Link to={`/workspace?workflowId=${wf.id}`}>运行</Link>
                </Button>
              )}
              {wf.status === 'published' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid={`archive-workflow-${wf.id}`}
                  onClick={() => void handleArchive(wf)}
                >
                  <Archive className="h-3.5 w-3.5" /> 归档
                </Button>
              )}
              {wf.status === 'archived' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid={`restore-workflow-${wf.id}`}
                  onClick={() => void handleRestore(wf)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 恢复
                </Button>
              )}
              {wf.status !== 'published' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid={`delete-workflow-${wf.id}`}
                  onClick={() => setDeleteTarget(wf)}
                  className="text-[var(--destructive)] hover:text-[var(--destructive)]"
                >
                  <Trash2 className="h-3.5 w-3.5" /> 删除
                </Button>
              )}
            </div>
          );
        },
      }),
    ],
    [],
  );

  const handleCreateWorkflow = async () => {
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      const workflowId = `wf_${Date.now().toString(36)}`;
      const dsl = createWorkflowFromTemplate(
        selectedTemplate,
        workflowId,
        newName.trim(),
        newDesc.trim(),
      );
      await studioApi.createWorkflow(dsl);
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
      toast.success('流程已创建');
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      setSelectedTemplate('single_agent');
      navigate(`/studio/${workflowId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '创建流程失败');
    } finally {
      setCreating(false);
    }
  };

  return (
    <ContentLayout
      title="流程中心"
      actions={
        <Button data-testid="create-workflow-btn" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> 新建流程
        </Button>
      }
    >
      <DataTable
        data={data}
        columns={columns}
        isLoading={workflowsQuery.isLoading}
        error={workflowsQuery.error}
        onRetry={() => void workflowsQuery.refetch()}
        searchable
        searchPlaceholder="搜索流程..."
        enableColumnVisibility
        facetedFilters={[
          {
            columnId: 'status',
            title: '状态',
            options: [
              { label: '已发布', value: 'published' },
              { label: '草稿', value: 'draft' },
            ],
          },
        ]}
        emptyTitle="暂无业务流程"
        emptyDescription="点击右上角“新建流程”创建您的第一个多智能体协作流程。"
      />

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="新建协作流程"
        description="选择一个起步模板，创建后进入可视化流程设计器。"
        size="md"
        submitLabel="创建并进入设计器"
        submitting={creating}
        submitDisabled={!newName.trim()}
        submitTestId="confirm-create-workflow-btn"
        onSubmit={() => void handleCreateWorkflow()}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium">选择起步模板</label>
            <div className="grid grid-cols-2 gap-2">
              {WORKFLOW_STARTER_TEMPLATES.map((tpl) => {
                const active = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`wf-template-${tpl.id}`}
                    onClick={() => setSelectedTemplate(tpl.id)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-[var(--primary)] bg-[var(--primary)]/5 ring-1 ring-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)]/40'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--foreground)]">{tpl.title}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[var(--muted-foreground)]">
                      {tpl.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">流程名称</label>
            <Input
              data-testid="new-workflow-name-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例如：通用文档摘要与审校流程"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">流程描述</label>
            <Input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="描述该流程解决的业务问题"
            />
          </div>
        </div>
      </FormDialog>

      <FormDrawer
        open={Boolean(versionsWfId)}
        onOpenChange={(open) => {
          if (!open) setVersionsWfId(null);
        }}
        title={versionDetailQuery.data?.workflow.name ?? '流程发布版本'}
        subtitle={versionsWfId ? `Workflow ID: ${versionsWfId}` : undefined}
      >
        {versionDetailQuery.isLoading ? (
          <div className="text-xs text-[var(--muted-foreground)]">正在加载版本历史...</div>
        ) : (versionDetailQuery.data?.versions.length ?? 0) === 0 ? (
          <EmptyState title="尚未发布任何版本" description="请在流程设计器完成校验后点击发布。" />
        ) : (
          <div className="space-y-2.5">
            {versionDetailQuery.data?.versions.map((v) => {
              const isCurrent =
                versionDetailQuery.data?.workflow.publishedVersionId === v.id;
              return (
                <div
                  key={v.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold">
                      v{v.versionNumber}{' '}
                      <span className="font-mono text-[11px] font-normal text-[var(--muted-foreground)]">
                        ({v.id})
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                      发布于 {formatFullTimestamp(v.createdAt)}
                    </div>
                  </div>
                  {isCurrent && <StatusBadge status="published" label="当前生效" />}
                </div>
              );
            })}
          </div>
        )}
      </FormDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="确认删除流程"
        description={`确定删除流程「${deleteTarget?.name ?? ''}」吗？若该流程已被应用或历史运行引用，系统将拒绝删除并提示改用归档。`}
        confirmLabel="确认删除"
        variant="destructive"
        loading={deleting}
        confirmTestId="confirm-delete-workflow"
        onConfirm={() => handleConfirmDelete()}
      />
    </ContentLayout>
  );
}
