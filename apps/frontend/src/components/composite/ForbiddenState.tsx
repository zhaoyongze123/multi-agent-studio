import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export interface ForbiddenStateProps {
  title?: string;
  description?: string;
  backTo?: string;
  backLabel?: string;
}

export function ForbiddenState({
  title = '403 · 无权访问',
  description = '当前账号角色没有访问该页面的权限，请联系系统管理员或返回授权工作空间。',
  backTo = '/apps',
  backLabel = '返回应用广场',
}: ForbiddenStateProps) {
  return (
    <div
      data-testid="forbidden-state"
      className="flex min-h-0 flex-1 items-center justify-center p-6"
    >
      <div className="max-w-md space-y-4 rounded-lg border border-[var(--border)] bg-[var(--card)] p-6 text-center shadow-xs">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--destructive)]/10 text-[var(--destructive)]">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-[var(--foreground)]">{title}</h2>
          <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
            {description}
          </p>
        </div>
        <Button asChild size="sm">
          <Link to={backTo}>{backLabel}</Link>
        </Button>
      </div>
    </div>
  );
}
