import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { FormDialog } from '@/components/composite/FormDialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toCreateUserRequest, toUpdateUserRequest, toUserFormValues } from '../adapters';
import { useCreateUserMutation, useUpdateUserMutation } from '../queries';
import {
  USER_ROLE_OPTIONS,
  USER_STATUS_OPTIONS,
  userFormSchema,
  type UserFormValues,
} from '../schema';
import { useUsersDialog } from './UsersProvider';

/**
 * 用户新增/编辑对话框：React Hook Form 管理字段状态与提交生命周期，Zod 契约 schema 校验，
 * TanStack Query Mutation 负责请求、缓存失效与错误提示。
 */
export function UsersActionDialog() {
  const { open, setOpen, currentRow } = useUsersDialog();
  const isEdit = open === 'edit' && currentRow !== null;
  const createMutation = useCreateUserMutation();
  const updateMutation = useUpdateUserMutation();
  const submitting = createMutation.isPending || updateMutation.isPending;

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: toUserFormValues(null),
  });

  useEffect(() => {
    if (open) {
      reset(toUserFormValues(isEdit ? currentRow : null));
    }
  }, [open, isEdit, currentRow, reset]);

  const submit = handleSubmit(async (values) => {
    try {
      if (isEdit && currentRow) {
        await updateMutation.mutateAsync({
          id: currentRow.id,
          payload: toUpdateUserRequest(values),
        });
        toast.success('用户权限已更新');
      } else {
        await createMutation.mutateAsync(toCreateUserRequest(values));
        toast.success('用户已创建');
      }
      setOpen(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    }
  });

  return (
    <FormDialog
      open={open !== null}
      onOpenChange={(next) => {
        if (!next) setOpen(null);
      }}
      title={isEdit ? '编辑用户与角色' : '新增用户'}
      submitLabel={isEdit ? '保存修改' : '创建用户'}
      submitting={submitting}
      onSubmit={submit}
      submitTestId="user-form-submit"
    >
      <div className="space-y-4">
        {!isEdit && (
          <div className="space-y-1.5">
            <label htmlFor="user-id" className="text-xs font-medium text-[var(--foreground)]">
              用户 ID
            </label>
            <Input
              id="user-id"
              placeholder="例如：emp_zhangsan"
              aria-invalid={Boolean(errors.id)}
              data-testid="user-id-input"
              {...register('id')}
            />
            {errors.id && (
              <p role="alert" className="text-xs text-[var(--destructive)]">
                {errors.id.message}
              </p>
            )}
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="user-name" className="text-xs font-medium text-[var(--foreground)]">
            显示名称
          </label>
          <Input
            id="user-name"
            placeholder="例如：张三"
            aria-invalid={Boolean(errors.displayName)}
            data-testid="user-name-input"
            {...register('displayName')}
          />
          {errors.displayName && (
            <p role="alert" className="text-xs text-[var(--destructive)]">
              {errors.displayName.message}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="user-email" className="text-xs font-medium text-[var(--foreground)]">
            邮箱
          </label>
          <Input
            id="user-email"
            placeholder="name@company.com"
            aria-invalid={Boolean(errors.email)}
            data-testid="user-email-input"
            {...register('email')}
          />
          {errors.email && (
            <p role="alert" className="text-xs text-[var(--destructive)]">
              {errors.email.message}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[var(--foreground)]">系统角色</span>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger aria-label="系统角色" data-testid="user-role-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {USER_ROLE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[var(--foreground)]">账号状态</span>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger aria-label="账号状态" data-testid="user-status-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {USER_STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </div>
      </div>
    </FormDialog>
  );
}
