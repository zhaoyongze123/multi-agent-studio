import type { WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';
import { Input } from '../ui/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.tsx';
import { VariablePicker, type AvailableVariable } from './VariablePicker.tsx';

export type LoopNodeConfig = Extract<WorkflowNode, { type: 'loop' }>['config'];

export interface LoopNodeEditorProps {
  nodeId: string;
  dsl: WorkflowDSL;
  config: LoopNodeConfig;
  availableVariables: AvailableVariable[];
  onChange: (next: LoopNodeConfig) => void;
}

/**
 * L3 LoopNodeEditor: 配置循环模式（while / for_each）、遍历表达式、继续条件、最大次数与循环体入口节点。
 */
export function LoopNodeEditor({
  nodeId,
  dsl,
  config,
  availableVariables,
  onChange,
}: LoopNodeEditorProps) {
  const candidateNodes = dsl.nodes.filter((n) => n.id !== nodeId && n.type !== 'start');

  const itemsText =
    config.itemsExpr?.kind === 'expr'
      ? config.itemsExpr.expression
      : config.itemsExpr?.kind === 'ref'
        ? `${config.itemsExpr.scope === 'node' && config.itemsExpr.sourceId ? config.itemsExpr.sourceId : config.itemsExpr.scope}.${config.itemsExpr.path.join('.')}`
        : '';

  return (
    <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3" data-testid="loop-node-editor">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            循环模式 (mode)
          </label>
          <Select
            value={config.mode}
            onValueChange={(val) =>
              onChange({ ...config, mode: val as LoopNodeConfig['mode'] })
            }
          >
            <SelectTrigger data-testid="loop-mode-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="while">条件循环 (while)</SelectItem>
              <SelectItem value="for_each">集合遍历 (for_each)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            最大循环次数
          </label>
          <Input
            type="number"
            min={1}
            max={50}
            value={config.maxIterations}
            onChange={(e) =>
              onChange({
                ...config,
                maxIterations: Math.min(50, Math.max(1, Number(e.target.value) || 1)),
              })
            }
            data-testid="loop-max-iterations"
          />
        </div>
      </div>

      {config.mode === 'for_each' ? (
        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            遍历集合表达式 (itemsExpr)
          </label>
          <div className="flex items-center gap-1.5">
            <Input
              value={itemsText}
              onChange={(e) =>
                onChange({
                  ...config,
                  itemsExpr: { kind: 'expr', lang: 'feel', expression: e.target.value },
                })
              }
              placeholder="如 nd_calc.output.abnormalItems"
              className="h-8 font-mono text-[11px]"
              data-testid="loop-items-expr"
            />
            <VariablePicker
              variables={availableVariables}
              triggerLabel="选变量"
              onSelect={(token) =>
                onChange({
                  ...config,
                  itemsExpr: { kind: 'expr', lang: 'feel', expression: token },
                })
              }
            />
          </div>
        </div>
      ) : (
        <div>
          <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
            继续循环条件 (FEEL)
          </label>
          <div className="flex items-center gap-1.5">
            <Input
              value={config.continueCondition?.expression ?? ''}
              onChange={(e) =>
                onChange({
                  ...config,
                  continueCondition: e.target.value.trim()
                    ? { kind: 'expr', lang: 'feel', expression: e.target.value }
                    : undefined,
                })
              }
              placeholder="如 loop.iteration < 3"
              className="h-8 font-mono text-[11px]"
              data-testid="loop-continue-cond"
            />
            <VariablePicker
              variables={availableVariables}
              triggerLabel="选变量"
              onSelect={(token) =>
                onChange({
                  ...config,
                  continueCondition: {
                    kind: 'expr',
                    lang: 'feel',
                    expression: config.continueCondition?.expression
                      ? `${config.continueCondition.expression} ${token}`
                      : token,
                  },
                })
              }
            />
          </div>
        </div>
      )}

      <div>
        <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
          循环体入口节点 (bodyEntryNodeId)
        </label>
        <Select
          value={config.bodyEntryNodeId}
          onValueChange={(val) => onChange({ ...config, bodyEntryNodeId: val })}
        >
          <SelectTrigger data-testid="loop-body-entry-select">
            <SelectValue placeholder="选择循环体入口节点" />
          </SelectTrigger>
          <SelectContent>
            {candidateNodes.map((n) => (
              <SelectItem key={n.id} value={n.id}>
                {n.label} ({n.id})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
