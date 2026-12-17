import type {
  ArtifactRefDto,
  HumanTaskDto,
  MessageDto,
  NodeExecutionStatus,
  RunSnapshot,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';

export type MessagePart =
  | {
      id: string;
      kind: 'text';
      text: string;
      isStreaming: boolean;
    }
  | {
      id: string;
      kind: 'progress';
      status: RunSnapshot['status'];
      completedCount: number;
      totalCount: number;
      label: string;
    }
  | {
      id: string;
      kind: 'subagent';
      nodeId: string;
      label: string;
      nodeType: string;
      status: NodeExecutionStatus;
      attemptCount: number;
      streamingText: string;
      summary: string;
      error?: string;
    }
  | {
      id: string;
      kind: 'tool';
      nodeId: string;
      nodeLabel: string;
      callId: string;
      toolName: string;
      status: 'running' | 'completed' | 'failed';
    }
  | {
      id: string;
      kind: 'artifact';
      artifact: ArtifactRefDto;
      isFinal: boolean;
    }
  | {
      id: string;
      kind: 'human_task';
      task: HumanTaskDto;
    }
  | {
      id: string;
      kind: 'error';
      message: string;
    }
  | {
      id: string;
      kind: 'result';
      headline: string;
      metrics: Array<{ key: string; label: string; value: string }>;
    };

const COLLABORATIVE_NODE_TYPES = new Set(['agent', 'supervisor', 'human']);

function formatMetricValue(
  val: unknown,
  format?: 'plain' | 'percent' | 'currency' | 'number' | 'boolean',
): string {
  if (typeof val === 'boolean') return val ? '是 / 通过' : '否';
  if (typeof val === 'number') {
    if (format === 'percent') return `${(val * 100).toFixed(2)}%`;
    if (format === 'currency') return `¥${val.toLocaleString()}`;
    return String(val);
  }
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

function extractNodeSummary(output: Record<string, unknown> | undefined): string {
  if (!output) return '';
  for (const field of ['summary', 'message', 'feedback']) {
    const val = output[field];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

/**
 * 纯函数 Message Projection：将后端 ExecutionEvent 聚合出的 RunSnapshot + DSL + HumanTask
 * 确定性地投影为独立、稳定身份的 MessagePart[]，避免字符串拼接与流式输出丢失。
 */
export function projectMessageParts(params: {
  message: Pick<MessageDto, 'id' | 'content' | 'runId'>;
  snapshot: RunSnapshot | null;
  dsl: WorkflowDSL | null;
  pendingHumanTasks?: HumanTaskDto[];
}): MessagePart[] {
  const { message, snapshot, dsl, pendingHumanTasks = [] } = params;
  const parts: MessagePart[] = [];

  if (!message.runId) {
    if (message.content.trim()) {
      parts.push({
        id: `${message.id}:text`,
        kind: 'text',
        text: message.content,
        isStreaming: false,
      });
    }
    return parts;
  }

  const runId = message.runId;
  const isRunning =
    !snapshot ||
    snapshot.status === 'pending' ||
    snapshot.status === 'running' ||
    snapshot.status === 'waiting_human';

  // 1. 主协作引导语（仅当尚无任何子 Agent 产出或正在运行中作为自然语言上下文）
  if (message.content.trim()) {
    parts.push({
      id: `${runId}:intro`,
      kind: 'text',
      text: message.content,
      isStreaming: isRunning && Object.keys(snapshot?.nodes ?? {}).length === 0,
    });
  }

  if (!snapshot) {
    return parts;
  }

  // 2. 收集实际已触发或正在运行的协作节点（过滤未走到的条件分支）
  const dslNodeMap = new Map((dsl?.nodes ?? []).map((n) => [n.id, n]));
  const executedNodeIds = Object.keys(snapshot.nodes).filter((nodeId) => {
    const dslNode = dslNodeMap.get(nodeId);
    if (dslNode) return COLLABORATIVE_NODE_TYPES.has(dslNode.type);
    return nodeId !== 'nd_start' && nodeId !== 'nd_end' && nodeId !== 'nd_cond';
  });

  const completedCount = executedNodeIds.filter(
    (id) => snapshot.nodes[id]?.status === 'succeeded',
  ).length;

  if (executedNodeIds.length > 0) {
    parts.push({
      id: `${runId}:progress`,
      kind: 'progress',
      status: snapshot.status,
      completedCount,
      totalCount: executedNodeIds.length,
      label:
        snapshot.status === 'completed'
          ? `已完成 ${executedNodeIds.length} 个智能体协作步骤`
          : snapshot.status === 'cancelled'
            ? '任务已取消'
            : snapshot.status === 'failed'
              ? '协作执行异常'
              : `正在协同处理（${completedCount}/${executedNodeIds.length}）`,
    });
  }

  // 3. 每个参与节点的独立流式汇报与工具调用（支持并行与多轮返工）
  let lastSucceededOutput: Record<string, unknown> | undefined;
  let lastSucceededSummary = '';

  for (const nodeId of executedNodeIds) {
    const runtime = snapshot.nodes[nodeId]!;
    const dslNode = dslNodeMap.get(nodeId);
    const label = dslNode?.label ?? nodeId;
    const nodeType = dslNode?.type ?? 'agent';
    const latestAttempt = runtime.attempts[runtime.attempts.length - 1];
    const summary = extractNodeSummary(latestAttempt?.output);
    const streamingText = latestAttempt?.streamingText?.trim() ?? '';

    if (runtime.status === 'succeeded') {
      if (latestAttempt?.output) lastSucceededOutput = latestAttempt.output;
      if (summary) lastSucceededSummary = summary;
    }

    parts.push({
      id: `${runId}:subagent:${nodeId}`,
      kind: 'subagent',
      nodeId,
      label,
      nodeType,
      status: runtime.status,
      attemptCount: runtime.attempts.length,
      streamingText,
      summary,
      error: latestAttempt?.error,
    });

    for (const tc of latestAttempt?.toolCalls ?? []) {
      parts.push({
        id: `${runId}:tool:${nodeId}:${tc.callId}`,
        kind: 'tool',
        nodeId,
        nodeLabel: label,
        callId: tc.callId,
        toolName: tc.toolName,
        status: tc.status,
      });
    }
  }

  // 4. 最终业务结果摘要（来自真实节点输出，绝不伪造）
  if (snapshot.status === 'completed' && (lastSucceededSummary || lastSucceededOutput)) {
    const metrics: Array<{ key: string; label: string; value: string }> = [];
    const schemaByKey = new Map(
      (dsl?.nodes ?? [])
        .flatMap((n) => (n.type === 'agent' || n.type === 'supervisor' ? n.config.outputSchema ?? [] : []))
        .map((f) => [f.key, f]),
    );
    if (lastSucceededOutput) {
      for (const [k, v] of Object.entries(lastSucceededOutput)) {
        if (
          v === null ||
          v === undefined ||
          typeof v === 'object' ||
          k === 'summary' ||
          k === 'message' ||
          k === 'feedback'
        ) {
          continue;
        }
        const def = schemaByKey.get(k);
        metrics.push({
          key: k,
          label: def?.description || k,
          value: formatMetricValue(v),
        });
        if (metrics.length >= 6) break;
      }
    }
    parts.push({
      id: `${runId}:result`,
      kind: 'result',
      headline: lastSucceededSummary || '任务已协作完成。',
      metrics,
    });
  }

  // 5. 错误与人工介入
  if (snapshot.status === 'failed' && snapshot.error) {
    parts.push({
      id: `${runId}:error`,
      kind: 'error',
      message: snapshot.error,
    });
  }

  for (const task of pendingHumanTasks) {
    if (task.runId === runId && task.status === 'pending') {
      parts.push({
        id: `${runId}:human:${task.taskId}`,
        kind: 'human_task',
        task,
      });
    }
  }

  // 6. 产物分级（最终产物 + 过程产物）
  const artifacts = snapshot.artifacts ?? [];
  artifacts.forEach((art, idx) => {
    parts.push({
      id: `${runId}:artifact:${art.artifactId}`,
      kind: 'artifact',
      artifact: art,
      isFinal: idx === artifacts.length - 1,
    });
  });

  return parts;
}
