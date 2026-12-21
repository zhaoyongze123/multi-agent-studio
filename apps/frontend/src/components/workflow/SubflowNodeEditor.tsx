import type { WorkflowNode } from '@studio/workflow-dsl';
import type { WorkflowRecord } from '../../lib/api.ts';
import { Checkbox } from '../ui/checkbox.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { BindingRecordEditor, type BindingRow } from './BindingRecordEditor.tsx';
import type { AvailableVariable } from './VariablePicker.tsx';

export type SubflowNodeConfig = Extract<WorkflowNode, { type: 'subflow' }>['config'];

export interface SubflowNodeEditorProps {
  currentWorkflowId: string;
  config: SubflowNodeConfig;
  workflows: WorkflowRecord[];
  availableVariables: AvailableVariable[];
  onChange: (next: SubflowNodeConfig) => void;
}

/**
 * L3 SubflowNodeEditor: 选择目标子工作流、版本、输入参数映射与人工挂起透传策略。
 */
export function SubflowNodeEditor({
  currentWorkflowId,
  config,
  workflows,
  availableVariables,
  onChange,
}: SubflowNodeEditorProps) {
  const selectableWorkflows = workflows.filter((w) => w.id !== currentWorkflowId);
  const inputRows: BindingRow[] = Object.entries(config.inputBindings).map(([key, value]) => ({
    key,
    value,
  }));

  return (
    <div className="space-y-4" data-testid="subflow-node-editor">
      <div>
        <label className="mb-1.5 block font-medium text-[var(--foreground)]">
          目标子工作流 (targetWorkflowId)
        </label>
        {selectableWorkflows.length > 0 ? (
          <Select
            value={config.targetWorkflowId}
            onValueChange={(val) => {
              const wf = selectableWorkflows.find((w) => w.id === val);
              onChange({
                ...config,
                targetWorkflowId: val,
                targetVersionId: wf?.publishedVersionId ?? config.targetVersionId,
              });
            }}
          >
            <SelectTrigger data-testid="subflow-target-select">
              <SelectValue placeholder="选择要调用的工作流" />
            </SelectTrigger>
            <SelectContent>
              {selectableWorkflows.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name} ({w.id})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Input
            value={config.targetWorkflowId}
            onChange={(e) => onChange({ ...config, targetWorkflowId: e.target.value })}
            placeholder="输入目标 workflowId"
            className="font-mono text-[11px]"
          />
        )}
      </div>

      <div>
        <label className="mb-1.5 block font-medium text-[var(--foreground)]">
          指定发布版本 ID (可选)
        </label>
        <Input
          value={config.targetVersionId ?? ''}
          onChange={(e) =>
            onChange({ ...config, targetVersionId: e.target.value.trim() || undefined })
          }
          placeholder="留空则使用目标工作流最新已发布版本"
          className="font-mono text-[11px]"
        />
      </div>

      <BindingRecordEditor
        title="子流程输入映射 (inputBindings)"
        rows={inputRows}
        availableVariables={availableVariables}
        onChange={(rows) => {
          const next: Record<string, (typeof rows)[number]['value']> = {};
          for (const r of rows) {
            if (r.key.trim()) next[r.key.trim()] = r.value;
          }
          onChange({ ...config, inputBindings: next });
        }}
        testIdPrefix="subflow-input-bindings"
      />

      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3 text-xs">
        <Checkbox
          checked={config.propagateHumanPause}
          onCheckedChange={(checked) =>
            onChange({ ...config, propagateHumanPause: Boolean(checked) })
          }
        />
        <span>子流程进入人工审批时透传挂起父流程 (propagateHumanPause)</span>
      </label>
    </div>
  );
}
