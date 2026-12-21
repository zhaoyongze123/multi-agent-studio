import { useEffect, useMemo, useRef, useState } from 'react';
import { FlaskConical, Play, Square, X } from 'lucide-react';
import { toast } from 'sonner';
import type { ArtifactRefDto } from '@studio/contracts';
import { resolveWorkflowInputs, type WorkflowDSL } from '@studio/workflow-dsl';
import { DynamicSchemaForm } from '@/components/composite/DynamicSchemaForm';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { ArtifactViewer } from '@/components/workflow/ArtifactViewer';
import { BusinessResultCard } from '@/features/conversation/activity/BusinessResultCard';
import { RunActivityTimeline } from '@/features/conversation/activity/RunActivityTimeline';
import { projectRunActivities } from '@/features/conversation/run-activity-projection';
import { useRunStream } from '@/hooks/useRunStream';
import { studioApi } from '@/lib/api';
import { useCanvasWorkspace } from '@/stores/runtime-store';

export interface StudioTestConsoleProps {
  workflowId: string;
  dsl: WorkflowDSL;
  valid: boolean;
  onClose: () => void;
  onSelectNode?: (nodeId: string) => void;
  onActiveRunChange?: (runId: string | null) => void;
}

/**
 * Studio 内置草稿测试控制台：
 * - 复用 DynamicSchemaForm、useRunStream、RunActivityTimeline、BusinessResultCard 与 POST /api/workflows/:id/test-runs
 * - 通过局部 CanvasWorkspaceContext 切换当前画布实时预览态，不影响其他路由
 */
export function StudioTestConsole({
  workflowId,
  dsl,
  valid,
  onClose,
  onSelectNode,
  onActiveRunChange,
}: StudioTestConsoleProps) {
  const [testRunId, setTestRunId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [quickTask, setQuickTask] = useState('');
  const [lastInput, setLastInput] = useState<Record<string, unknown> | null>(null);
  const [previewArtifact, setPreviewArtifact] = useState<ArtifactRefDto | null>(null);
  const startingRef = useRef(false);

  const setMode = useCanvasWorkspace((s) => s.setMode);
  const focusExecutionTarget = useCanvasWorkspace((s) => s.focusExecutionTarget);

  const stream = useRunStream(testRunId);
  const snapshot = stream.snapshot;

  useEffect(() => {
    onActiveRunChange?.(testRunId);
    setMode(testRunId ? 'live' : 'design');
  }, [testRunId, setMode, onActiveRunChange]);

  useEffect(() => {
    return () => {
      onActiveRunChange?.(null);
      setMode('design');
    };
  }, [setMode, onActiveRunChange]);

  const startInputs = useMemo(() => resolveWorkflowInputs(dsl), [dsl]);

  const isCancelling = cancelling || snapshot?.status === 'cancelling';
  const isRunning = Boolean(
    testRunId &&
      (!snapshot ||
        snapshot.runId !== testRunId ||
        snapshot.status === 'pending' ||
        snapshot.status === 'running' ||
        snapshot.status === 'waiting_human' ||
        snapshot.status === 'cancelling'),
  );

  const activities = useMemo(
    () =>
      projectRunActivities({
        runId: testRunId,
        events: stream.events,
        dsl: stream.dsl ?? dsl,
        pendingHumanTasks: stream.humanTasks,
        snapshot,
      }),
    [testRunId, stream.events, stream.dsl, stream.humanTasks, dsl, snapshot],
  );

  const runTestWithInput = async (input: Record<string, unknown>) => {
    if (startingRef.current || isRunning) {
      toast.warning('当前已有测试运行正在执行，请等待完成或先停止后再发起');
      return;
    }
    if (!valid) {
      toast.error('请先修复画布中的校验错误后再启动草稿测试');
      return;
    }
    startingRef.current = true;
    setStarting(true);
    setLastInput(input);
    try {
      const res = await studioApi.startDraftTestRun(workflowId, dsl, input);
      setTestRunId(res.runId);
      toast.success('已启动草稿测试运行');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '启动草稿测试失败');
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  const handleCloseConsole = () => {
    if (
      isRunning &&
      !window.confirm('当前草稿测试仍在执行中，关闭控制台不会停止后台运行，确定关闭吗？')
    ) {
      return;
    }
    onClose();
  };

  const handleCancel = async () => {
    if (!testRunId || cancelling) return;
    setCancelling(true);
    try {
      await studioApi.cancelRun(testRunId);
      toast.success('已取消测试运行');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '取消失败');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div
      data-testid="studio-test-console"
      className="flex h-full flex-col border-t border-[var(--border)] bg-[var(--card)]"
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--border)] px-4">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <FlaskConical className="h-3.5 w-3.5 text-[var(--primary)]" />
          <span>草稿测试控制台</span>
          {snapshot && (
            <span data-testid="studio-test-run-status">
              <StatusBadge status={snapshot.status} />
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {isRunning && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isCancelling}
              onClick={() => void handleCancel()}
              className="h-7 gap-1 text-xs text-[var(--destructive)]"
            >
              <Square className="h-3 w-3" />
              {isCancelling ? '取消中...' : '停止'}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleCloseConsole}
            aria-label="关闭测试控制台"
            className="h-7 w-7"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y overflow-hidden md:grid-cols-12 md:divide-x md:divide-y-0">
        <div className="overflow-y-auto p-4 md:col-span-4">
          {startInputs.length > 0 ? (
            <DynamicSchemaForm
              fields={startInputs}
              submitting={starting || isRunning}
              submitLabel={starting ? '启动中...' : isRunning ? '测试执行中...' : '运行草稿测试'}
              submitTestId="studio-run-test-btn"
              testIdPrefix="studio-test-input"
              onSubmit={runTestWithInput}
            />
          ) : (
            <div className="space-y-3">
              <div className="text-xs font-medium text-[var(--foreground)]">测试任务指令</div>
              <Textarea
                data-testid="studio-test-quick-input"
                rows={4}
                value={quickTask}
                onChange={(e) => setQuickTask(e.target.value)}
                placeholder="输入测试任务内容（将作为 task / requirement 传入流程起点）..."
              />
              <Button
                type="button"
                size="sm"
                data-testid="studio-run-test-btn"
                disabled={starting || isRunning || !quickTask.trim()}
                onClick={() =>
                  void runTestWithInput({ task: quickTask.trim(), requirement: quickTask.trim() })
                }
                className="w-full gap-1.5"
              >
                <Play className="h-3.5 w-3.5" />
                {starting ? '启动中...' : isRunning ? '测试执行中...' : '运行草稿测试'}
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-3 overflow-y-auto p-4 md:col-span-8">
          {(snapshot?.status === 'failed' || snapshot?.status === 'cancel_failed') &&
            snapshot.error && (
              <div className="rounded-md border border-[var(--destructive)]/40 bg-[var(--destructive)]/5 px-3 py-2 text-xs text-[var(--destructive)]">
                {snapshot.error}
              </div>
            )}
          {!testRunId ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--muted-foreground)]">
              在左侧填写测试参数后点击「运行草稿测试」，画布将实时高亮展示节点执行与输出。
            </div>
          ) : (
            <>
              {snapshot?.status === 'completed' && (
                <BusinessResultCard
                  output={stream.runRecord?.outputJson ?? snapshot.output ?? null}
                  dsl={stream.dsl ?? dsl}
                  artifacts={snapshot.artifacts}
                  onSelectArtifact={(art) => setPreviewArtifact(art)}
                />
              )}
              {snapshot && (
                <details
                  data-testid="studio-runtime-values"
                  className="rounded-lg border border-[var(--border)] bg-[var(--background)]/40 p-3 text-xs"
                >
                  <summary className="cursor-pointer font-medium text-[var(--foreground)]">
                    变量运行值（实际值）
                  </summary>
                  <div className="mt-2 space-y-2">
                    {lastInput && (
                      <div>
                        <div className="mb-1 text-[11px] font-medium text-[var(--muted-foreground)]">
                          流程输入 start.*
                        </div>
                        <pre className="max-h-32 overflow-auto rounded bg-[var(--muted)] p-2 font-mono text-[10px]">
                          {JSON.stringify(lastInput, null, 2)}
                        </pre>
                      </div>
                    )}
                    {dsl.nodes
                      .filter((n) => snapshot.nodes[n.id])
                      .map((n) => {
                        const state = snapshot.nodes[n.id]!;
                        const latest = state.attempts[state.attempts.length - 1];
                        return (
                          <div key={n.id} data-testid={`studio-runtime-value-${n.id}`}>
                            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                              <span>{n.label}</span>
                              <span className="font-mono text-[10px]">{n.id}</span>
                              <StatusBadge status={state.status} category="execution" />
                            </div>
                            <pre className="max-h-32 overflow-auto rounded bg-[var(--muted)] p-2 font-mono text-[10px]">
                              {JSON.stringify(
                                latest?.output ?? latest?.streamingText ?? latest?.error ?? null,
                                null,
                                2,
                              )}
                            </pre>
                          </div>
                        );
                      })}
                    {snapshot.output && (
                      <div>
                        <div className="mb-1 text-[11px] font-medium text-[var(--muted-foreground)]">
                          流程最终输出
                        </div>
                        <pre className="max-h-32 overflow-auto rounded bg-[var(--muted)] p-2 font-mono text-[10px]">
                          {JSON.stringify(snapshot.output, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                </details>
              )}
              <RunActivityTimeline
                runId={testRunId}
                activities={activities}
                isRunning={isRunning}
                status={snapshot?.status}
                onSelectAgentActivity={(act) => {
                  if (!act.nodeId) return;
                  focusExecutionTarget(testRunId, {
                    kind: 'node',
                    id: act.nodeId,
                    attempt: act.attempt,
                    invocationId: act.invocationId,
                  });
                  onSelectNode?.(act.nodeId);
                }}
                onInspectNode={(nodeId) => onSelectNode?.(nodeId)}
                onSelectHandoff={(edgeId) =>
                  focusExecutionTarget(testRunId, { kind: 'edge', id: edgeId })
                }
                onSelectArtifact={(art) => setPreviewArtifact(art)}
              />
            </>
          )}
        </div>
      </div>

      <Dialog
        open={Boolean(previewArtifact)}
        onOpenChange={(open) => !open && setPreviewArtifact(null)}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewArtifact?.name ?? '产物预览'}</DialogTitle>
          </DialogHeader>
          {previewArtifact && <ArtifactViewer artifacts={[previewArtifact]} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
