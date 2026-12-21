import { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { VariableDef } from '@studio/workflow-dsl';
import { Button } from '../ui/button.tsx';
import { Checkbox } from '../ui/checkbox.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { Textarea } from '../ui/textarea.tsx';

export interface DynamicSchemaFormProps {
  fields: VariableDef[];
  defaultValues?: Record<string, unknown>;
  submitLabel: string;
  submitVariant?: 'default' | 'success';
  submitting?: boolean;
  onSubmit: (values: Record<string, unknown>) => void | Promise<void>;
  testIdPrefix?: string;
  submitTestId?: string;
}

function buildInitialValues(
  fields: VariableDef[],
  provided?: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const val = provided?.[field.key] !== undefined ? provided[field.key] : field.defaultValue;
    if (field.type === 'boolean') {
      if (field.required) {
        out[field.key] = val === true ? 'true' : val === false ? 'false' : '';
      } else {
        out[field.key] = Boolean(val ?? false);
      }
    } else if (field.type === 'object' || field.type === 'array') {
      if (typeof val === 'string') {
        out[field.key] = val;
      } else if (val !== undefined) {
        out[field.key] = JSON.stringify(val, null, 2);
      } else {
        out[field.key] = field.type === 'array' ? '[]' : '{}';
      }
    } else if (field.type === 'number') {
      out[field.key] = val !== undefined && val !== null ? String(val) : '';
    } else {
      out[field.key] = val !== undefined && val !== null ? String(val) : '';
    }
  }
  return out;
}

/**
 * L3 DynamicSchemaForm: 基于 FieldSchema[] 渲染完整类型表单（string/number/boolean/object/array/file/artifact）。
 */
export function DynamicSchemaForm({
  fields,
  defaultValues,
  submitLabel,
  submitVariant = 'default',
  submitting = false,
  onSubmit,
  testIdPrefix = 'schema-input',
  submitTestId = 'schema-submit-btn',
}: DynamicSchemaFormProps) {
  const initial = useMemo(
    () => buildInitialValues(fields, defaultValues),
    [fields, defaultValues],
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<Record<string, unknown>>({
    defaultValues: initial,
  });

  useEffect(() => {
    reset(initial);
  }, [initial, reset]);

  const handleParsedSubmit = async (raw: Record<string, unknown>) => {
    const parsed: Record<string, unknown> = {};
    for (const field of fields) {
      const value = raw[field.key];
      if (field.type === 'boolean') {
        if (field.required) {
          if (value !== 'true' && value !== 'false') {
            setError(field.key, { message: `请明确选择 ${field.description ?? field.key}` });
            return;
          }
          parsed[field.key] = value === 'true';
        } else {
          parsed[field.key] = Boolean(value);
        }
      } else if (field.type === 'number') {
        const str = String(value ?? '').trim();
        if (!str) {
          if (field.required) {
            setError(field.key, { message: `${field.key} 为必填数字` });
            return;
          }
          continue;
        }
        const num = Number(str);
        if (Number.isNaN(num)) {
          setError(field.key, { message: `${field.key} 必须是有效数字` });
          return;
        }
        parsed[field.key] = num;
      } else if (field.type === 'object' || field.type === 'array') {
        const str = String(value ?? '').trim();
        if (!str) {
          parsed[field.key] = field.type === 'array' ? [] : {};
          continue;
        }
        try {
          const jsonVal: unknown = JSON.parse(str);
          if (field.type === 'array' && !Array.isArray(jsonVal)) {
            setError(field.key, { message: `${field.key} 必须是 JSON 数组` });
            return;
          }
          if (
            field.type === 'object' &&
            (typeof jsonVal !== 'object' || jsonVal === null || Array.isArray(jsonVal))
          ) {
            setError(field.key, { message: `${field.key} 必须是 JSON 对象` });
            return;
          }
          parsed[field.key] = jsonVal;
        } catch {
          setError(field.key, { message: `${field.key} JSON 格式不合法` });
          return;
        }
      } else {
        parsed[field.key] = value === undefined || value === null ? '' : String(value);
      }
    }
    await onSubmit(parsed);
  };

  return (
    <form onSubmit={handleSubmit(handleParsedSubmit)} className="space-y-3">
      {fields.map((field) => {
        const fieldError = errors[field.key]?.message as string | undefined;
        return (
          <div key={field.key} className="space-y-1">
            {field.type === 'boolean' && field.required ? (
              <Controller
                name={field.key}
                control={control}
                render={({ field: ctrl }) => (
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[var(--foreground)]">
                      {field.description ? `${field.key}（${field.description}）` : field.key}
                      <span className="ml-0.5 text-[var(--destructive)]">*</span>
                    </label>
                    <Select
                      value={String(ctrl.value ?? '')}
                      onValueChange={(v) => ctrl.onChange(v)}
                    >
                      <SelectTrigger data-testid={`${testIdPrefix}-${field.key}`}>
                        <SelectValue placeholder="请明确选择..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="true">是（通过）</SelectItem>
                        <SelectItem value="false">否（拒绝）</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              />
            ) : field.type === 'boolean' ? (
              <Controller
                name={field.key}
                control={control}
                render={({ field: ctrl }) => (
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
                    <Checkbox
                      data-testid={`${testIdPrefix}-${field.key}`}
                      checked={Boolean(ctrl.value)}
                      onCheckedChange={(checked) => ctrl.onChange(Boolean(checked))}
                    />
                    <span>
                      {field.description ?? field.key}
                      {field.required && <span className="ml-0.5 text-[var(--destructive)]">*</span>}
                    </span>
                  </label>
                )}
              />
            ) : (
              <>
                <label className="block text-xs font-medium text-[var(--foreground)]">
                  {field.description ? `${field.key}（${field.description}）` : field.key}
                  {field.required && <span className="ml-0.5 text-[var(--destructive)]">*</span>}
                  <span className="ml-1.5 font-mono text-[10px] font-normal text-[var(--muted-foreground)]">
                    {field.type}
                  </span>
                </label>
                {field.example !== undefined && (
                  <div className="text-[10px] text-[var(--muted-foreground)]">
                    示例：{typeof field.example === 'string' ? field.example : JSON.stringify(field.example)}
                  </div>
                )}

                {field.type === 'object' || field.type === 'array' ? (
                  <Textarea
                    data-testid={`${testIdPrefix}-${field.key}`}
                    className="font-mono text-[11px]"
                    placeholder={
                      field.example !== undefined
                        ? typeof field.example === 'string'
                          ? field.example
                          : JSON.stringify(field.example, null, 2)
                        : field.type === 'array'
                          ? '["item"]'
                          : '{"key": "value"}'
                    }
                    {...register(field.key, { required: field.required && `${field.key} 为必填项` })}
                  />
                ) : (
                  <Input
                    type={field.type === 'number' ? 'number' : 'text'}
                    data-testid={`${testIdPrefix}-${field.key}`}
                    placeholder={
                      field.example !== undefined
                        ? typeof field.example === 'string'
                          ? field.example
                          : JSON.stringify(field.example)
                        : field.type === 'file_ref' || field.type === 'artifact_ref'
                          ? `输入 ${field.type} 引用 ID 或路径`
                          : (field.description ?? `请输入 ${field.key}`)
                    }
                    {...register(field.key, { required: field.required && `${field.key} 为必填项` })}
                  />
                )}
              </>
            )}

            {fieldError && (
              <p className="text-[11px] text-[var(--destructive)]">{fieldError}</p>
            )}
          </div>
        );
      })}

      <Button
        type="submit"
        variant={submitVariant}
        className="w-full"
        disabled={submitting}
        data-testid={submitTestId}
      >
        {submitting ? '提交中...' : submitLabel}
      </Button>
    </form>
  );
}
