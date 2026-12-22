import { Archive, CheckCircle2, History, PauseCircle, RotateCcw, Trash2 } from 'lucide-react';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatFullTimestamp } from '@/lib/format-time';
import { resolveAgentStatus } from '../adapters';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 版本与发布 Tab：发布新版本、生命周期与引用保护、历史版本记录 */
export function AgentVersionsTab() {
  const {
    editing,
    values,
    setField,
    saving,
    lifecycleBusy,
    handlePublishAgent,
    handleLifecycle,
    setDeleteTarget,
  } = useSandboxAgents();

  if (!editing) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-4 text-center text-[var(--muted-foreground)]">
        请先点击「创建草稿 Agent」，保存后即可在此发布正式版本并暴露给 Studio 编排引用。
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="font-medium text-[var(--foreground)]">发布新版本</div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              发布后冻结版本快照并向 Studio 开放调用；历史执行记录始终保留执行当下的头像与版本信息。
            </p>
          </div>
          <StatusBadge status={resolveAgentStatus(editing)} />
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={values.publishNote}
            onChange={(e) => setField('publishNote', e.target.value)}
            placeholder="版本说明（可选），例如：升级核验规则与工具授权"
          />
          <Button
            type="button"
            size="sm"
            data-testid="publish-agent-btn"
            disabled={lifecycleBusy || saving}
            onClick={() => void handlePublishAgent()}
            className="shrink-0 gap-1.5"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            发布版本
          </Button>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--border)] p-3.5">
        <div className="font-medium text-[var(--foreground)]">生命周期与引用保护</div>
        <p className="text-[11px] text-[var(--muted-foreground)]">
          停用、归档或删除前服务端会自动检查 Studio 应用与工作流引用；若仍被引用将返回 409
          冲突保护，历史记录不受影响。
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {resolveAgentStatus(editing) === 'published' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="drawer-disable-agent-btn"
              disabled={lifecycleBusy}
              onClick={() => void handleLifecycle(editing, 'disable')}
              className="gap-1.5"
            >
              <PauseCircle className="h-3.5 w-3.5" />
              停用 Agent
            </Button>
          )}
          {(resolveAgentStatus(editing) === 'disabled' ||
            resolveAgentStatus(editing) === 'archived') && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={lifecycleBusy}
              onClick={() => void handleLifecycle(editing, 'restore')}
              className="gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复启用
            </Button>
          )}
          {resolveAgentStatus(editing) !== 'archived' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={lifecycleBusy}
              onClick={() => void handleLifecycle(editing, 'archive')}
              className="gap-1.5"
            >
              <Archive className="h-3.5 w-3.5" />
              归档
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={lifecycleBusy}
            onClick={() => setDeleteTarget(editing)}
            className="gap-1.5 text-[var(--destructive)] hover:text-[var(--destructive)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            删除 Agent
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
          <History className="h-3.5 w-3.5 text-[var(--primary)]" />
          <span>历史版本记录（{(editing.versions ?? []).length}）</span>
        </div>
        {(editing.versions ?? []).length === 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">暂无已发布版本。</p>
        ) : (
          <div className="space-y-1.5">
            {[...(editing.versions ?? [])].reverse().map((v) => (
              <div
                key={v.version}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--foreground)]">
                      v{v.version}
                    </span>
                    {editing.publishedVersion === v.version && (
                      <span className="text-[10px] font-medium text-[var(--success)]">
                        当前生效版本
                      </span>
                    )}
                  </div>
                  {v.note && (
                    <div className="text-[11px] text-[var(--muted-foreground)]">{v.note}</div>
                  )}
                </div>
                <div className="shrink-0 text-right text-[11px] text-[var(--muted-foreground)]">
                  <div>{v.publishedBy}</div>
                  <div>{formatFullTimestamp(v.publishedAt)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
