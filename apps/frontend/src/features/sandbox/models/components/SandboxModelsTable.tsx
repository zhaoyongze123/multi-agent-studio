import { DataTable } from '@/components/composite/DataTable';
import type { SandboxModelConfigViewDto } from '../api';
import { useSandboxModelsColumns } from './SandboxModelsColumns';

interface SandboxModelsTableProps {
  data: SandboxModelConfigViewDto[];
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  onEdit: (model: SandboxModelConfigViewDto) => void;
  onDelete: (model: SandboxModelConfigViewDto) => void;
}

export function SandboxModelsTable({
  data,
  isLoading,
  error,
  onRetry,
  onEdit,
  onDelete,
}: SandboxModelsTableProps) {
  const columns = useSandboxModelsColumns({ onEdit, onDelete });

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      searchable
      searchPlaceholder="搜索模型配置名称或模型标识..."
      emptyTitle="暂无模型配置"
      emptyDescription="创建一个可复用的模型配置供 Native Agent 引用。"
    />
  );
}
