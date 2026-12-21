import { lazy, Suspense } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BindingExpr, WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';
import { syncInstructionRefs } from '../../lib/dsl-utils.ts';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Skeleton } from '../ui/skeleton.tsx';
import { BindingRecordEditor, type BindingRow } from './BindingRecordEditor.tsx';
import { VariablePicker, type AvailableVariable } from './VariablePicker.tsx';

const InstructionEditor = lazy(() =>
  import('../editor/InstructionEditor.tsx').then((m) => ({ default: m.InstructionEditor })),
);

export type EndNodeConfig = Extract<WorkflowNode, { type: 'end' }>['config'];

export interface EndNodeEditorProps {
  nodeId: string;
  dsl: WorkflowDSL;
  config: EndNodeConfig;
  availableVariables: AvailableVariable[];
  onChange: (next: EndNodeConfig) => void;
}

function artifactExprToText(expr: BindingExpr): string {
  if (expr.kind === 'ref') {
    return expr.scope === 'node' && expr.sourceId
      ? `${expr.sourceId}.${expr.path.join('.')}`
      : `${expr.scope}.${expr.path.join('.')}`;
  }
  if (expr.kind === 'expr') return expr.expression;
  if (expr.kind === 'literal') return String(expr.value ?? '');
  return expr.template;
}

function tokenToArtifactRef(token: string, available: AvailableVariable[]): BindingExpr {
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
  return { kind: 'ref', scope: 'node', sourceId: parts[0], path: parts.slice(1) };
}

/**
 * L3 EndNodeEditor: 配置工作流最终输出字段、交付产物列表与总结模板。
 */
export function EndNodeEditor({
  nodeId,
  dsl,
  config,
  availableVariables,
  onChange,
}: EndNodeEditorProps) {
  const outputRows: BindingRow[] = config.outputs.map((o) => ({ key: o.key, value: o.value }));
  const summaryText =
    config.summaryTemplate?.kind === 'template' ? config.summaryTemplate.template : '';

  const handleSummaryChange = (text: string) => {
    const refs = syncInstructionRefs(text, dsl, nodeId);
    onChange({
      ...config,
      summaryTemplate: text.trim() ? { kind: 'template', template: text, refs } : undefined,
    });
  };

  return (
    <div className="space-y-4" data-testid="end-node-editor">
      <BindingRecordEditor
        title="工作流输出字段 (outputs)"
        rows={outputRows}
        availableVariables={availableVariables}
        onChange={(rows) =>
          onChange({
            ...config,
            outputs: rows.filter((r) => r.key.trim()).map((r) => ({ key: r.key.trim(), value: r.value })),
          })
        }
        keyPlaceholder="输出键名 (如 summary / passed)"
        testIdPrefix="end-outputs-editor"
      />

      <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--foreground)]">
            交付产物列表 (deliverArtifacts)
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onChange({
                ...config,
                deliverArtifacts: [
                  ...config.deliverArtifacts,
                  { kind: 'ref', scope: 'node', sourceId: '', path: ['artifacts'] },
                ],
              })
            }
          >
            <Plus className="h-3 w-3" /> 添加产物
          </Button>
        </div>

        {config.deliverArtifacts.length === 0 ? (
          <div className="rounded border border-dashed border-[var(--border)] px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
            暂无交付产物绑定
          </div>
        ) : (
          <div className="space-y-1.5">
            {config.deliverArtifacts.map((art, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <Input
                  value={artifactExprToText(art)}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      deliverArtifacts: config.deliverArtifacts.map((a, i) =>
                        i === idx ? tokenToArtifactRef(e.target.value, availableVariables) : a,
                      ),
                    })
                  }
                  placeholder="如 nd_calc.artifacts"
                  className="h-7 font-mono text-[11px]"
                />
                <VariablePicker
                  variables={availableVariables.filter(
                    (v) => v.token.endsWith('.artifacts') || v.type === 'artifact_ref' || v.type === 'array',
                  )}
                  triggerLabel="选产物"
                  onSelect={(token) =>
                    onChange({
                      ...config,
                      deliverArtifacts: config.deliverArtifacts.map((a, i) =>
                        i === idx ? tokenToArtifactRef(token, availableVariables) : a,
                      ),
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={() =>
                    onChange({
                      ...config,
                      deliverArtifacts: config.deliverArtifacts.filter((_, i) => i !== idx),
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="font-medium">结束总结模板 (summaryTemplate)</span>
          <VariablePicker
            variables={availableVariables}
            onSelect={(token) =>
              handleSummaryChange(
                `${summaryText}${summaryText.endsWith('\n') || !summaryText ? '' : ' '}{{${token}}}`,
              )
            }
          />
        </div>
        <Suspense fallback={<Skeleton className="h-24 w-full rounded-md" />}>
          <InstructionEditor
            value={summaryText}
            variables={availableVariables}
            onChange={handleSummaryChange}
          />
        </Suspense>
      </div>
    </div>
  );
}
