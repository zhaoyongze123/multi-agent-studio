import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Terminal, X } from 'lucide-react';
import type { HumanTaskDto, RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { selectInspectorVM } from '../../features/runtime/view-models.ts';
import { MarkdownContent } from '../blocks/ai-elements/MarkdownContent.tsx';
import { EmptyState } from '../composite/EmptyState.tsx';
import { HumanTaskForm } from '../composite/HumanTaskForm.tsx';
import { StatusBadge } from '../composite/StatusBadge.tsx';
import { Button } from '../ui/button.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.tsx';
import { BusinessResultCard } from '../../features/conversation/activity/BusinessResultCard.tsx';
import {
  buildExecutionPresentation,
  shouldRenderNarrative,
} from '../../features/conversation/business-presentation.ts';
import { ArtifactViewer } from './ArtifactViewer.tsx';

export interface ExecutionInspectorProps {
  dsl: WorkflowDSL;
  runId?: string | null;
  nodeId?: string | null;
  attempt?: number;
  invocationId?: string;
  snapshot?: RunSnapshot | null;
  viewMode?: 'business' | 'developer';
  pendingHumanTasks?: HumanTaskDto[];
  onClose?: () => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  className?: string;
}

const NODE_TYPE_LABELS: Record<string, string> = {
  agent: '智能体节点',
  supervisor: '协调智能体',
  human: '人工核验',
  condition: '条件分支',
  parallel: '并行执行',
  merge: '结果汇聚',
  loop: '循环控制',
  subflow: '子流程',
  start: '流程起点',
  end: '流程终点',
};

/**
 * L3 ExecutionInspector: 运行态/回放态节点检查器（纯展示层，所有节点/调用/人工待办投影收口在 selectInspectorVM）。
 */
export function ExecutionInspector({
  dsl,
  runId,
  nodeId,
  attempt,
  invocationId,
  snapshot,
  viewMode = 'developer',
  pendingHumanTasks = [],
  onClose,
  onResolveHumanTask,
  className,
}: ExecutionInspectorProps) {
  const vm = useMemo(
    () =>
      selectInspectorVM({
        dsl,
        snapshot,
        runId,
        nodeId,
        attempt,
        invocationId,
        pendingHumanTasks,
      }),
    [dsl, snapshot, runId, nodeId, attempt, invocationId, pendingHumanTasks],
  );

  if (!vm) return null;
  const { node, title, status, attempts, allArtifacts, activeHumanTask } = vm;

  return (
    <aside
      data-testid="agent-inspector"
      data-view-mode={viewMode}
      className={
        className ??
        'workspace-pane-enter flex h-full w-[420px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--card)]'
      }
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {viewMode === 'business'
                ? (NODE_TYPE_LABELS[node.type] ?? node.type)
                : `${node.type.toUpperCase()} · ${node.id}`}
            </span>
            {status && <StatusBadge status={status} />}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold">{title}</div>
        </div>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="关闭检查器"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {activeHumanTask && onResolveHumanTask && (
          <HumanTaskForm
            task={activeHumanTask}
            onResolve={onResolveHumanTask}
            testIdPrefix={`inspector-human-${activeHumanTask.taskId}`}
            submitTestId="resolve-human-task-btn"
          />
        )}

        <Tabs defaultValue="attempts" className="w-full">
          <TabsList className="w-full">
            <TabsTrigger value="attempts" className="flex-1">
              执行轮次 ({attempts.length})
            </TabsTrigger>
            <TabsTrigger value="artifacts" className="flex-1">
              产物 ({allArtifacts.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="attempts" className="space-y-3">
            {attempts.length === 0 ? (
              <EmptyState title="暂无执行记录" description="该节点尚未开始执行。" />
            ) : (
              attempts.map((att) => {
                const nodeOutputSchema =
                  node.type === 'agent' || node.type === 'supervisor'
                    ? node.config.outputSchema
                    : undefined;
                const execution = buildExecutionPresentation({
                  output: att.output,
                  streamingText: att.streamingText,
                  dsl,
                  outputSchema: nodeOutputSchema,
                });
                const technicalFields = execution.presentation.technicalFields;

                const technicalDiagnosticsBlock =
                  technicalFields.length > 0 ? (
                    <div
                      data-testid={`inspector-technical-fields-${att.attempt}`}
                      className="space-y-1.5 rounded-md border border-[var(--border)] bg-[var(--muted)]/35 p-2.5"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                        <Terminal className="h-3 w-3 shrink-0" />
                        <span>技术诊断字段（{technicalFields.length}）</span>
                      </div>
                      <dl className="grid grid-cols-1 gap-y-1 text-[11px]">
                        {technicalFields.map((tf) => (
                          <div
                            key={tf.key}
                            className="flex items-baseline justify-between gap-3 border-b border-[var(--border)]/40 py-1 last:border-b-0"
                          >
                            <dt className="shrink-0 text-[var(--muted-foreground)]">{tf.label}</dt>
                            <dd className="min-w-0 break-all text-right font-mono text-[var(--foreground)]">
                              {tf.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ) : null;

                if (viewMode === 'business') {
                  const narrative = execution.narrative;
                  return (
                    <div
                      key={att.key}
                      data-testid={`attempt-card-${att.attempt}`}
                      className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] p-3"
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span className="inline-flex items-center gap-1.5 text-[var(--foreground)]">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                          {att.name && <span>{att.name} · </span>}第 {att.attempt} 轮执行
                        </span>
                        <StatusBadge status={att.status} category="execution" />
                      </div>

                      {narrative &&
                        shouldRenderNarrative(narrative, execution.presentation.headline) && (
                          <div className="text-xs leading-relaxed text-[var(--foreground)]">
                            <MarkdownContent
                              content={narrative}
                              isAnimating={att.status === 'running'}
                            />
                          </div>
                        )}

                      {execution.output && (
                        <BusinessResultCard
                          output={execution.output}
                          dsl={dsl}
                          outputSchema={nodeOutputSchema}
                          surface="diagnostic"
                          narrative={narrative}
                          hideHeadline={Boolean(narrative)}
                          artifacts={[]}
                          compact
                          testId={`inspector-result-${att.attempt}`}
                        />
                      )}

                      {execution.structuredInProgress && att.status === 'running' && (
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          正在生成结构化结果…
                        </p>
                      )}

                      {technicalDiagnosticsBlock}

                      {att.error && (
                        <div className="rounded-md bg-[var(--destructive)]/10 px-2.5 py-2 text-xs text-[var(--destructive)]">
                          {att.error}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={att.key}
                    data-testid={`attempt-card-${att.attempt}`}
                    className="space-y-2 rounded-lg border border-[var(--border)] p-3"
                  >
                    <div className="flex items-center justify-between font-medium">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                        {att.name && <span>{att.name} · </span>}第 {att.attempt} 轮执行
                      </span>
                      <StatusBadge status={att.status} category="execution" />
                    </div>

                    {att.sessionCode && (
                      <div className="truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                        Session: {att.sessionCode}
                      </div>
                    )}

                    {technicalDiagnosticsBlock}

                    {att.input && (
                      <div>
                        <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">
                          输入与交接指令
                        </div>
                        <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                          {JSON.stringify(att.input, null, 2)}
                        </pre>
                      </div>
                    )}

                    {att.streamingText && (
                      <div>
                        <div className="mb-1 flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                          <Terminal className="h-3 w-3" /> 实时流式输出
                        </div>
                        <pre className="max-h-24 overflow-auto whitespace-pre-wrap rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                          {att.streamingText}
                        </pre>
                      </div>
                    )}

                    {(() => {
                      const rawDiag =
                        att.output &&
                        typeof att.output === 'object' &&
                        'protocolDiagnostics' in att.output
                          ? (att.output as Record<string, unknown>).protocolDiagnostics
                          : null;
                      if (!rawDiag || typeof rawDiag !== 'object') return null;
                      const diag = rawDiag as {
                        leakedProtocolCount?: number;
                        note?: string;
                        leakedProtocolRaw?: string[];
                      };
                      return (
                        <div
                          data-testid="inspector-protocol-diagnostics"
                          className="space-y-1.5 rounded-md border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-2.5 text-[11px]"
                        >
                          <div className="flex items-center gap-1.5 font-medium text-[var(--warning)]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              已拦截原始协议泄露（{String(diag.leakedProtocolCount ?? 1)} 段）
                            </span>
                          </div>
                          <p className="text-[var(--muted-foreground)]">
                            {diag.note ?? '模型在文本流中输出了原始协议标签，已隔离。'}
                          </p>
                          <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded bg-[var(--background)] p-2 font-mono text-[10px] text-[var(--foreground)]">
                            {JSON.stringify(diag.leakedProtocolRaw ?? [], null, 2)}
                          </pre>
                        </div>
                      );
                    })()}

                    {att.output && (
                      <div>
                        <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">
                          结构化输出与反馈
                        </div>
                        <pre className="max-h-40 overflow-auto rounded bg-[var(--muted)] p-2 font-mono text-[11px]">
                          {JSON.stringify(att.output, null, 2)}
                        </pre>
                      </div>
                    )}

                    {att.error && (
                      <div className="rounded-md bg-[var(--destructive)]/10 px-2.5 py-2 text-xs text-[var(--destructive)]">
                        {att.error}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="artifacts">
            <ArtifactViewer artifacts={allArtifacts} />
          </TabsContent>
        </Tabs>
      </div>
    </aside>
  );
}
