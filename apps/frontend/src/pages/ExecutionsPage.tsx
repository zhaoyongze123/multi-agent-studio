import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Link } from 'react-router-dom';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx';
import { studioApi, type RunRecord } from '../lib/api.ts';

const columnHelper = createColumnHelper<RunRecord>();

export function ExecutionsPage() {
  const runsQuery = useQuery({
    queryKey: ['runs'],
    queryFn: studioApi.listRuns,
    refetchInterval: 3000,
  });

  const data = runsQuery.data?.runs ?? [];

  const columns = useMemo(
    () => [
      columnHelper.accessor('id', {
        header: 'Run ID',
        cell: (info) => <span className="font-mono font-medium">{info.getValue()}</span>,
      }),
      columnHelper.accessor('workflowId', {
        header: '流程',
        cell: (info) => <span className="font-mono text-[11px]">{info.getValue()}</span>,
      }),
      columnHelper.accessor('status', {
        header: '状态',
        cell: (info) => {
          const st = info.getValue();
          return (
            <Badge
              variant={
                st === 'completed'
                  ? 'success'
                  : st === 'waiting_human'
                    ? 'warning'
                    : st === 'failed'
                      ? 'danger'
                      : 'info'
              }
            >
              {st}
            </Badge>
          );
        },
      }),
      columnHelper.accessor('latestSeq', {
        header: '事件数',
        cell: (info) => <span>{info.getValue()} 条</span>,
      }),
      columnHelper.display({
        id: 'actions',
        header: '操作',
        cell: (info) => {
          const r = info.row.original;
          return (
            <div className="flex gap-1.5">
              <Button asChild variant="outline" size="sm">
                <Link to={`/executions/${r.id}`}>实时监控</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link to={`/replay/${r.id}`}>历史回放</Link>
              </Button>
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
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <h1 className="text-lg font-semibold">执行中心</h1>
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="grid-cols-[1.4fr_1.6fr_1fr_0.8fr_1.4fr]">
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
              <TableRow key={row.id} className="grid-cols-[1.4fr_1.6fr_1fr_0.8fr_1.4fr]">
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
