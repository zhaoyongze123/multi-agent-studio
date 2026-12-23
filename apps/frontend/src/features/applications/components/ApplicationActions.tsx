import { Plus } from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import type { ApplicationDto } from '@studio/contracts';
import { Button } from '@/components/ui/button';

/** 页面顶部主操作：新建应用 */
export function ApplicationsPrimaryButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      data-testid="create-app-btn"
      onClick={onClick}
      className="gap-1.5"
    >
      <Plus className="h-4 w-4" />
      新建应用
    </Button>
  );
}

interface ApplicationFooterActionsProps {
  editingApp: ApplicationDto | null;
  saving: boolean;
  lifecycleBusy: boolean;
  canSave: boolean;
  onClose: () => void;
  onSave: () => void;
}

/** 配置抽屉底部操作栏：试聊/运行记录跳转、关闭与保存草稿 */
export function ApplicationFooterActions({
  editingApp,
  saving,
  lifecycleBusy,
  canSave,
  onClose,
  onSave,
}: ApplicationFooterActionsProps) {
  return (
    <div className="flex w-full items-center justify-between gap-2">
      <div className="text-[11px] text-[var(--muted-foreground)]">
        {editingApp?.status === 'published'
          ? '保存草稿不会影响正在使用的线上版本'
          : '修改将直接保存至当前草稿'}
      </div>
      <div className="flex items-center gap-2">
        {editingApp && (
          <>
            <Button asChild variant="outline" size="sm">
              <a href={`/apps/${editingApp.id}/chat`} data-testid="app-test-chat-btn">
                试聊联调
              </a>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/executions" data-testid="app-runs-link">
                运行记录
              </Link>
            </Button>
          </>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving || lifecycleBusy}
          onClick={onClose}
        >
          关闭
        </Button>
        <Button
          type="button"
          size="sm"
          data-testid="save-app-btn"
          disabled={saving || lifecycleBusy || !canSave}
          onClick={onSave}
        >
          {saving ? '保存中...' : editingApp ? '保存草稿' : '创建草稿应用'}
        </Button>
      </div>
    </div>
  );
}
