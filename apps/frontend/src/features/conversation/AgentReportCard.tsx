import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, Check, Copy, GitBranch } from 'lucide-react';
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

function buildBusinessSummary(
  snapshot: RunSnapshot | null,
  steps: SubagentTraceStep[],
  fallbackContent?: string,
): string {
  const outputEntries: string[] = [];
  for (const step of steps) {
    const runtime = snapshot?.nodes[step.nodeId];
    const latest = runtime?.attempts[runtime.attempts.length - 1];
    const out = latest?.output;
    if (out) {
      if (typeof out.summary === 'string' && out.summary.trim()) {
        outputEntries.push(`**${step.label}**：${out.summary.trim()}`);
      } else if (typeof out.message === 'string' && out.message.trim()) {
        outputEntries.push(`**${step.label}**：${out.message.trim()}`);
      } else if (typeof out.feedback === 'string' && out.feedback.trim()) {
        outputEntries.push(`**${step.label}**：${out.feedback.trim()}`);
      }
    }
  }

  if (outputEntries.length > 0) {
    return outputEntries.join('\n\n');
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

  if (!runId) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3">
        <MarkdownContent content={fallbackContent || '收到任务。'} />
      </div>
    );
  }

  const reportableNodes = (dsl?.nodes ?? []).filter((n) => REPORTABLE_TYPES.has(n.type));
  const steps: SubagentTraceStep[] =
    reportableNodes.length > 0
      ? reportableNodes.map((n) => ({
          nodeId: n.id,
          label: n.label,
          type: n.type,
          status: snapshot?.nodes[n.id]?.status ?? 'idle',
        }))
      : Object.entries(snapshot?.nodes ?? {})
          .filter(([id]) => id !== 'nd_start' && id !== 'nd_end')
          .map(([id, runtime]) => ({
            nodeId: id,
            label: id,
            type: 'agent',
            status: runtime.status,
          }));

  const narrative = buildBusinessSummary(snapshot, steps, fallbackContent);
  const artifacts = snapshot?.artifacts ?? [];
  const runTasks = pendingHumanTasks.filter(
    (t) => t.runId === runId && t.status === 'pending',
  );

  async function handleCopy() {
    await navigator.clipboard.writeText(narrative);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div data-testid={`agent-report-${runId}`} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)]">
            <Bot className="h-3.5 w-3.5 text-[var(--primary)]" />
          </div>
          <span className="font-medium text-[var(--foreground)]">协作助手</span>
          <StatusBadge status={snapshot?.status ?? 'pending'} />
        </div>

        <div className="flex items-center gap-1">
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
            variant="outline"
            size="sm"
            onClick={() => onOpenTopology(runId)}
            className="h-7 gap-1.5 px-2.5 text-xs"
          >
            <GitBranch className="h-3.5 w-3.5" />
            执行拓扑
          </Button>
        </div>
      </div>

      {/* 自然语言结果摘要 */}
      <MarkdownContent content={narrative} />

      {/* 可折叠子 Agent 执行轨迹 */}
      <SubagentTrace
        steps={steps}
        selectedNodeId={selectedNodeId}
        onSelectNode={(nodeId) => {
          const label = steps.find((s) => s.nodeId === nodeId)?.label;
          onSelectNode(nodeId, runId, label);
        }}
      />

      {/* 交付产物点击预览 */}
      {artifacts.length > 0 && (
        <AttachmentChips
          items={artifacts.map((a) => ({
            id: a.artifactId,
            name: a.name,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
          }))}
          testIdPrefix="report-artifact"
          onSelect={(item) => {
            const found = artifacts.find((a) => a.artifactId === item.id);
            if (found) onSelectArtifact(found, runId);
          }}
        />
      )}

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
  const dsl = historyQuery.data?.dsl ?? null;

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
