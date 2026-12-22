import { DataTable } from '@/components/composite/DataTable';
import { ErrorState } from '@/components/composite/ErrorState';
import type { SandboxModelConfigViewDto } from '../api';
import { useSandboxModelsColumns } from './SandboxModelsColumns';

interface SandboxModelsTableProps {
  data: SandboxModelConfigViewDto[];
  error: Error | null;
  onRetry: () => void;
  onEdit: (model: SandboxModelConfigViewDto) => void;
  onDelete: (model: SandboxModelConfigViewDto) => void;
}

export function SandboxModelsTable({
  data,
  error,
  onRetry,
  onEdit,
  onDelete,
}: SandboxModelsTableProps) {
  const columns = useSandboxModelsColumns({ onEdit, onDelete });

  return (
    <>
      {error && <ErrorState error={error} onRetry={onRetry} />}

      <DataTable
        columns={columns}
        data={data}
        searchable
        searchPlaceholder="搜索模型配置名称或模型标识..."
        emptyTitle="暂无模型配置"
        emptyDescription="创建一个可复用的模型配置供 Sandbox Agent 引用。"
      />
    </>
  );
}
