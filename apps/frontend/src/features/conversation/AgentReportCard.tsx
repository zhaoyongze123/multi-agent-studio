import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  GitBranch,
  Loader2,
  Wrench,
} from 'lucide-react';
import type { ArtifactRefDto, HumanTaskDto, RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { AttachmentChips } from '@/components/blocks/ai-elements/AttachmentChips';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import {
  SubagentTrace,
  type SubagentTraceStep,
} from '@/components/blocks/ai-elements/SubagentTrace';
import { HumanTaskForm } from '@/components/composite/HumanTaskForm';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { studioApi } from '@/lib/api';
import { useRuntimeStore } from '@/stores/runtime-store';
import { projectMessageParts, type MessagePart } from './message-projection';

export interface AgentReportCardProps {
  messageId?: string;
  runId: string | null;
  dsl?: WorkflowDSL | null;
  fallbackContent?: string;
  isActiveRun: boolean;
  selectedNodeId: string | null;
  pendingHumanTasks?: HumanTaskDto[];
  onSelectNode: (nodeId: string, runId: string, label?: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}

function getCopyableText(parts: MessagePart[]): string {
  const resultPart = parts.find((p) => p.kind === 'result');
  if (resultPart) return resultPart.headline;
  const subagents = parts
    .filter((p): p is Extract<MessagePart, { kind: 'subagent' }> => p.kind === 'subagent')
    .map((s) => s.summary || s.streamingText)
    .filter(Boolean);
  if (subagents.length > 0) return subagents.join('\n\n');
  const textPart = parts.find((p) => p.kind === 'text');
  return textPart ? textPart.text : '';
}

export function AgentReportCardView({
  messageId = 'msg',
  runId,
  snapshot,
  dsl,
  fallbackContent,
  selectedNodeId,
  pendingHumanTasks = [],
  onSelectNode,
  onSelectArtifact,
  onOpenTopology,
  onResolveHumanTask,
}: {
  messageId?: string;
  runId: string | null;
  snapshot: RunSnapshot | null;
  dsl: WorkflowDSL | null;
  fallbackContent?: string;
  selectedNodeId: string | null;
  pendingHumanTasks?: HumanTaskDto[];
  onSelectNode: (nodeId: string, runId: string, label?: string) => void;
  onSelectArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onResolveHumanTask?: (taskId: string, response: Record<string, unknown>) => Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const [showIntermediate, setShowIntermediate] = useState(false);

  const parts = projectMessageParts({
    message: { id: messageId, content: fallbackContent ?? '', runId },
    snapshot,
    dsl,
    pendingHumanTasks,
  });

  if (!runId) {
    return (
      <div className="py-1">
        <MarkdownContent content={fallbackContent || '收到任务。'} />
      </div>
    );
  }

  const textParts = parts.filter(
    (p): p is Extract<MessagePart, { kind: 'text' }> => p.kind === 'text',
  );
  const subagentParts = parts.filter(
    (p): p is Extract<MessagePart, { kind: 'subagent' }> => p.kind === 'subagent',
  );
  const toolParts = parts.filter(
    (p): p is Extract<MessagePart, { kind: 'tool' }> => p.kind === 'tool',
  );
  const resultPart = parts.find(
    (p): p is Extract<MessagePart, { kind: 'result' }> => p.kind === 'result',
  );
  const errorPart = parts.find(
    (p): p is Extract<MessagePart, { kind: 'error' }> => p.kind === 'error',
  );
  const humanTaskParts = parts.filter(
    (p): p is Extract<MessagePart, { kind: 'human_task' }> => p.kind === 'human_task',
  );
  const artifactParts = parts.filter(
    (p): p is Extract<MessagePart, { kind: 'artifact' }> => p.kind === 'artifact',
  );
  const finalArtifact = artifactParts.find((a) => a.isFinal)?.artifact;
  const intermediateArtifacts = artifactParts.filter((a) => !a.isFinal).map((a) => a.artifact);

  const traceSteps: SubagentTraceStep[] = subagentParts.map((s) => ({
    nodeId: s.nodeId,
    label: s.label,
    type: s.nodeType,
    status: s.status,
  }));

  const isRunning =
    !snapshot || snapshot.status === 'running' || snapshot.status === 'pending';

  async function handleCopy() {
    const text = getCopyableText(parts);
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div data-testid={`agent-report-${runId}`} className="group space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)]">
            <Bot className="h-3.5 w-3.5 text-[var(--primary)]" />
          </div>
          <span className="font-medium text-[var(--foreground)]">协作助手</span>
          {snapshot && snapshot.status !== 'completed' && (
            <StatusBadge status={snapshot.status} />
          )}
        </div>

        <div className="flex items-center gap-1 opacity-80 transition-opacity group-hover:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleCopy()}
            className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制' : '复制'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenTopology(runId)}
            className="h-7 gap-1 px-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <GitBranch className="h-3.5 w-3.5" />
            执行拓扑
          </Button>
        </div>
      </div>

      {/* 1. 主协作引导文本（尚无最终结果或运行中展示） */}
      {!resultPart &&
        textParts.map((tp) => (
          <MarkdownContent key={tp.id} content={tp.text} isAnimating={tp.isStreaming} />
        ))}

      {/* 2. 并行/独立子 Agent 实时流式汇报（运行中或存在多轮独立输出时逐个独立呈现） */}
      {(isRunning || !resultPart) &&
        subagentParts.map((sub) => {
          const body = sub.streamingText || sub.summary;
          if (!body && sub.status !== 'running') return null;
          return (
            <div
              key={sub.id}
              className="rounded-lg border border-[var(--border)] bg-[var(--card)]/70 px-3 py-2 text-xs"
            >
              <div className="mb-1 flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                {sub.status === 'running' && (
                  <Loader2 className="h-3 w-3 animate-spin text-[var(--primary)]" />
                )}
                <span>{sub.label}</span>
                {sub.attemptCount > 1 && (
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    · 第 {sub.attemptCount} 轮
                  </span>
                )}
              </div>
              {body && <MarkdownContent content={body} isAnimating={sub.status === 'running'} />}
            </div>
          );
        })}

      {/* 3. 活跃工具调用提示 */}
      {toolParts.some((t) => t.status === 'running') && (
        <div className="flex flex-wrap gap-1.5">
          {toolParts
            .filter((t) => t.status === 'running')
            .map((t) => (
              <span
                key={t.id}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--muted)]/50 px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]"
              >
                <Wrench className="h-3 w-3" />
                {t.nodeLabel} · {t.toolName}
              </span>
            ))}
        </div>
      )}

      {/* 4. 最终业务结果（结构化业务指标 + 自然语言结论） */}
      {resultPart && (
        <div className="space-y-2.5">
          <MarkdownContent content={resultPart.headline} />
          {resultPart.metrics.length > 0 && (
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 sm:grid-cols-3">
              {resultPart.metrics.map((m) => (
                <div key={m.key} className="min-w-0">
                  <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                    {m.label}
                  </div>
                  <div className="truncate text-sm font-semibold text-[var(--foreground)]">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. 异常说明 */}
      {errorPart && (
        <div className="flex items-start gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorPart.message}</span>
        </div>
      )}

      {/* 6. 最终交付产物优先突出，过程产物折叠收口 */}
      {finalArtifact && (
        <div className="space-y-1.5 pt-0.5">
          <AttachmentChips
            items={[
              {
                id: finalArtifact.artifactId,
                name: finalArtifact.name,
                mimeType: finalArtifact.mimeType,
                sizeBytes: finalArtifact.sizeBytes,
              },
            ]}
            testIdPrefix="report-artifact"
            onSelect={() => onSelectArtifact(finalArtifact, runId)}
          />
          {intermediateArtifacts.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowIntermediate((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                {showIntermediate ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                查看 {intermediateArtifacts.length} 个过程产物
              </button>
              {showIntermediate && (
                <div className="mt-1.5">
                  <AttachmentChips
                    items={intermediateArtifacts.map((a) => ({
                      id: a.artifactId,
                      name: a.name,
                      mimeType: a.mimeType,
                      sizeBytes: a.sizeBytes,
                    }))}
                    testIdPrefix="report-artifact"
                    onSelect={(item) => {
                      const found = intermediateArtifacts.find(
                        (a) => a.artifactId === item.id,
                      );
                      if (found) onSelectArtifact(found, runId);
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 7. 轻量可折叠子 Agent 协作轨迹 */}
      <SubagentTrace
        steps={traceSteps}
        runStatus={snapshot?.status}
        selectedNodeId={selectedNodeId}
        onSelectNode={(nodeId) => {
          const label = traceSteps.find((s) => s.nodeId === nodeId)?.label;
          onSelectNode(nodeId, runId, label);
        }}
      />

      {/* 8. 内联人工介入 */}
      {humanTaskParts.length > 0 && onResolveHumanTask && (
        <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3">
          {humanTaskParts.map(({ task }) => (
            <HumanTaskForm
              key={task.taskId}
              task={task}
              onResolve={onResolveHumanTask}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * 基于 Message Parts Projection 的多智能体对话汇报组件：
 * - 当前活跃 Run 直接订阅 useRuntimeStore 实时快照
 * - 历史消息按需拉取只读快照，实现与 TabbedSideWorkspace 的双向联动
 */
export function AgentReportCard(props: AgentReportCardProps) {
  const liveSnapshot = useRuntimeStore((s) => s.snapshot);
  const useLive = Boolean(
    props.isActiveRun && props.runId && liveSnapshot?.runId === props.runId,
  );

  const historyQuery = useQuery({
    queryKey: ['run-snapshot', props.runId],
    queryFn: () => studioApi.getRunSnapshot(props.runId!),
    enabled: Boolean(props.runId && !useLive),
  });

  const snapshot = useLive ? liveSnapshot : (historyQuery.data?.snapshot ?? null);
  const dsl = props.dsl ?? historyQuery.data?.dsl ?? null;

  return (
    <AgentReportCardView
      messageId={props.messageId}
      runId={props.runId}
      snapshot={snapshot}
      dsl={dsl}
      fallbackContent={props.fallbackContent}
      selectedNodeId={props.selectedNodeId}
      pendingHumanTasks={props.pendingHumanTasks}
      onSelectNode={props.onSelectNode}
      onSelectArtifact={props.onSelectArtifact}
      onOpenTopology={props.onOpenTopology}
      onResolveHumanTask={props.onResolveHumanTask}
    />
  );
}
