import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ExecutionPolicy } from '@studio/workflow-dsl';
import { Checkbox } from '../ui/checkbox.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';

export interface ExecutionPolicyEditorProps {
  policy: ExecutionPolicy;
  onChange: (next: ExecutionPolicy) => void;
}

const RETRY_REASONS: Array<{
  value: ExecutionPolicy['retry']['retryOn'][number];
  label: string;
}> = [
  { value: 'timeout', label: '超时 (timeout)' },
  { value: 'network', label: '网络异常 (network)' },
  { value: 'rate_limit', label: '限流 (rate_limit)' },
  { value: 'schema_invalid', label: '输出校验失败 (schema_invalid)' },
];

/**
 * L3 ExecutionPolicyEditor: 编辑 Agent/Supervisor 节点的超时、重试、错误处理与副作用等级。
 */
export function ExecutionPolicyEditor({ policy, onChange }: ExecutionPolicyEditorProps) {
  const [expanded, setExpanded] = useState(false);

  const toggleRetryOn = (reason: ExecutionPolicy['retry']['retryOn'][number]) => {
    const exists = policy.retry.retryOn.includes(reason);
    const nextRetryOn = exists
      ? policy.retry.retryOn.filter((r) => r !== reason)
      : [...policy.retry.retryOn, reason];
    onChange({
      ...policy,
      retry: { ...policy.retry, retryOn: nextRetryOn },
    });
  };

  return (
    <div
      className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3"
      data-testid="execution-policy-editor"
    >
      <button
        type="button"
        className="flex w-full items-center justify-between text-left text-xs font-medium text-[var(--foreground)]"
        onClick={() => setExpanded((v) => !v)}
        data-testid="execution-policy-toggle"
      >
        <span>执行与容错策略 (ExecutionPolicy)</span>
        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
          <span>
            {Math.round(policy.timeoutMs / 1000)}s · 重试 {policy.retry.maxAttempts} 次
          </span>
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </span>
      </button>

      {expanded && (
        <div className="space-y-2.5 border-t border-[var(--border)] pt-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                超时时间 (ms)
              </label>
              <Input
                type="number"
                min={1000}
                max={3_600_000}
                step={1000}
                value={policy.timeoutMs}
                onChange={(e) =>
                  onChange({
                    ...policy,
                    timeoutMs: Math.max(1000, Number(e.target.value) || 120_000),
                  })
                }
                data-testid="execution-policy-timeout"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                最大尝试次数
              </label>
              <Input
                type="number"
                min={1}
                max={10}
                value={policy.retry.maxAttempts}
                onChange={(e) =>
                  onChange({
                    ...policy,
                    retry: {
                      ...policy.retry,
                      maxAttempts: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                    },
                  })
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                退避策略
              </label>
              <Select
                value={policy.retry.backoff}
                onValueChange={(val) =>
                  onChange({
                    ...policy,
                    retry: { ...policy.retry, backoff: val as 'fixed' | 'exponential' },
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="exponential">指数退避 (exponential)</SelectItem>
                  <SelectItem value="fixed">固定间隔 (fixed)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                初始退避 (ms)
              </label>
              <Input
                type="number"
                min={100}
                max={60_000}
                step={100}
                value={policy.retry.initialDelayMs}
                onChange={(e) =>
                  onChange({
                    ...policy,
                    retry: {
                      ...policy.retry,
                      initialDelayMs: Math.max(100, Number(e.target.value) || 1000),
                    },
                  })
                }
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
              触发重试条件
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {RETRY_REASONS.map((r) => (
                <label key={r.value} className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <Checkbox
                    checked={policy.retry.retryOn.includes(r.value)}
                    onCheckedChange={() => toggleRetryOn(r.value)}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                异常降级策略
              </label>
              <Select
                value={policy.onError}
                onValueChange={(val) =>
                  onChange({ ...policy, onError: val as ExecutionPolicy['onError'] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fail_workflow">失败终止 (fail_workflow)</SelectItem>
                  <SelectItem value="continue_with_error">带错继续 (continue_with_error)</SelectItem>
                  <SelectItem value="route_error_edge">走异常边 (route_error_edge)</SelectItem>
                  <SelectItem value="escalate_human">升级人工 (escalate_human)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                副作用等级
              </label>
              <Select
                value={policy.sideEffectLevel}
                onValueChange={(val) =>
                  onChange({
                    ...policy,
                    sideEffectLevel: val as ExecutionPolicy['sideEffectLevel'],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="read_only">只读 (read_only)</SelectItem>
                  <SelectItem value="mutating">写操作 (mutating)</SelectItem>
                  <SelectItem value="external_action">外部动作 (external_action)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
