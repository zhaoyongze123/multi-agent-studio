import { FlaskConical, Redo2, Save, Undo2, UploadCloud } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AdminBackButton } from '@/applications/admin/components/AdminBackButton';
import { StatusBadge } from '../../components/composite/StatusBadge.tsx';
import { TextMorph } from '@/components/ui/upstream/motion-primitives/text-morph';
import { Button } from '../../components/ui/button.tsx';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../../components/ui/tooltip.tsx';
import { MOTION_VARIANTS } from '../../lib/motion.ts';

export interface StudioToolbarProps {
  workflowName: string;
  valid: boolean;
  issueCount: number;
  canUndo: boolean;
  canRedo: boolean;
  saving?: boolean;
  publishing?: boolean;
  testOpen?: boolean;
  readOnlyCompact?: boolean;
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
  workflowName,
  valid,
  issueCount,
  canUndo,
  canRedo,
  saving = false,
  publishing = false,
  testOpen = false,
  readOnlyCompact = false,
  statusMsg,
  onUndo,
  onRedo,
  onSave,
  onPublish,
  onToggleTest,
}: StudioToolbarProps) {
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-3 py-1.5 sm:px-4 lg:h-12 lg:flex-nowrap lg:py-0">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <AdminBackButton />
        <span className="truncate text-sm font-semibold">{workflowName}</span>
        <StatusBadge
          status={valid ? 'published' : 'waiting_human'}
          label={valid ? '校验通过' : `${issueCount} 项校验提示`}
          className="shrink-0"
        />
        <AnimatePresence mode="wait">
          {statusMsg && (
            <motion.span
              key={statusMsg}
              variants={MOTION_VARIANTS.fadeSlideX}
              initial="initial"
              animate="animate"
              exit="exit"
              data-testid="studio-status-msg"
              className="hidden truncate text-xs text-[var(--muted-foreground)] sm:inline"
            >
              {statusMsg}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!readOnlyCompact && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onUndo}
                  disabled={!canUndo}
                  aria-label="撤销"
                >
                  <Undo2 data-icon="inline-start" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>撤销</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onRedo}
                  disabled={!canRedo}
                  aria-label="重做"
                >
                  <Redo2 data-icon="inline-start" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>重做</TooltipContent>
            </Tooltip>
            <Button
              variant="outline"
              size="sm"
              data-testid="save-workflow-btn"
              disabled={saving}
              onClick={onSave}
              className="interactive-surface relative"
            >
              <Save data-icon="inline-start" />
              <TextMorph as="span">{saving ? '保存中...' : '保存'}</TextMorph>
            </Button>
            <Button
              variant="outline"
              size="sm"
              data-testid="publish-workflow-btn"
              disabled={!valid || publishing}
              onClick={onPublish}
              className="interactive-surface relative"
            >
              <UploadCloud data-icon="inline-start" />
              <TextMorph as="span">{publishing ? '发布中...' : '发布'}</TextMorph>
            </Button>
            {onToggleTest && (
              <Button
                type="button"
                variant={testOpen ? 'default' : 'outline'}
                size="sm"
                data-testid="studio-test-btn"
                onClick={onToggleTest}
                className="interactive-surface"
              >
                <FlaskConical data-icon="inline-start" /> 测试
              </Button>
            )}
          </>
        )}
      </div>
    </header>
  );
}
