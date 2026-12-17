import { FlaskConical, Play, Redo2, Save, Undo2, UploadCloud } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/composite/StatusBadge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Hint } from '../../components/ui/tooltip.tsx';

export interface StudioToolbarProps {
  workflowId: string;
  workflowName: string;
  valid: boolean;
  issueCount: number;
  canUndo: boolean;
  canRedo: boolean;
  saving?: boolean;
  publishing?: boolean;
  testOpen?: boolean;
  statusMsg?: string;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onPublish: () => void;
  onToggleTest?: () => void;
}

/**
 * Studio 顶部工具栏：流程名称、校验状态、撤销重做、保存、发布与运行入口。
 */
export function StudioToolbar({
  workflowId,
  workflowName,
  valid,
  issueCount,
  canUndo,
  canRedo,
  saving = false,
  publishing = false,
  testOpen = false,
  statusMsg,
  onUndo,
  onRedo,
  onSave,
  onPublish,
  onToggleTest,
}: StudioToolbarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4">
      <div className="flex items-center gap-3">
        <span className="text-sm font-semibold">{workflowName}</span>
        <StatusBadge
          status={valid ? 'published' : 'waiting_human'}
          label={valid ? '校验通过' : `${issueCount} 项校验提示`}
        />
        {statusMsg && (
          <span data-testid="studio-status-msg" className="text-xs text-[var(--muted-foreground)]">
            {statusMsg}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <Hint label="撤销">
          <Button
            variant="outline"
            size="sm"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="撤销"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
        </Hint>
        <Hint label="重做">
          <Button
            variant="outline"
            size="sm"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="重做"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </Hint>
        <Button
          variant="outline"
          size="sm"
          data-testid="save-workflow-btn"
          disabled={saving}
          onClick={onSave}
        >
          <Save className="h-3.5 w-3.5" /> {saving ? '保存中...' : '保存'}
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-testid="publish-workflow-btn"
          disabled={!valid || publishing}
          onClick={onPublish}
        >
          <UploadCloud className="h-3.5 w-3.5" /> {publishing ? '发布中...' : '发布'}
        </Button>
        {onToggleTest && (
          <Button
            type="button"
            variant={testOpen ? 'default' : 'outline'}
            size="sm"
            data-testid="studio-test-btn"
            onClick={onToggleTest}
          >
            <FlaskConical className="h-3.5 w-3.5" /> 测试
          </Button>
        )}
        <Button asChild size="sm" variant="outline">
          <Link to={`/workspace?workflowId=${workflowId}`}>
            <Play className="h-3.5 w-3.5" /> 去运行
          </Link>
        </Button>
      </div>
    </header>
  );
}
