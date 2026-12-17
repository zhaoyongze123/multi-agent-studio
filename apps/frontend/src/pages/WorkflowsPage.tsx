import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Plus, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '../components/ui/dialog.tsx';
import { Input } from '../components/ui/input.tsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx';
import { studioApi, type WorkflowRecord } from '../lib/api.ts';
import { createBlankWorkflowDsl } from '../lib/dsl-utils.ts';

const columnHelper = createColumnHelper<WorkflowRecord>();

export function WorkflowsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [globalFilter, setGlobalFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const workflowsQuery = useQuery({ queryKey: ['workflows'], queryFn: studioApi.listWorkflows });
  const data = workflowsQuery.data?.workflows ?? [];

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', {
        header: '流程名称',
        cell: (info) => (
          <div>
            <div className="font-medium text-[var(--foreground)]">{info.getValue()}</div>
            <div className="truncate text-[11px] text-[var(--muted-foreground)]">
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
        header: '状态',
        cell: (info) => (
          <Badge variant={info.getValue() === 'published' ? 'success' : 'default'}>
            {info.getValue()}
          </Badge>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: '操作',
        cell: (info) => {
          const wf = info.row.original;
          return (
            <div className="flex items-center gap-1.5">
              <Button asChild variant="outline" size="sm">
                <Link to={`/studio/${wf.id}`}>设计器</Link>
              </Button>
              {wf.publishedVersionId && (
                <Button asChild size="sm">
                  <Link to={`/workspace?workflowId=${wf.id}`}>运行</Link>
                </Button>
              )}
            </div>
          );
        },
      }),
    ],
    [],
  );

  const table = useReactTable({
    data,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const handleCreateWorkflow = async () => {
    if (!newName.trim()) return;
    const workflowId = `wf_${Date.now().toString(36)}`;
    const dsl = createBlankWorkflowDsl(workflowId, newName.trim(), newDesc.trim());
    await studioApi.createWorkflow(dsl);
    await queryClient.invalidateQueries({ queryKey: ['workflows'] });
    setCreateOpen(false);
    setNewName('');
    setNewDesc('');
    navigate(`/studio/${workflowId}`);
  };

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">流程中心</h1>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
              <Input
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
                placeholder="搜索流程..."
                className="pl-8"
              />
            </div>

            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger asChild>
                <Button data-testid="create-workflow-btn" size="sm">
                  <Plus className="h-3.5 w-3.5" /> 新建流程
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>新建多智能体协作流程</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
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
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" onClick={() => setCreateOpen(false)}>
                      取消
                    </Button>
                    <Button data-testid="confirm-create-workflow-btn" onClick={handleCreateWorkflow}>
                      创建并进入设计器
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="grid-cols-[2.5fr_1fr_1fr_1.5fr]">
                {hg.headers.map((header) => (
                  <TableHead key={header.id}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} className="grid-cols-[2.5fr_1fr_1fr_1.5fr]">
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
