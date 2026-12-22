import { z } from 'zod';
import {
  UserRoleSchema,
  UserStatusSchema,
  type UserRole,
  type UserStatus,
} from '@studio/contracts';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: '系统管理员',
  designer: '流程设计员',
  operator: '运行管理员',
  end_user: '业务用户',
};

export const USER_ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'end_user', label: '业务用户 (end_user)' },
  { value: 'designer', label: '流程设计员 (designer)' },
  { value: 'operator', label: '运行管理员 (operator)' },
  { value: 'admin', label: '系统管理员 (admin)' },
];

export const USER_STATUS_OPTIONS: Array<{ value: UserStatus; label: string }> = [
  { value: 'active', label: '启用 (active)' },
  { value: 'disabled', label: '停用 (disabled)' },
];

/**
 * 用户表单校验 schema：字段与长度约束对齐 contracts 的 CreateUserRequestSchema，
 * 仅补充本地化错误文案，提交前仍经 adapters 转换为共享契约请求类型。
 */
export const userFormSchema = z.object({
  id: z.string().trim().min(1, '请输入用户 ID').max(120, '用户 ID 不能超过 120 个字符'),
  displayName: z.string().trim().min(1, '请输入显示名称').max(120, '显示名称不能超过 120 个字符'),
  email: z.string().trim().max(200, '邮箱不能超过 200 个字符'),
  role: UserRoleSchema,
  status: UserStatusSchema,
});

export type UserFormValues = z.infer<typeof userFormSchema>;
