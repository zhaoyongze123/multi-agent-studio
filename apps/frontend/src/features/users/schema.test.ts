import { describe, expect, it } from 'vitest';
import { CreateUserRequestSchema, UpdateUserRequestSchema, type UserDto } from '@studio/contracts';
import { toCreateUserRequest, toUpdateUserRequest, toUserFormValues } from './adapters';
import { userFormSchema } from './schema';

const sampleUser: UserDto = {
  id: 'u_1',
  displayName: '张三',
  email: 'zhang@example.com',
  role: 'designer',
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('users form schema and adapters', () => {
  it('builds default form values and maps existing user into form values', () => {
    expect(toUserFormValues(null)).toEqual({
      id: '',
      displayName: '',
      email: '',
      role: 'end_user',
      status: 'active',
    });
    expect(toUserFormValues(sampleUser)).toEqual({
      id: 'u_1',
      displayName: '张三',
      email: 'zhang@example.com',
      role: 'designer',
      status: 'active',
    });
  });

  it('rejects empty id/displayName with localized messages', () => {
    const result = userFormSchema.safeParse({
      id: '  ',
      displayName: '',
      email: '',
      role: 'end_user',
      status: 'active',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message);
      expect(messages).toContain('请输入用户 ID');
      expect(messages).toContain('请输入显示名称');
    }
  });

  it('trims values and produces contract-compliant create/update payloads', () => {
    const values = {
      id: ' u_2 ',
      displayName: ' 李四 ',
      email: ' li@example.com ',
      role: 'operator' as const,
      status: 'disabled' as const,
    };
    const createPayload = toCreateUserRequest(values);
    expect(createPayload).toEqual({
      id: 'u_2',
      displayName: '李四',
      email: 'li@example.com',
      role: 'operator',
      status: 'disabled',
    });
    expect(CreateUserRequestSchema.safeParse(createPayload).success).toBe(true);

    const updatePayload = toUpdateUserRequest(values);
    expect(updatePayload).toEqual({
      displayName: '李四',
      email: 'li@example.com',
      role: 'operator',
      status: 'disabled',
    });
    expect(UpdateUserRequestSchema.safeParse(updatePayload).success).toBe(true);
    expect('id' in updatePayload).toBe(false);
  });
});
