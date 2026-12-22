import type { WorkflowToolConfig } from '@studio/contracts';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { WorkflowRecord } from '@/lib/api';

interface WorkflowBindingFormProps {
  workflows: WorkflowRecord[];
  workflowId: string;
  boundWorkflowIds: string[];
  workflowToolConfigs: Record<string, WorkflowToolConfig>;
  expandedToolWfId: string | null;
  onPrimaryWorkflowChange: (nextId: string) => void;
  onToggleWorkflow: (wfId: string) => void;
  onExpandedToolWfChange: (wfId: string | null) => void;
  onToolConfigChange: (wfId: string, patch: Partial<WorkflowToolConfig>) => void;
}

/** 工作流能力 Tab：主工作流选择、可编排能力多选与工具别名/说明配置 */
export function WorkflowBindingForm({
  workflows,
  workflowId,
  boundWorkflowIds,
  workflowToolConfigs,
  expandedToolWfId,
  onPrimaryWorkflowChange,
  onToggleWorkflow,
  onExpandedToolWfChange,
  onToolConfigChange,
}: WorkflowBindingFormProps) {
  return (
    <>
      <div className="space-y-1.5">
        <span className="font-medium text-[var(--foreground)]">默认主工作流</span>
        <Select value={workflowId} onValueChange={onPrimaryWorkflowChange}>
          <SelectTrigger data-testid="app-primary-workflow-select">
            <SelectValue placeholder="选择主工作流" />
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
        <span className="font-medium text-[var(--foreground)]">可编排工作流能力集合（多选）</span>
        <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3">
          {workflows.map((wf) => {
            const isPrimary = wf.id === workflowId;
            const checked = isPrimary || boundWorkflowIds.includes(wf.id);
            const isToolExpanded = checked && expandedToolWfId === wf.id;
            const toolCfg = workflowToolConfigs[wf.id] ?? {};
            return (
              <div
                key={wf.id}
                className="rounded border border-transparent bg-[var(--card)]/70 p-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={checked}
                      disabled={isPrimary}
                      onCheckedChange={() => onToggleWorkflow(wf.id)}
                    />
                    <span className="font-medium text-[var(--foreground)]">{wf.name}</span>
                    {!wf.publishedVersionId && (
                      <span className="text-[10px] text-[var(--warning)]">未发布</span>
                    )}
                    {wf.status === 'archived' && (
                      <span className="text-[10px] text-[var(--destructive)]">已归档</span>
                    )}
                  </label>
                  <div className="flex items-center gap-2">
                    {isPrimary && (
                      <span className="text-[10px] text-[var(--muted-foreground)]">主工作流</span>
                    )}
                    {checked && (
                      <button
                        type="button"
                        className="text-[11px] text-[var(--primary)] hover:underline"
                        onClick={() => onExpandedToolWfChange(isToolExpanded ? null : wf.id)}
                        data-testid={`app-tool-cfg-toggle-${wf.id}`}
                      >
                        {isToolExpanded ? '收起工具说明' : '工具别名/说明'}
                      </button>
                    )}
                  </div>
                </div>
                {isToolExpanded && (
                  <div className="mt-2 space-y-1.5 border-t border-[var(--border)] pt-2">
                    <Input
                      value={toolCfg.toolAlias ?? ''}
                      onChange={(e) => onToolConfigChange(wf.id, { toolAlias: e.target.value })}
                      placeholder="工具别名（英文标识，如 start_contract_review）"
                      className="h-7 font-mono text-[11px]"
                      data-testid={`app-tool-alias-${wf.id}`}
                    />
                    <Input
                      value={toolCfg.toolDescription ?? ''}
                      onChange={(e) =>
                        onToolConfigChange(wf.id, { toolDescription: e.target.value })
                      }
                      placeholder="调用说明（供主 Agent 识别何时调用该工作流）"
                      className="h-7 text-[11px]"
                      data-testid={`app-tool-desc-${wf.id}`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
