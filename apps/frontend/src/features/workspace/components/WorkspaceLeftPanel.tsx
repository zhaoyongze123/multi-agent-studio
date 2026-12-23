import { ExternalLink } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import type { RunSnapshot } from '@studio/contracts';
import { resolveWorkflowInputs, type WorkflowDSL } from '@studio/workflow-dsl';
import { TaskProgressList } from '@/components/blocks/ai-elements/TaskProgressList';
import { DynamicSchemaForm } from '@/components/composite/DynamicSchemaForm';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { StreamConnectionState } from '@/hooks/useRunStream';
import type { WorkflowRecord } from '@/lib/api';

export interface WorkspaceLeftPanelProps {
  publishedWorkflows: WorkflowRecord[];
  selectedWorkflow: WorkflowRecord | undefined;
  selectedWorkflowId: string;
  onSelectWorkflow: (workflowId: string) => void;
  publishedDsl: WorkflowDSL | null;
  submittingRun: boolean;
  onStartRun: (values: Record<string, unknown>) => void | Promise<void>;
  isWorkflowsError: boolean;
  workflowsError: unknown;
  onRetryWorkflows: () => void;
  streamError: Error | null;
  onRetryStream: () => void;
  activeRunId: string | null;
  runStatus: string | undefined;
  appliedSeq: number;
  artifactCount: number;
  connectionState: StreamConnectionState;
  displayDsl: WorkflowDSL | null;
  snapshot: RunSnapshot | null;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}

/**
 * 工作台左侧任务提交面板：选择已发布流程、渲染动态入参表单、展示运行状态与任务队列。
 */
export function WorkspaceLeftPanel({
  publishedWorkflows,
  selectedWorkflow,
  selectedWorkflowId,
  onSelectWorkflow,
  publishedDsl,
  submittingRun,
  onStartRun,
  isWorkflowsError,
  workflowsError,
  onRetryWorkflows,
  streamError,
  onRetryStream,
  activeRunId,
  runStatus,
  appliedSeq,
  artifactCount,
  connectionState,
  displayDsl,
  snapshot,
  selectedNodeId,
  onSelectNode,
}: WorkspaceLeftPanelProps) {
  return (
    <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-r border-[var(--border)] bg-[var(--card)] p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-sm font-semibold">协作工作台</h1>
        {selectedWorkflow?.publishedVersionNumber && (
          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
            v{selectedWorkflow.publishedVersionNumber}
          </span>
        )}
      </div>

      <div className="mt-4 space-y-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium">选择已发布流程</label>
          <Select value={selectedWorkflowId} onValueChange={onSelectWorkflow}>
            <SelectTrigger data-testid="workspace-workflow-select">
              <SelectValue placeholder="请选择业务流程" />
            </SelectTrigger>
            <SelectContent>
              {publishedWorkflows.map((wf) => (
                <SelectItem key={wf.id} value={wf.id}>
                  {wf.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isWorkflowsError ? (
          <ErrorState error={workflowsError} onRetry={onRetryWorkflows} />
        ) : publishedDsl ? (
          <DynamicSchemaForm
            fields={resolveWorkflowInputs(publishedDsl)}
            submitLabel="启动协作执行"
            submitting={submittingRun}
            onSubmit={onStartRun}
            testIdPrefix="workspace-input"
            submitTestId="workspace-submit-btn"
          />
        ) : (
          <EmptyState title="暂无已发布流程" description="请先在流程中心发布至少一个流程" />
        )}

        {streamError && (
          <ErrorState title="实时流连接异常" error={streamError} onRetry={onRetryStream} />
        )}

        {activeRunId && runStatus && (
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[11px]">{activeRunId}</span>
              <StatusBadge data-testid="workspace-run-status" status={runStatus} />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
              <span>
                事件 {appliedSeq} 条 · 产物 {artifactCount} 份
              </span>
              <StatusBadge status={connectionState} />
            </div>
            <Link
              to="/executions/$runId" params={{ runId: activeRunId }}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--primary)] hover:underline"
            >
              打开实时监控详情 <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        )}

        {activeRunId && displayDsl && (
          <TaskProgressList
            dsl={displayDsl}
            snapshot={snapshot}
            selectedNodeId={selectedNodeId}
            onSelectNode={onSelectNode}
          />
        )}
      </div>
    </aside>
  );
}
