import { Archive, CheckCircle2, History, PauseCircle, RotateCcw, Trash2 } from 'lucide-react';
import type { ApplicationDto } from '@studio/contracts';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities';
import type { ExternalActionContractPreviewDto } from '@/lib/api';
import { formatFullTimestamp } from '@/lib/format-time';
import type { ApplicationLifecycleAction } from '../queries';

interface ApplicationVersionsProps {
  editingApp: ApplicationDto | null;
  publishNote: string;
  saving: boolean;
  lifecycleBusy: boolean;
  actionContractBusy: boolean;
  actionContractPreview: ExternalActionContractPreviewDto | null;
  onPublishNoteChange: (note: string) => void;
  onPublish: () => void;
  onPreviewExternalActions: () => void;
  onPublishExternalActions: () => void;
  onLifecycleAction: (action: ApplicationLifecycleAction) => void;
  onRequestDelete: (app: ApplicationDto) => void;
}

/** 版本与发布管理 Tab：正式版本发布、外部动作契约、生命周期控制与历史版本列表 */
export function ApplicationVersions({
  editingApp,
  publishNote,
  saving,
  lifecycleBusy,
  actionContractBusy,
  actionContractPreview,
  onPublishNoteChange,
  onPublish,
  onPreviewExternalActions,
  onPublishExternalActions,
  onLifecycleAction,
  onRequestDelete,
}: ApplicationVersionsProps) {
  const { capabilities } = useProviderCapabilities();

  if (!editingApp) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-4 text-center text-[var(--muted-foreground)]">
        请先点击底部「创建草稿应用」保存基础配置，随后可在此发布正式版本与管理生命周期。
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="font-medium text-[var(--foreground)]">发布正式版本</div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              发布后锁定不可变版本快照，后续新任务使用最新配置，运行中与历史任务保持原版本快照。
            </p>
          </div>
          <StatusBadge status={editingApp.status} />
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={publishNote}
            onChange={(e) => onPublishNoteChange(e.target.value)}
            placeholder="本次版本发布说明（可选），例如：补充推荐问题与品牌头像"
          />
          <Button
            type="button"
            size="sm"
            data-testid="publish-app-btn"
            disabled={lifecycleBusy || saving}
            onClick={onPublish}
            className="shrink-0 gap-1.5"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {editingApp.publishedAppVersion ? '发布新版本' : '正式发布'}
          </Button>
        </div>
      </div>

      {/* External Action Contract */}
      <div className="space-y-2.5 rounded-xl border border-[var(--border)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="font-medium text-[var(--foreground)]">
              外部动作契约（External Actions）
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              将当前应用绑定的工作流与生命周期控制能力导出为标准动作契约，供主 Agent
              网关发现与调用。
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="preview-external-actions-btn"
            disabled={actionContractBusy}
            onClick={onPreviewExternalActions}
          >
            预览动作契约
          </Button>
          {capabilities.supportsActionPublish && (
            <Button
              type="button"
              size="sm"
              data-testid="publish-external-actions-btn"
              disabled={actionContractBusy}
              onClick={onPublishExternalActions}
            >
              同步发布契约
            </Button>
          )}
        </div>
        {actionContractPreview && (
          <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
              <span>
                格式：{actionContractPreview.targetFormat} · 动作数：
                {actionContractPreview.actionCount}
              </span>
              <span>版本：v{actionContractPreview.version}</span>
            </div>
            <pre className="max-h-48 overflow-auto rounded bg-[var(--background)] p-2 font-mono text-[11px] text-[var(--foreground)]">
              {JSON.stringify(actionContractPreview.contractDocument, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* Lifecycle Operations */}
      <div className="space-y-2 rounded-xl border border-[var(--border)] p-3.5">
        <div className="font-medium text-[var(--foreground)]">生命周期控制</div>
        <p className="text-[11px] text-[var(--muted-foreground)]">
          停用或归档后将禁止发起新对话或新消息，所有历史对话与执行记录完整保留、支持只读回放。
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {editingApp.status === 'published' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="disable-app-btn"
              disabled={lifecycleBusy}
              onClick={() => onLifecycleAction('disable')}
              className="gap-1.5"
            >
              <PauseCircle className="h-3.5 w-3.5" />
              停用应用
            </Button>
          )}
          {(editingApp.status === 'disabled' || editingApp.status === 'archived') && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="restore-app-btn"
              disabled={lifecycleBusy}
              onClick={() => onLifecycleAction('restore')}
              className="gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复启用
            </Button>
          )}
          {editingApp.status !== 'archived' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="archive-app-btn"
              disabled={lifecycleBusy}
              onClick={() => onLifecycleAction('archive')}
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
            data-testid="delete-app-btn"
            disabled={lifecycleBusy}
            onClick={() => onRequestDelete(editingApp)}
            className="gap-1.5 text-[var(--destructive)] hover:text-[var(--destructive)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            删除应用
          </Button>
        </div>
      </div>

      {/* Version History */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 font-medium text-[var(--foreground)]">
          <History className="h-3.5 w-3.5 text-[var(--primary)]" />
          <span>历史发布版本（{(editingApp.versions ?? []).length}）</span>
        </div>
        {(editingApp.versions ?? []).length === 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">尚未发布过正式版本。</p>
        ) : (
          <div className="space-y-1.5">
            {[...(editingApp.versions ?? [])].reverse().map((v) => (
              <div
                key={v.version}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--foreground)]">
                      v{v.version}
                    </span>
                    {editingApp.publishedAppVersion === v.version && (
                      <span className="text-[10px] font-medium text-[var(--success)]">
                        当前线上版本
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
