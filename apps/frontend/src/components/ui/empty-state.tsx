import type * as React from 'react';
import { cn } from '../../lib/utils.ts';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)]/60 p-8 text-center',
        className,
      )}
    >
      {icon && <div className="mb-2 text-[var(--muted-foreground)]">{icon}</div>}
      <div className="text-sm font-medium text-[var(--foreground)]">{title}</div>
      {description && <p className="mt-1 max-w-sm text-xs text-[var(--muted-foreground)]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
