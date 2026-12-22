import { EmptyState } from '@/components/composite/EmptyState';
import { FormDrawer } from '@/components/composite/FormDrawer';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { formatFullTimestamp } from '@/lib/format-time';
import { useWorkflowDetailQuery } from '../queries';

interface WorkflowVersionsDrawerProps {
  workflowId: string | null;
  onClose: () => void;
}

/** 流程发布版本抽屉：展示已发布版本列表并标记当前生效版本 */
export function WorkflowVersionsDrawer({ workflowId, onClose }: WorkflowVersionsDrawerProps) {
  const versionDetailQuery = useWorkflowDetailQuery(workflowId);

  return (
    <FormDrawer
      open={Boolean(workflowId)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={versionDetailQuery.data?.workflow.name ?? '流程发布版本'}
      subtitle={workflowId ? `Workflow ID: ${workflowId}` : undefined}
    >
      {versionDetailQuery.isLoading ? (
        <div className="text-xs text-[var(--muted-foreground)]">正在加载版本历史...</div>
      ) : (versionDetailQuery.data?.versions.length ?? 0) === 0 ? (
        <EmptyState title="尚未发布任何版本" description="请在流程设计器完成校验后点击发布。" />
      ) : (
        <div className="space-y-2.5">
          {versionDetailQuery.data?.versions.map((v) => {
            const isCurrent = versionDetailQuery.data?.workflow.publishedVersionId === v.id;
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
  );
}
