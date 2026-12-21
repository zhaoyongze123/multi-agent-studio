import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import type {
  FieldFormat,
  FieldImportance,
  FieldVisibility,
  ValueType,
  VariableDef,
} from '@studio/workflow-dsl';
import { Button } from '../ui/button.tsx';
import { Checkbox } from '../ui/checkbox.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { Textarea } from '../ui/textarea.tsx';

export interface VariableSchemaEditorProps {
  title: string;
  variables: VariableDef[];
  onChange: (next: VariableDef[]) => void;
  addLabel?: string;
  emptyHint?: string;
  showRequired?: boolean;
  showDefaultValue?: boolean;
  showExample?: boolean;
  showPresentation?: boolean;
  testIdPrefix?: string;
}

const VALUE_TYPES: Array<{ value: ValueType; label: string }> = [
  { value: 'string', label: '文本' },
  { value: 'number', label: '数字' },
  { value: 'boolean', label: '是 / 否' },
  { value: 'object', label: '结构化对象' },
  { value: 'array', label: '列表' },
  { value: 'file_ref', label: '文件' },
  { value: 'artifact_ref', label: '生成产物' },
];

const FIELD_FORMATS: Array<{ value: FieldFormat; label: string }> = [
  { value: 'plain', label: '普通文本' },
  { value: 'number', label: '数值' },
  { value: 'percent', label: '百分比' },
  { value: 'currency', label: '金额' },
  { value: 'boolean', label: '是 / 否' },
  { value: 'status', label: '状态标签' },
];

const FIELD_IMPORTANCE: Array<{ value: FieldImportance; label: string }> = [
  { value: 'hero', label: '重点展示' },
  { value: 'standard', label: '常规展示' },
  { value: 'detail', label: '次要明细' },
];

const FIELD_VISIBILITY: Array<{ value: FieldVisibility; label: string }> = [
  { value: 'business', label: '业务用户可见' },
  { value: 'technical', label: '仅调试诊断可见' },
];

function sanitizeKey(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned) return 'field';
  return /^[0-9]/.test(cleaned) ? `f_${cleaned}` : cleaned;
}

function formatDefaultInput(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

function parseDefaultInput(raw: string, type: ValueType): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (type === 'number') {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : trimmed;
  }
  if (type === 'boolean') {
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
  }
  if (type === 'object' || type === 'array') {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  return raw;
}

/**
 * 对象/列表字段的嵌套结构编辑器：直接维护 DSL 的 jsonSchema（JSON Schema draft-7 子集），
 * 让复杂输入输出可以声明嵌套字段，而不引入第二套递归字段树状态。
 */
function NestedSchemaTextarea({
  value,
  onChange,
  testId,
}: {
  value: Record<string, unknown> | undefined;
  onChange: (next: Record<string, unknown> | undefined) => void;
  testId: string;
}) {
  const [text, setText] = useState(value ? JSON.stringify(value, null, 2) : '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setText(value ? JSON.stringify(value, null, 2) : '');
  }, [value]);

  const commit = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError(null);
      onChange(undefined);
      return;
    }
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('嵌套结构必须是 JSON 对象');
        return;
      }
      setError(null);
      onChange(parsed as Record<string, unknown>);
    } catch {
      setError('JSON 格式不合法');
    }
  };

  return (
    <div className="space-y-1">
      <label className="mb-0.5 block text-[10px] text-[var(--muted-foreground)]">
        嵌套结构（JSON Schema，如 properties / items）
      </label>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        rows={3}
        placeholder='{"type":"object","properties":{"sku":{"type":"string"}}}'
        className="font-mono text-[11px]"
        data-testid={testId}
      />
      {error && <p className="text-[10px] text-[var(--destructive)]">{error}</p>}
    </div>
  );
}

/**
 * L3 VariableSchemaEditor: 面向业务人员的去代码化字段配置器，内部 key 自动生成并收纳至「更多设置」。
 */
export function VariableSchemaEditor({
  title,
  variables,
  onChange,
  addLabel = '新增字段',
  emptyHint = '暂无字段，点击右上角添加',
  showRequired = true,
  showDefaultValue = true,
  showExample = showDefaultValue,
  showPresentation = true,
  testIdPrefix = 'var-schema',
}: VariableSchemaEditorProps) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  const handleAdd = () => {
    const idx = variables.length + 1;
    let candidate = `field_${idx}`;
    const existing = new Set(variables.map((v) => v.key));
    let n = idx;
    while (existing.has(candidate)) {
      n += 1;
      candidate = `field_${n}`;
    }
    onChange([
      ...variables,
      {
        key: candidate,
        type: 'string',
        required: false,
        description: '',
        presentation: { label: `字段 ${n}` },
      },
    ]);
  };

  const handlePatch = (index: number, patch: Partial<VariableDef>) => {
    onChange(variables.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  };

  const handleDelete = (index: number) => {
    onChange(variables.filter((_, i) => i !== index));
    if (expandedIdx === index) setExpandedIdx(null);
  };

  return (
    <div
      className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3"
      data-testid={testIdPrefix}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--foreground)]">{title}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAdd}
          data-testid={`${testIdPrefix}-add`}
        >
          <Plus className="h-3 w-3" /> {addLabel}
        </Button>
      </div>

      {variables.length === 0 ? (
        <div className="rounded border border-dashed border-[var(--border)] px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
          {emptyHint}
        </div>
      ) : (
        <div className="space-y-2">
          {variables.map((item, idx) => {
            const isExpanded = expandedIdx === idx;
            const displayName = item.presentation?.label ?? item.key;
            return (
              <div
                key={idx}
                className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--card)] p-2.5"
                data-testid={`${testIdPrefix}-row-${idx}`}
              >
                <div className="flex items-center gap-1.5">
                  <Input
                    value={displayName}
                    onChange={(e) => {
                      const nextLabel = e.target.value;
                      const ascii = nextLabel.replace(/[^a-zA-Z0-9_]/g, '');
                      const autoKey =
                        item.key.startsWith('field_') && /^[a-zA-Z][a-zA-Z0-9_]{1,24}$/.test(ascii)
                          ? ascii
                          : item.key;
                      handlePatch(idx, {
                        key: autoKey,
                        presentation: { ...item.presentation, label: nextLabel || undefined },
                      });
                    }}
                    placeholder="字段名称（如：订单编号）"
                    className="h-7 text-[11px] font-medium"
                    data-testid={`${testIdPrefix}-label-${idx}`}
                  />
                  <Select
                    value={item.type}
                    onValueChange={(val) => handlePatch(idx, { type: val as ValueType })}
                  >
                    <SelectTrigger
                      className="h-7 w-28 shrink-0 text-[11px]"
                      data-testid={`${testIdPrefix}-type-${idx}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VALUE_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={() => handleDelete(idx)}
                    aria-label={`删除字段 ${displayName}`}
                    data-testid={`${testIdPrefix}-del-${idx}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
                  </Button>
                </div>

                {showDefaultValue && (
                  <Input
                    value={formatDefaultInput(item.defaultValue)}
                    onChange={(e) =>
                      handlePatch(idx, {
                        defaultValue: parseDefaultInput(e.target.value, item.type),
                      })
                    }
                    placeholder="默认值（可选）"
                    className="h-7 text-[11px]"
                    data-testid={`${testIdPrefix}-default-${idx}`}
                  />
                )}

                {showExample && (
                  <Input
                    value={formatDefaultInput(item.example)}
                    onChange={(e) =>
                      handlePatch(idx, {
                        example: parseDefaultInput(e.target.value, item.type),
                      })
                    }
                    placeholder="示例值（可选，用于调试表单与变量选择提示）"
                    className="h-7 text-[11px]"
                    data-testid={`${testIdPrefix}-example-${idx}`}
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {showRequired ? (
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                      <Checkbox
                        checked={Boolean(item.required)}
                        onCheckedChange={(checked) => handlePatch(idx, { required: Boolean(checked) })}
                        data-testid={`${testIdPrefix}-required-${idx}`}
                      />
                      <span>必填</span>
                    </label>
                  ) : (
                    <span />
                  )}

                  {showPresentation && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      onClick={() => setExpandedIdx(isExpanded ? null : idx)}
                      data-testid={`${testIdPrefix}-more-${idx}`}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                      <span>更多设置</span>
                    </button>
                  )}
                </div>

                {showPresentation && isExpanded && (
                  <div className="space-y-2 border-t border-[var(--border)] pt-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="mb-0.5 block text-[10px] text-[var(--muted-foreground)]">
                          内部变量名
                        </label>
                        <Input
                          value={item.key}
                          onChange={(e) => handlePatch(idx, { key: sanitizeKey(e.target.value) })}
                          placeholder="英文标识"
                          className="h-7 font-mono text-[11px]"
                          data-testid={`${testIdPrefix}-key-${idx}`}
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-[var(--muted-foreground)]">
                          单位（可选）
                        </label>
                        <Input
                          value={item.presentation?.unit ?? ''}
                          onChange={(e) =>
                            handlePatch(idx, {
                              presentation: {
                                ...item.presentation,
                                unit: e.target.value || undefined,
                              },
                            })
                          }
                          placeholder="如 %、元"
                          className="h-7 text-[11px]"
                        />
                      </div>
                    </div>
                    <Input
                      value={item.description ?? ''}
                      onChange={(e) => handlePatch(idx, { description: e.target.value })}
                      placeholder="字段说明（帮助 AI 与用户理解填写要求）"
                      className="h-7 text-[11px]"
                    />
                    {(item.type === 'object' || item.type === 'array') && (
                      <NestedSchemaTextarea
                        value={item.jsonSchema}
                        onChange={(next) => handlePatch(idx, { jsonSchema: next })}
                        testId={`${testIdPrefix}-jsonschema-${idx}`}
                      />
                    )}
                    <div className="grid grid-cols-3 gap-1.5">
                      <Select
                        value={item.presentation?.format ?? 'plain'}
                        onValueChange={(val) =>
                          handlePatch(idx, {
                            presentation: { ...item.presentation, format: val as FieldFormat },
                          })
                        }
                      >
                        <SelectTrigger className="h-7 text-[11px]">
                          <SelectValue placeholder="展示格式" />
                        </SelectTrigger>
                        <SelectContent>
                          {FIELD_FORMATS.map((f) => (
                            <SelectItem key={f.value} value={f.value}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={item.presentation?.importance ?? 'standard'}
                        onValueChange={(val) =>
                          handlePatch(idx, {
                            presentation: {
                              ...item.presentation,
                              importance: val as FieldImportance,
                            },
                          })
                        }
                      >
                        <SelectTrigger className="h-7 text-[11px]">
                          <SelectValue placeholder="重要级" />
                        </SelectTrigger>
                        <SelectContent>
                          {FIELD_IMPORTANCE.map((imp) => (
                            <SelectItem key={imp.value} value={imp.value}>
                              {imp.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={item.presentation?.visibility ?? 'business'}
                        onValueChange={(val) =>
                          handlePatch(idx, {
                            presentation: {
                              ...item.presentation,
                              visibility: val as FieldVisibility,
                            },
                          })
                        }
                      >
                        <SelectTrigger className="h-7 text-[11px]">
                          <SelectValue placeholder="可见性" />
                        </SelectTrigger>
                        <SelectContent>
                          {FIELD_VISIBILITY.map((vis) => (
                            <SelectItem key={vis.value} value={vis.value}>
                              {vis.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
