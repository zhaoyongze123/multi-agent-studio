import { Plus, Trash2 } from 'lucide-react';
import type { BindingExpr, RefBinding } from '@studio/workflow-dsl';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { VariablePicker, type AvailableVariable } from './VariablePicker.tsx';

export interface BindingRow {
  key: string;
  value: BindingExpr;
}

export interface BindingRecordEditorProps {
  title: string;
  rows: BindingRow[];
  availableVariables: AvailableVariable[];
  onChange: (next: BindingRow[]) => void;
  addLabel?: string;
  emptyHint?: string;
  keyPlaceholder?: string;
  testIdPrefix?: string;
}

function tokenToRefBinding(token: string, available: AvailableVariable[]): RefBinding {
  const matched = available.find((v) => v.token === token);
  if (matched) {
    return {
      kind: 'ref',
      scope: matched.scope,
      ...(matched.sourceId ? { sourceId: matched.sourceId } : {}),
      path: matched.path,
    };
  }
  const parts = token.split('.');
  const head = parts[0] ?? 'start';
  if (head === 'start' || head === 'state' || head === 'loop' || head === 'env') {
    return { kind: 'ref', scope: head, path: parts.slice(1) };
  }
  return { kind: 'ref', scope: 'node', sourceId: head, path: parts.slice(1) };
}

function refBindingToToken(ref: RefBinding): string {
  if (ref.scope === 'node' && ref.sourceId) {
    return `${ref.sourceId}.${ref.path.join('.')}`;
  }
  return `${ref.scope}.${ref.path.join('.')}`;
}

/**
 * L3 BindingRecordEditor: 统一编辑 inputBindings、contextBindings 与 End outputs 键值绑定。
 */
export function BindingRecordEditor({
  title,
  rows,
  availableVariables,
  onChange,
  addLabel = '新增绑定',
  emptyHint = '暂无参数绑定',
  keyPlaceholder = '参数名 (key)',
  testIdPrefix = 'binding-editor',
}: BindingRecordEditorProps) {
  const handleAdd = () => {
    const firstVar = availableVariables[0];
    const defaultExpr: BindingExpr = firstVar
      ? tokenToRefBinding(firstVar.token, availableVariables)
      : { kind: 'literal', value: '' };
    onChange([
      ...rows,
      {
        key: `param_${rows.length + 1}`,
        value: defaultExpr,
      },
    ]);
  };

  const handlePatch = (idx: number, patch: Partial<BindingRow>) => {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleDelete = (idx: number) => {
    onChange(rows.filter((_, i) => i !== idx));
  };

  return (
    <div
      className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3"
      data-testid={testIdPrefix}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--foreground)]">{title}</span>
        <Button type="button" variant="outline" size="sm" onClick={handleAdd}>
          <Plus className="h-3 w-3" /> {addLabel}
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded border border-dashed border-[var(--border)] px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
          {emptyHint}
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row, idx) => {
            const mode = row.value.kind;
            return (
              <div
                key={`${idx}-${row.key}`}
                className="space-y-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] p-2"
              >
                <div className="flex items-center gap-1.5">
                  <Input
                    value={row.key}
                    onChange={(e) => handlePatch(idx, { key: e.target.value.trim() || row.key })}
                    placeholder={keyPlaceholder}
                    className="h-7 font-mono text-[11px]"
                  />
                  <Select
                    value={mode}
                    onValueChange={(nextKind) => {
                      if (nextKind === 'ref') {
                        const first = availableVariables[0];
                        handlePatch(idx, {
                          value: first
                            ? tokenToRefBinding(first.token, availableVariables)
                            : { kind: 'ref', scope: 'start', path: ['input'] },
                        });
                      } else if (nextKind === 'template') {
                        handlePatch(idx, { value: { kind: 'template', template: '', refs: [] } });
                      } else {
                        handlePatch(idx, { value: { kind: 'literal', value: '' } });
                      }
                    }}
                  >
                    <SelectTrigger className="h-7 w-28 shrink-0 text-[11px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ref">变量引用</SelectItem>
                      <SelectItem value="literal">固定常量</SelectItem>
                      <SelectItem value="template">文本模板</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={() => handleDelete(idx)}
                    aria-label={`删除绑定 ${row.key}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
                  </Button>
                </div>

                {row.value.kind === 'ref' && (
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={refBindingToToken(row.value)}
                      onChange={(e) =>
                        handlePatch(idx, {
                          value: tokenToRefBinding(e.target.value, availableVariables),
                        })
                      }
                      placeholder="变量路径，如 start.batchId"
                      className="h-7 font-mono text-[11px]"
                    />
                    <VariablePicker
                      variables={availableVariables}
                      triggerLabel="选变量"
                      onSelect={(token) =>
                        handlePatch(idx, {
                          value: tokenToRefBinding(token, availableVariables),
                        })
                      }
                    />
                  </div>
                )}

                {row.value.kind === 'literal' && (
                  <Input
                    value={
                      row.value.value === undefined || row.value.value === null
                        ? ''
                        : typeof row.value.value === 'string'
                          ? row.value.value
                          : JSON.stringify(row.value.value)
                    }
                    onChange={(e) =>
                      handlePatch(idx, {
                        value: { kind: 'literal', value: e.target.value },
                      })
                    }
                    placeholder="常量值"
                    className="h-7 text-[11px]"
                  />
                )}

                {row.value.kind === 'template' && (
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={row.value.template}
                      onChange={(e) =>
                        handlePatch(idx, {
                          value: {
                            kind: 'template',
                            template: e.target.value,
                            refs: row.value.kind === 'template' ? row.value.refs : [],
                          },
                        })
                      }
                      placeholder="模板文本，如 {{start.batchId}}"
                      className="h-7 text-[11px]"
                    />
                    <VariablePicker
                      variables={availableVariables}
                      triggerLabel="插入"
                      onSelect={(token) => {
                        if (row.value.kind !== 'template') return;
                        const ref = tokenToRefBinding(token, availableVariables);
                        const nextRefs = row.value.refs.some((r) => r.token === token)
                          ? row.value.refs
                          : [...row.value.refs, { token, ref }];
                        handlePatch(idx, {
                          value: {
                            kind: 'template',
                            template: `${row.value.template}{{${token}}}`,
                            refs: nextRefs,
                          },
                        });
                      }}
                    />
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
