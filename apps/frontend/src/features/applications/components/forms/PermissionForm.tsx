import type { ApplicationDto, ApplicationVisibility, UserRole } from '@studio/contracts';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatFullTimestamp } from '@/lib/format-time';
import { ROLE_OPTIONS, VISIBILITY_OPTIONS } from '../../schema';

interface PermissionFormProps {
  visibility: ApplicationVisibility;
  allowedRoles: UserRole[];
  editingApp: ApplicationDto | null;
  onVisibilityChange: (visibility: ApplicationVisibility) => void;
  onToggleRole: (role: UserRole) => void;
}

/** 权限与可见范围 Tab：可见范围选择、角色授权与创建信息 */
export function PermissionForm({
  visibility,
  allowedRoles,
  editingApp,
  onVisibilityChange,
  onToggleRole,
}: PermissionFormProps) {
  return (
    <>
      <div className="space-y-1.5">
        <span className="font-medium text-[var(--foreground)]">用户端可见范围</span>
        <Select
          value={visibility}
          onValueChange={(v) => onVisibilityChange(v as ApplicationVisibility)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VISIBILITY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {visibility === 'roles' && (
        <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3">
          <span className="font-medium text-[var(--foreground)]">允许访问的角色</span>
          <div className="space-y-1.5">
            {ROLE_OPTIONS.map((item) => (
              <label
                key={item.role}
                className="flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground)]"
              >
                <Checkbox
                  checked={allowedRoles.includes(item.role)}
                  onCheckedChange={() => onToggleRole(item.role)}
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {editingApp && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-3 text-[11px] text-[var(--muted-foreground)]">
          <div>创建人：{editingApp.ownerId}</div>
          <div className="mt-1">创建时间：{formatFullTimestamp(editingApp.createdAt)}</div>
        </div>
      )}
    </>
  );
}
