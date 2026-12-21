import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';

const alertVariants = cva(
  'chat-stage-enter relative flex w-full items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs',
  {
    variants: {
      variant: {
        default: 'border-[var(--border)] bg-[var(--card)] text-[var(--card-foreground)]',
        destructive:
          'border-[var(--destructive)]/40 bg-[var(--destructive)]/10 text-[var(--destructive)]',
        warning:
          'border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]',
        success:
          'border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]',
        info: 'border-[var(--info)]/40 bg-[var(--info)]/10 text-[var(--info)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h5 className={cn('font-semibold leading-none tracking-tight', className)} {...props} />;
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn('mt-1 text-[11px] opacity-90', className)} {...props} />;
}
