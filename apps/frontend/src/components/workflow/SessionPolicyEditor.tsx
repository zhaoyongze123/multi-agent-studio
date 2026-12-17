import type { SessionPolicy } from '@studio/workflow-dsl';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';

export interface SessionPolicyEditorProps {
  policy: SessionPolicy;
  onChange: (next: SessionPolicy) => void;
}

/**
 * L3 SessionPolicyEditor: 编辑 Agent 节点的 Session 上下文隔离与并发策略。
 */
export function SessionPolicyEditor({ policy, onChange }: SessionPolicyEditorProps) {
  return (
    <div className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3">
      <div className="text-xs font-medium text-[var(--foreground)]">Session 上下文策略</div>

      <div>
        <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">复用模式</label>
        <Select
          value={policy.mode}
          onValueChange={(val) => onChange({ ...policy, mode: val as SessionPolicy['mode'] })}
        >
          <SelectTrigger data-testid="inspector-session-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="reuse_within_run">当前 Run 节点内复用 (reuse_within_run)</SelectItem>
            <SelectItem value="new_per_attempt">每次执行新建会话 (new_per_attempt)</SelectItem>
            <SelectItem value="reuse_by_key">按业务键跨 Run 复用 (reuse_by_key)</SelectItem>
            <SelectItem value="inherit_workspace">继承工作台对话 (inherit_workspace)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">并发保护</label>
          <Select
            value={policy.concurrencyMode}
            onValueChange={(val) =>
              onChange({
                ...policy,
                concurrencyMode: val as SessionPolicy['concurrencyMode'],
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="queue">串行排队 (queue)</SelectItem>
              <SelectItem value="fork_ephemeral">冲突分叉 (fork_ephemeral)</SelectItem>
              <SelectItem value="reject">冲突拒绝 (reject)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">隔离边界</label>
          <Select
            value={policy.isolationBoundary}
            onValueChange={(val) =>
              onChange({
                ...policy,
                isolationBoundary: val as SessionPolicy['isolationBoundary'],
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="run">Run 级隔离</SelectItem>
              <SelectItem value="user">User 级隔离</SelectItem>
              <SelectItem value="tenant">Tenant 级隔离</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {policy.mode === 'reuse_by_key' && (
        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            业务键表达式
          </label>
          <Input
            value={
              policy.sessionKeyExpr?.kind === 'expr' ? policy.sessionKeyExpr.expression : ''
            }
            onChange={(e) =>
              onChange({
                ...policy,
                sessionKeyExpr: { kind: 'expr', lang: 'feel', expression: e.target.value },
              })
            }
            placeholder="例如：start.batchId"
            className="font-mono text-[11px]"
          />
        </div>
      )}
    </div>
  );
}
