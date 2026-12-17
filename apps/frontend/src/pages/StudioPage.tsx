import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  GitBranch,
  GitFork,
  Play,
  Redo2,
  Repeat,
  Save,
  Square,
  Undo2,
  UploadCloud,
  UserCheck,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { validateWorkflow, type WorkflowDSL } from '@studio/workflow-dsl';
import { WorkflowCanvas } from '../components/graph/WorkflowCanvas.tsx';
import { AgentInspector } from '../components/inspector/AgentInspector.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { studioApi } from '../lib/api.ts';
import { createNodeByType } from '../lib/dsl-utils.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

const NODE_PALETTE = [
  { type: 'agent', label: 'Agent 节点', icon: Bot },
  { type: 'condition', label: '条件分支', icon: GitBranch },
  { type: 'parallel', label: '并行分支', icon: GitFork },
  { type: 'loop', label: '循环返工', icon: Repeat },
  { type: 'human', label: '人工介入', icon: UserCheck },
  { type: 'end', label: '结束节点', icon: Square },
] as const;

export function StudioPage() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const queryClient = useQueryClient();
  const { setMode, setSelectedNodeId } = useRuntimeStore();

  const [dsl, setDsl] = useState<WorkflowDSL | null>(null);
  const [undoStack, setUndoStack] = useState<WorkflowDSL[]>([]);
  const [redoStack, setRedoStack] = useState<WorkflowDSL[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    setMode('design');
  }, [setMode]);

  const wfQuery = useQuery({
    queryKey: ['workflow', workflowId],
    queryFn: () => studioApi.getWorkflow(workflowId!),
    enabled: Boolean(workflowId),
  });

  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });

  useEffect(() => {
    if (wfQuery.data?.workflow && !dsl) {
      setDsl(wfQuery.data.workflow.draftDsl);
    }
  }, [wfQuery.data, dsl]);

  const commitDsl = (next: WorkflowDSL) => {
    if (dsl) {
      setUndoStack((prev) => [...prev.slice(-19), dsl]);
      setRedoStack([]);
    }
    setDsl(next);
  };

  const handleUndo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev || !dsl) return;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, dsl]);
    setDsl(prev);
  };

  const handleRedo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next || !dsl) return;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, dsl]);
    setDsl(next);
  };

  const validation = useMemo(() => (dsl ? validateWorkflow(dsl) : null), [dsl]);
  const invalidNodeIds = useMemo(
    () =>
      new Set(
        (validation?.issues ?? [])
          .filter((i) => i.severity === 'error' && i.nodeId)
          .map((i) => i.nodeId!),
      ),
    [validation],
  );

  const handleAddNode = (type: (typeof NODE_PALETTE)[number]['type']) => {
    if (!dsl) return;
    const defaultAgentId = agentsQuery.data?.agents[0]?.agentId ?? 'data-calculation-agent';
    const newNode = createNodeByType(type, defaultAgentId);
    const offset = dsl.nodes.length * 40;
    commitDsl({
      ...dsl,
      nodes: [...dsl.nodes, newNode],
      layout: {
        ...dsl.layout,
        [newNode.id]: { x: 240 + (offset % 320), y: 120 + (offset % 180) },
      },
    });
    setSelectedNodeId(newNode.id);
  };

  if (!dsl) {
    return (
      <div className="flex flex-1 items-center justify-center text-xs text-[var(--muted-foreground)]">
        正在加载流程设计器...
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Studio Toolbar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">{dsl.meta.name}</span>
          <Badge variant={validation?.valid ? 'success' : 'warning'}>
            {validation?.valid ? '校验通过' : `${validation?.issues.length ?? 0} 项校验提示`}
          </Badge>
          {statusMsg && (
            <span data-testid="studio-status-msg" className="text-xs text-[var(--muted-foreground)]">
              {statusMsg}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="撤销"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="重做"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-testid="save-workflow-btn"
            onClick={async () => {
              await studioApi.saveWorkflow(dsl.workflowId, dsl);
              setStatusMsg('草稿已保存');
              queryClient.invalidateQueries({ queryKey: ['workflows'] });
            }}
          >
            <Save className="h-3.5 w-3.5" /> 保存
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-testid="publish-workflow-btn"
            disabled={!validation?.valid}
            onClick={async () => {
              await studioApi.saveWorkflow(dsl.workflowId, dsl);
              const res = await studioApi.publishWorkflow(dsl.workflowId);
              setStatusMsg(`已发布版本 v${res.versionNumber}`);
              queryClient.invalidateQueries({ queryKey: ['workflows'] });
            }}
          >
            <UploadCloud className="h-3.5 w-3.5" /> 发布
          </Button>
          <Button asChild size="sm">
            <Link to={`/workspace?workflowId=${dsl.workflowId}`}>
              <Play className="h-3.5 w-3.5" /> 去运行
            </Link>
          </Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Node Palette */}
        <aside className="w-52 shrink-0 space-y-2 border-r border-[var(--border)] bg-[var(--card)] p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            节点资源库
          </div>
          <div className="space-y-1.5">
            {NODE_PALETTE.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.type}
                  type="button"
                  data-testid={`palette-add-${item.type}`}
                  onClick={() => handleAddNode(item.type)}
                  className="flex w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--accent)] hover:text-[var(--primary)]"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>+ {item.label}</span>
                </button>
              );
            })}
          </div>

          {validation && validation.issues.length > 0 && (
            <div className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-3">
              <div className="flex items-center gap-1 text-[11px] font-medium text-amber-600">
                <AlertTriangle className="h-3.5 w-3.5" /> 静态校验问题
              </div>
              <div className="max-h-48 space-y-1 overflow-auto text-[11px]">
                {validation.issues.map((iss, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => iss.nodeId && setSelectedNodeId(iss.nodeId)}
                    className="block w-full rounded bg-amber-50 p-1.5 text-left text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    {iss.message}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Center Canvas */}
        <div className="flex-1 overflow-hidden">
          <WorkflowCanvas dsl={dsl} invalidNodeIds={invalidNodeIds} onDslChange={commitDsl} />
        </div>

        {/* Right Property Inspector */}
        <AgentInspector
          dsl={dsl}
          agents={agentsQuery.data?.agents ?? []}
          pendingHumanTasks={[]}
          onUpdateNodeLabel={(nodeId, label) => {
            commitDsl({
              ...dsl,
              nodes: dsl.nodes.map((n) => (n.id === nodeId ? { ...n, label } : n)),
            });
          }}
          onUpdateAgentBinding={(nodeId, agentId) => {
            commitDsl({
              ...dsl,
              nodes: dsl.nodes.map((n) =>
                n.id === nodeId && n.type === 'agent'
                  ? {
                      ...n,
                      config: {
                        ...n.config,
                        agentRef: { ...n.config.agentRef, workbenchAgentId: agentId },
                      },
                    }
                  : n,
              ),
            });
          }}
          onUpdateSessionPolicy={(nodeId, mode) => {
            commitDsl({
              ...dsl,
              nodes: dsl.nodes.map((n) =>
                n.id === nodeId && n.type === 'agent'
                  ? {
                      ...n,
                      config: {
                        ...n.config,
                        sessionPolicy: { ...n.config.sessionPolicy, mode },
                      },
                    }
                  : n,
              ),
            });
          }}
          onUpdateConditionExpr={(nodeId, branchId, expression) => {
            commitDsl({
              ...dsl,
              nodes: dsl.nodes.map((n) =>
                n.id === nodeId && n.type === 'condition'
                  ? {
                      ...n,
                      config: {
                        ...n.config,
                        branches: n.config.branches.map((b) =>
                          b.id === branchId
                            ? { ...b, condition: { ...b.condition, expression } }
                            : b,
                        ),
                      },
                    }
                  : n,
              ),
            });
          }}
          onUpdateNodeInstruction={(nodeId, templateText, refs) => {
            commitDsl({
              ...dsl,
              nodes: dsl.nodes.map((n) =>
                n.id === nodeId && n.type === 'agent'
                  ? {
                      ...n,
                      config: {
                        ...n.config,
                        instructionTemplate: {
                          kind: 'template',
                          template: templateText,
                          refs,
                        },
                      },
                    }
                  : n,
              ),
            });
          }}
          onAddEdge={(sourceId, targetId) => {
            if (dsl.edges.some((e) => e.source === sourceId && e.target === targetId)) return;
            commitDsl({
              ...dsl,
              edges: [
                ...dsl.edges,
                { id: `e_${Date.now().toString(36)}`, source: sourceId, target: targetId },
              ],
            });
          }}
        />
      </div>
    </div>
  );
}
