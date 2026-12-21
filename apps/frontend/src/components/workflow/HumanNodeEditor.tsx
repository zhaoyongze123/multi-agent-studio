import { lazy, Suspense } from 'react';
import type { WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';
import { syncInstructionRefs } from '../../lib/dsl-utils.ts';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { Skeleton } from '../ui/skeleton.tsx';
import { BindingRecordEditor, type BindingRow } from './BindingRecordEditor.tsx';
import { VariablePicker, type AvailableVariable } from './VariablePicker.tsx';
import { VariableSchemaEditor } from './VariableSchemaEditor.tsx';

const InstructionEditor = lazy(() =>
  import('../editor/InstructionEditor.tsx').then((m) => ({ default: m.InstructionEditor })),
);

export type HumanNodeConfig = Extract<WorkflowNode, { type: 'human' }>['config'];

export interface HumanNodeEditorProps {
  nodeId: string;
  dsl: WorkflowDSL;
  config: HumanNodeConfig;
  availableVariables: AvailableVariable[];
  onChange: (next: HumanNodeConfig) => void;
}

/**
 * L3 HumanNodeEditor: 配置人工介入节点的交互类型、提示语、表单字段、上下文绑定与超时动作。
 */
export function HumanNodeEditor({
  nodeId,
  dsl,
  config,
  availableVariables,
  onChange,
}: HumanNodeEditorProps) {
  const promptText =
    config.promptTemplate?.kind === 'template' ? config.promptTemplate.template : '';

  const handlePromptChange = (text: string) => {
    const refs = syncInstructionRefs(text, dsl, nodeId);
    onChange({
      ...config,
      promptTemplate: text.trim() ? { kind: 'template', template: text, refs } : undefined,
    });
  };

  const contextRows: BindingRow[] = Object.entries(config.contextBindings).map(([key, value]) => ({
    key,
    value,
  }));

  return (
    <div className="space-y-4" data-testid="human-node-editor">
      <div>
        <label className="mb-1.5 block font-medium text-[var(--foreground)]">
          交互类型 (interactionType)
        </label>
        <Select
          value={config.interactionType}
          onValueChange={(val) =>
            onChange({ ...config, interactionType: val as HumanNodeConfig['interactionType'] })
          }
        >
          <SelectTrigger data-testid="human-interaction-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="approve">审批确认 (approve)</SelectItem>
            <SelectItem value="form_input">表单填报 (form_input)</SelectItem>
            <SelectItem value="select_action">选项决策 (select_action)</SelectItem>
            <SelectItem value="review_artifact">产物审阅 (review_artifact)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="font-medium">人工提示语模板 (promptTemplate)</span>
          <VariablePicker
            variables={availableVariables}
            onSelect={(token) =>
              handlePromptChange(
                `${promptText}${promptText.endsWith('\n') || !promptText ? '' : ' '}{{${token}}}`,
              )
            }
          />
        </div>
        <Suspense fallback={<Skeleton className="h-24 w-full rounded-md" />}>
          <InstructionEditor
            value={promptText}
            variables={availableVariables}
            onChange={handlePromptChange}
          />
        </Suspense>
      </div>

      <VariableSchemaEditor
        title="人工审批表单字段 (formSchema)"
        variables={config.formSchema}
        onChange={(formSchema) => onChange({ ...config, formSchema })}
        testIdPrefix="human-form-schema"
      />

      <BindingRecordEditor
        title="上下文展示绑定 (contextBindings)"
        rows={contextRows}
        availableVariables={availableVariables}
        onChange={(rows) => {
          const next: Record<string, (typeof rows)[number]['value']> = {};
          for (const r of rows) {
            if (r.key.trim()) next[r.key.trim()] = r.value;
          }
          onChange({ ...config, contextBindings: next });
        }}
        testIdPrefix="human-context-bindings"
      />

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            超时时间 (秒)
          </label>
          <Input
            type="number"
            min={10}
            max={2_592_000}
            value={config.timeoutSeconds}
            onChange={(e) =>
              onChange({
                ...config,
                timeoutSeconds: Math.min(2_592_000, Math.max(10, Number(e.target.value) || 86_400)),
              })
            }
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            超时处理动作
          </label>
          <Select
            value={config.timeoutAction}
            onValueChange={(val) =>
              onChange({ ...config, timeoutAction: val as HumanNodeConfig['timeoutAction'] })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="escalate">升级提醒 (escalate)</SelectItem>
              <SelectItem value="reject">自动驳回 (reject)</SelectItem>
              <SelectItem value="auto_continue">自动放行 (auto_continue)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
