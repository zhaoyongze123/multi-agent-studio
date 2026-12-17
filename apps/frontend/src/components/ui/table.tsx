import type * as React from 'react';
import { cn } from '../../lib/utils.ts';

export function Table({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('w-full overflow-auto rounded-xl border border-[var(--border)] bg-[var(--card)]', className)}>
      <div role="table" className="w-full text-left text-xs" {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="rowgroup"
      className={cn('border-b border-[var(--border)] bg-[var(--muted)]/50 font-medium text-[var(--muted-foreground)]', className)}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div role="rowgroup" className={cn('divide-y divide-[var(--border)]', className)} {...props} />;
}

export function TableRow({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="row"
      className={cn('grid items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--muted)]/40', className)}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div role="columnheader" className={cn('truncate', className)} {...props} />;
}

export function TableCell({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div role="cell" className={cn('truncate', className)} {...props} />;
}
