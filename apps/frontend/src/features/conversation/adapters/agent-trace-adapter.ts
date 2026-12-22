import type { WorkflowRunStatus } from '@studio/contracts';
import {
  formatDurationLabel,
  formatToolDisplayName,
  formatToolSummaryLabel,
} from '../../../components/blocks/ai-elements/chat-utils';
import type { UnifiedToolCallItem } from '../../../components/blocks/ai-elements/ToolCallCard';
import type {
  AgentRunActivity,
  GroupRunActivity,
  RunActivity,
  ToolRunActivity,
} from '../run-activity-projection';

export type UpstreamTraceStatus = 'running' | 'error' | 'pending' | undefined;

export interface WorkflowTraceHeaderVM {
  title: string;
  description: string | null;
  status: UpstreamTraceStatus;
  subtitle: string | null;
}

export interface ToolTraceVM {
  id: string;
  callId: string;
  toolName: string;
  displayTitle: string;
  traceTitle: string;
  traceStatus: UpstreamTraceStatus;
  status: 'running' | 'completed' | 'failed';
  durationLabel: string;
  summaryText: string;
  connectorId?: string;
  hasTechnicalAlias: boolean;
  hasDetails: boolean;
  argsText: string | null;
  resultText: string | null;
  errorText: string | null;
}

export interface SubagentTraceHeaderVM {
  stepKey: string;
  title: string;
  traceStatus: UpstreamTraceStatus;
  durationLabel: string;
  isRunning: boolean;
  isFailed: boolean;
}

export interface GroupTraceHeaderVM {
  id: string;
  title: string;
  description: string;
  traceStatus: UpstreamTraceStatus;
  completedCount: number;
  totalCount: number;
}

export function formatTraceCodePayload(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function mapActivityStatusToTraceStatus(
  status: string | undefined,
  isRunning = false,
): UpstreamTraceStatus {
  if (isRunning || status === 'running' || status === 'retrying' || status === 'cancelling') {
    return 'running';
  }
  if (status === 'failed' || status === 'cancel_failed') {
    return 'error';
  }
  if (status === 'pending' || status === 'waiting_human') {
    return 'pending';
  }
  return undefined;
}

export function findActiveStepLabel(activities: RunActivity[]): string | null {
  for (let i = activities.length - 1; i >= 0; i -= 1) {
    const act = activities[i];
    if (!act) continue;
    if (act.kind === 'group') {
      const nested = findActiveStepLabel(act.members);
      if (nested) return nested;
    } else if (act.kind === 'agent' && (act.status === 'running' || act.status === 'retrying')) {
      const runningTool = [...(act.parts ?? [])]
        .reverse()
        .find(
          (
            p,
          ): p is Extract<NonNullable<AgentRunActivity['parts']>[number], { kind: 'activity' }> =>
            p.kind === 'activity' &&
            p.activity.kind === 'tool' &&
            p.activity.status === 'running',
        );
      if (runningTool && runningTool.activity.kind === 'tool') {
        return `${act.actor.name} · ${formatToolDisplayName(runningTool.activity.toolName)}`;
      }
      return act.actor.name;
    }
  }
  return null;
}

export function adaptWorkflowTraceHeader({
  workflowName,
  status,
  isRunning,
  activeStepLabel,
  countLabel,
}: {
  workflowName: string | null | undefined;
  status: WorkflowRunStatus | undefined;
  isRunning: boolean;
  activeStepLabel: string | null;
  countLabel: string;
}): WorkflowTraceHeaderVM {
  const baseTitle = workflowName?.trim() || '协作过程';
  let subtitle: string | null = null;

  if (status === 'waiting_human') {
    subtitle = '等待人工确认';
  } else if (status === 'cancelling') {
    subtitle = '正在取消';
  } else if (status === 'cancel_failed') {
    subtitle = '取消失败';
  } else if (status === 'cancelled') {
    subtitle = '已取消';
  } else if (status === 'failed') {
    subtitle = '执行异常';
  } else if (isRunning || status === 'running' || status === 'pending') {
    subtitle = activeStepLabel ? `正在执行：${activeStepLabel}` : '协同执行中';
  }

  const descriptionParts = [subtitle, countLabel].filter(
    (part): part is string => Boolean(part && part.trim().length > 0),
  );

  return {
    title: baseTitle,
    subtitle,
    description: descriptionParts.length > 0 ? descriptionParts.join(' · ') : null,
    status: mapActivityStatusToTraceStatus(status, isRunning),
  };
}

export function adaptSubagentHeader(act: AgentRunActivity): SubagentTraceHeaderVM {
  const suffix =
    act.ordinal !== undefined
      ? ` · 任务 ${act.ordinal + 1}`
      : act.supervisorTurn !== undefined
        ? ` · 第 ${act.supervisorTurn} 次决策`
        : '';
  const isRunning = act.status === 'running' || act.status === 'retrying';
  const isFailed = act.status === 'failed';

  return {
    stepKey: `${act.nodeId ?? act.id}-${act.attempt ?? 1}`,
    title: `${act.actor.name}${suffix}`,
    traceStatus: mapActivityStatusToTraceStatus(act.status, isRunning),
    durationLabel: formatDurationLabel(act.durationMs),
    isRunning,
    isFailed,
  };
}

export function adaptGroupHeader(activity: GroupRunActivity): GroupTraceHeaderVM {
  const completedCount = activity.members.filter((m) => m.status === 'succeeded').length;
  const totalCount = activity.members.length;
  return {
    id: activity.id,
    title: activity.actor.name,
    description: `${completedCount}/${totalCount} 已完成`,
    traceStatus: mapActivityStatusToTraceStatus(activity.status, activity.status === 'running'),
    completedCount,
    totalCount,
  };
}

export function adaptToolActivityItem(
  tool: UnifiedToolCallItem,
  mode: 'business' | 'diagnostic' = 'business',
): ToolTraceVM {
  const displayTitle =
    mode === 'business' ? formatToolDisplayName(tool.toolName) : tool.toolName;
  const hasTechnicalAlias = mode === 'business' && displayTitle !== tool.toolName;
  const summaryText =
    mode === 'business' ? formatToolSummaryLabel(tool.summary) : (tool.summary ?? '');
  const durationLabel = formatDurationLabel(tool.durationMs);
  const argsText =
    tool.args && Object.keys(tool.args).length > 0 ? formatTraceCodePayload(tool.args) : null;
  const resultText =
    tool.result !== undefined ? formatTraceCodePayload(tool.result) : null;
  const errorText = tool.error?.trim() ? tool.error : null;

  const prefix =
    tool.status === 'running' ? '正在' : tool.status === 'failed' ? '失败 · ' : '';
  const traceTitle = summaryText
    ? `${prefix}${displayTitle} · ${summaryText}`
    : `${prefix}${displayTitle}`;

  return {
    id: tool.callId,
    callId: tool.callId,
    toolName: tool.toolName,
    displayTitle,
    traceTitle,
    traceStatus:
      tool.status === 'running'
        ? 'running'
        : tool.status === 'failed'
          ? 'error'
          : undefined,
    status: tool.status,
    durationLabel,
    summaryText,
    connectorId: tool.connectorId,
    hasTechnicalAlias,
    hasDetails: Boolean(argsText || resultText || errorText || hasTechnicalAlias),
    argsText,
    resultText,
    errorText,
  };
}

export function extractAgentToolTraceItems(act: AgentRunActivity): UnifiedToolCallItem[] {
  const items: UnifiedToolCallItem[] = [];
  for (const part of act.parts ?? []) {
    if (part.kind === 'activity' && part.activity.kind === 'tool') {
      const child: ToolRunActivity = part.activity;
      const mappedStatus: 'running' | 'completed' | 'failed' =
        child.status === 'running'
          ? 'running'
          : child.status === 'failed'
            ? 'failed'
            : 'completed';
      items.push({
        callId: child.callId || child.id,
        toolName: child.toolName,
        status: mappedStatus,
        summary: child.summary,
        durationMs: child.durationMs,
        connectorId: child.connectorId,
        args: child.args,
        result: child.result,
        error: child.error,
      });
    }
  }
  return items;
}
