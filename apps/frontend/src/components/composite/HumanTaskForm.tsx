import { useMemo, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { HumanTaskDto } from '@studio/contracts';
import type { VariableDef } from '@studio/workflow-dsl';
import { DynamicSchemaForm } from './DynamicSchemaForm.tsx';

export interface HumanTaskFormProps {
  task: HumanTaskDto;
  onResolve: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  testIdPrefix?: string;
  submitTestId?: string;
}

const FALLBACK_FIELDS: VariableDef[] = [
  { key: 'decision', type: 'string', required: true, description: '处理结论' },
  { key: 'comment', type: 'string', required: false, description: '处理备注' },
];

/**
 * L3 HumanTaskForm: 统一人工介入表单（严格绑定 taskId/runId，一次性提交保护 + Toast 反馈）。
 */
export function HumanTaskForm({
  task,
  onResolve,
  testIdPrefix,
  submitTestId,
}: HumanTaskFormProps) {
  const [submitting, setSubmitting] = useState(false);

  const fields = useMemo<VariableDef[]>(() => {
    if (task.formSchema.length > 0) {
      return task.formSchema.map((f) => ({
        key: f.key,
        type: (f.type as VariableDef['type']) || 'string',
        required: f.required,
        description: f.description,
      }));
    }
    return FALLBACK_FIELDS;
  }, [task.formSchema]);

  const defaultValues = useMemo<Record<string, unknown>>(() => {
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.type === 'boolean') {
        out[f.key] = true;
      } else if (f.key === 'decision') {
        out[f.key] = '人工确认通过并放行';
      } else if (f.key === 'comment') {
        out[f.key] = '已核对业务上下文';
      }
    }
    return out;
  }, [fields]);

  const handleSubmit = async (values: Record<string, unknown>) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onResolve(task.taskId, values);
      toast.success('人工处理已提交，流程恢复执行');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '提交人工处理失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="human-task-panel"
      className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--warning)]">
          <UserCheck className="h-4 w-4" />
          <span>等待人工介入处理</span>
        </div>
        <span className="font-mono text-[10px] text-[var(--muted-foreground)]">{task.runId}</span>
      </div>
      <p className="mt-1.5 text-xs text-[var(--foreground)]">{task.prompt}</p>
      <div className="mt-3">
        <DynamicSchemaForm
          fields={fields}
          defaultValues={defaultValues}
          submitLabel="确认处理并恢复流程"
          submitVariant="success"
          submitting={submitting}
          onSubmit={handleSubmit}
          testIdPrefix={testIdPrefix ?? `inbox-input-${task.taskId}`}
          submitTestId={submitTestId ?? `inbox-resolve-${task.taskId}`}
        />
      </div>
    </div>
  );
}
