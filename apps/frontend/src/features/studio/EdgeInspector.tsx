import { GitCommitHorizontal, Trash2, X } from 'lucide-react';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { Button } from '../../components/ui/button.tsx';
import { Checkbox } from '../../components/ui/checkbox.tsx';
import { Input } from '../../components/ui/input.tsx';

export interface EdgeInspectorProps {
  dsl: WorkflowDSL;
  edgeId: string;
  onUpdateEdge: (
    edgeId: string,
    patch: { label?: string; isRework?: boolean; maxReworkCount?: number },
  ) => void;
  onDeleteEdge: (edgeId: string) => void;
  onClose: () => void;
}

/**
 * 流程设计器连线属性检查器：编辑分支标签、返工语义与最大返工次数，或删除连线。
 */
export function EdgeInspector({
  dsl,
  edgeId,
  onUpdateEdge,
  onDeleteEdge,
  onClose,
}: EdgeInspectorProps) {
  const edge = dsl.edges.find((e) => e.id === edgeId);
  if (!edge) return null;

  const sourceNode = dsl.nodes.find((n) => n.id === edge.source);
  const targetNode = dsl.nodes.find((n) => n.id === edge.target);

  return (
    <div data-testid="edge-inspector" className="flex h-full w-full flex-col bg-[var(--card)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <GitCommitHorizontal className="h-4 w-4 text-[var(--primary)]" />
          <span className="text-sm font-semibold text-[var(--foreground)]">连线属性</span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="关闭连线属性"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3 space-y-1">
          <div className="text-[11px] text-[var(--muted-foreground)]">连接关系</div>
          <div className="font-medium text-[var(--foreground)]">
            {sourceNode?.label ?? edge.source} → {targetNode?.label ?? edge.target}
          </div>
          {(edge.sourcePort || edge.targetPort) && (
            <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
              端口: {edge.sourcePort ?? 'default'} → {edge.targetPort ?? 'default'}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="edge-label-input" className="block font-medium text-[var(--foreground)]">
            连线标签
          </label>
          <Input
            id="edge-label-input"
            data-testid="edge-label-input"
            value={edge.label ?? ''}
            onChange={(e) => onUpdateEdge(edge.id, { label: e.target.value })}
            placeholder="例如：验收通过、打回返工..."
          />
        </div>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <Checkbox
            data-testid="edge-rework-checkbox"
            checked={Boolean(edge.isRework)}
            onCheckedChange={(checked) => {
              const isRework = checked === true;
              onUpdateEdge(edge.id, {
                isRework,
                ...(isRework && !edge.maxReworkCount ? { maxReworkCount: 3 } : {}),
              });
            }}
          />
          <span className="font-medium text-[var(--foreground)]">标记为打回返工连线</span>
        </label>

        {edge.isRework && (
          <div className="space-y-1.5">
            <label
              htmlFor="edge-max-rework-input"
              className="block font-medium text-[var(--foreground)]"
            >
              最大返工次数
            </label>
            <Input
              id="edge-max-rework-input"
              type="number"
              min={1}
              max={20}
              value={edge.maxReworkCount ?? 3}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 20) {
                  onUpdateEdge(edge.id, { maxReworkCount: parsed });
                }
              }}
            />
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border)] p-4">
        <Button
          type="button"
          variant="destructive"
          size="sm"
          data-testid="delete-edge-btn"
          onClick={() => onDeleteEdge(edge.id)}
          className="w-full gap-1.5"
        >
          <Trash2 className="h-3.5 w-3.5" />
          删除连线
        </Button>
      </div>
    </div>
  );
}
