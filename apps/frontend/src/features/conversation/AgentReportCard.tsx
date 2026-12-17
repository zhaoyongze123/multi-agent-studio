import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, Check, ChevronDown, ChevronRight, Copy, GitBranch } from 'lucide-react';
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

export interface AgentReportCardProps {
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

const REPORTABLE_TYPES = new Set(['agent', 'supervisor', 'human']);

function buildBusinessNarrative(
  snapshot: RunSnapshot | null,
  steps: SubagentTraceStep[],
  fallbackContent?: string,
): string {
  const completedOutputs: string[] = [];
  const streamingParts: string[] = [];

  for (const step of steps) {
    const runtime = snapshot?.nodes[step.nodeId];
    const latest = runtime?.attempts[runtime.attempts.length - 1];
    const out = latest?.output;
    if (out) {
      if (typeof out.summary === 'string' && out.summary.trim()) {
        completedOutputs.push(out.summary.trim());
      } else if (typeof out.message === 'string' && out.message.trim()) {
        completedOutputs.push(out.message.trim());
      } else if (typeof out.feedback === 'string' && out.feedback.trim()) {
        completedOutputs.push(out.feedback.trim());
      }
    } else if (runtime?.status === 'running' && latest?.streamingText?.trim()) {
      streamingParts.push(latest.streamingText.trim());
    }
  }

  if (completedOutputs.length > 0) {
    const primary = completedOutputs[completedOutputs.length - 1]!;
    if (completedOutputs.length === 1) return primary;
    const details = completedOutputs
      .slice(0, -1)
      .map((line) => `- ${line}`)
      .join('\n');
    return `${primary}\n\n${details}`;
  }

  if (streamingParts.length > 0) {
    return streamingParts.join('\n\n');
  }

  return fallbackContent || '正在协调多智能体团队为您处理任务...';
}

export function AgentReportCardView({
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

  if (!runId) {
    return (
      <div className="py-1">
        <MarkdownContent content={fallbackContent || '收到任务。'} />
      </div>
    );
  }

  const reportableNodes = (dsl?.nodes ?? []).filter((n) => REPORTABLE_TYPES.has(n.type));
  // 仅纳入实际执行过或运行中的节点，避免未触发的条件分支拉低完成率
  const executedSteps: SubagentTraceStep[] = (
    reportableNodes.length > 0
      ? reportableNodes
          .filter((n) => snapshot?.nodes[n.id] !== undefined)
          .map((n) => ({
            nodeId: n.id,
            label: n.label,
            type: n.type,
            status: snapshot?.nodes[n.id]?.status ?? 'pending',
          }))
      : Object.entries(snapshot?.nodes ?? {})
          .filter(([id]) => id !== 'nd_start' && id !== 'nd_end')
          .map(([id, runtime]) => ({
            nodeId: id,
            label: id,
            type: 'agent',
            status: runtime.status,
          }))
  );

  const narrative = buildBusinessNarrative(snapshot, executedSteps, fallbackContent);
  const isAnimating = snapshot?.status === 'running' || snapshot?.status === 'pending';
  const artifacts = snapshot?.artifacts ?? [];
  const finalArtifact = artifacts.length > 0 ? artifacts[artifacts.length - 1] : undefined;
  const intermediateArtifacts = artifacts.length > 1 ? artifacts.slice(0, -1) : [];

  const runTasks = pendingHumanTasks.filter(
    (t) => t.runId === runId && t.status === 'pending',
  );

  async function handleCopy() {
    await navigator.clipboard.writeText(narrative);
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

      {/* 自然语言流式结果 */}
      <MarkdownContent content={narrative} isAnimating={isAnimating} />

      {/* 最终交付产物优先突出，过程产物折叠收口 */}
      {finalArtifact && (
        <div className="space-y-1.5 pt-1">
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

      {/* 轻量可折叠子 Agent 协作轨迹 */}
      <SubagentTrace
        steps={executedSteps}
        runStatus={snapshot?.status}
        selectedNodeId={selectedNodeId}
        onSelectNode={(nodeId) => {
          const label = executedSteps.find((s) => s.nodeId === nodeId)?.label;
          onSelectNode(nodeId, runId, label);
        }}
      />

      {/* 内联人工介入 */}
      {runTasks.length > 0 && onResolveHumanTask && (
        <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3">
          {runTasks.map((task) => (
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
 * 自然语言优先的多智能体对话汇报卡片：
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
