import type { FormEvent, ReactNode } from 'react';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';

export type FormDialogSize = 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<FormDialogSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-2xl',
};

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: FormDialogSize;
  children: ReactNode;
  submitLabel?: string;
  cancelLabel?: string;
  submitVariant?: 'default' | 'destructive';
  submitting?: boolean;
  submitDisabled?: boolean;
  onSubmit: () => void;
  footerExtra?: ReactNode;
  submitTestId?: string;
  className?: string;
}

/**
 * L3 FormDialog: 统一居中表单弹窗（固定 Header + 独立滚动 Body + Sticky Footer + 防重复提交）。
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  size = 'md',
  children,
  submitLabel = '保存',
  cancelLabel = '取消',
  submitVariant = 'default',
  submitting = false,
  submitDisabled = false,
  onSubmit,
  footerExtra,
  submitTestId,
  className,
}: FormDialogProps) {
  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!submitting && !submitDisabled) {
      onSubmit();
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting || next) onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={!submitting}
        aria-busy={submitting}
        className={cn(
          'flex max-h-[85dvh] flex-col overflow-hidden p-0',
          SIZE_CLASSES[size],
          className,
        )}
      >
        <DialogHeader className="shrink-0 border-b border-[var(--border)] px-6 py-4 pr-10">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>

          <DialogFooter className="shrink-0 justify-between border-t border-[var(--border)] bg-[var(--card)] px-6 py-3.5">
            <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
              {footerExtra}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                {cancelLabel}
              </Button>
              <Button
                type="submit"
                size="sm"
                variant={submitVariant}
                data-testid={submitTestId}
                disabled={submitting || submitDisabled}
                aria-busy={submitting}
              >
                {submitting ? '处理中...' : submitLabel}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
