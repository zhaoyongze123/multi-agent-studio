import type { CreateUserRequest, UpdateUserRequest, UserDto } from '@studio/contracts';
import { userFormSchema, type UserFormValues } from './schema';

/** DTO → 表单模型：新建使用默认值，编辑回填已有用户字段 */
export function toUserFormValues(user?: UserDto | null): UserFormValues {
  if (!user) {
    return { id: '', displayName: '', email: '', role: 'end_user', status: 'active' };
  }
  return {
    id: user.id,
    displayName: user.displayName,
    email: user.email,
    role: user.role,
    status: user.status,
  };
}

/** 表单模型 → 创建用户契约请求（id 不可变，仅在创建时提交） */
export function toCreateUserRequest(values: UserFormValues): CreateUserRequest {
  const parsed = userFormSchema.parse(values);
  return {
    id: parsed.id,
    displayName: parsed.displayName,
    email: parsed.email,
    role: parsed.role,
    status: parsed.status,
  };
}

/** 表单模型 → 更新用户契约请求（不含 id，与后端 UpdateUserRequestSchema 对齐） */
export function toUpdateUserRequest(values: UserFormValues): UpdateUserRequest {
  const parsed = userFormSchema.parse(values);
  return {
    displayName: parsed.displayName,
    email: parsed.email,
    role: parsed.role,
    status: parsed.status,
  };
}
