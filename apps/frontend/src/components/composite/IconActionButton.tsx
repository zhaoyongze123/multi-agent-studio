import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface IconActionButtonProps
  extends Omit<ComponentPropsWithoutRef<typeof Button>, 'children'> {
  icon: ReactNode;
  tooltip: string;
  shortcut?: string;
  disabledReason?: string;
}

/**
 * 统一微交互图标按钮：内置 Tooltip、快捷键提示与禁用原因说明。
 */
export function IconActionButton({
  icon,
  tooltip,
  shortcut,
  disabledReason,
  disabled,
  className,
  variant = 'ghost',
  size = 'icon',
  'aria-label': ariaLabel,
  ...rest
}: IconActionButtonProps) {
  const effectiveLabel = ariaLabel ?? tooltip;
  const tooltipBody = (
    <span className="inline-flex items-center gap-1.5">
      <span>{disabled && disabledReason ? disabledReason : tooltip}</span>
      {shortcut && !disabled && (
        <kbd className="rounded border border-[var(--border)] bg-[var(--muted)] px-1 font-mono text-[10px] text-[var(--muted-foreground)]">
          {shortcut}
        </kbd>
      )}
    </span>
  );

  const btn = (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={disabled}
      aria-label={effectiveLabel}
      className={cn('interactive-surface h-7 w-7', className)}
      {...rest}
    >
      {icon}
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {disabled && disabledReason ? (
          <span className="inline-flex" tabIndex={0}>
            {btn}
          </span>
        ) : (
          btn
        )}
      </TooltipTrigger>
      <TooltipContent>{tooltipBody}</TooltipContent>
    </Tooltip>
  );
}
