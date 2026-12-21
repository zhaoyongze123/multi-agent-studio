import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { TextMorph } from '../motion-primitives/text-morph.tsx';
import { cn } from '../../lib/utils.ts';

const badgeVariants = cva(
  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium',
  {
    variants: {
      variant: {
        default: 'bg-[var(--muted)] text-[var(--foreground)]',
        primary: 'bg-[var(--accent)] text-[var(--primary)]',
        success:
          'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
        warning:
          'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300',
        danger: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
        info: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  /** 为动态状态文字启用 TextMorph 平滑变形 */
  morph?: boolean;
}

export function Badge({ className, variant, morph = false, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {morph && typeof children === 'string' ? (
        <TextMorph as="span">{children}</TextMorph>
      ) : (
        children
      )}
    </span>
  );
}
