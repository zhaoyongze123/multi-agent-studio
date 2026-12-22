import type { UnifiedToolCallItem } from '@/components/blocks/ai-elements/ToolCallCard';
import type { PlaygroundSessionDto, PlaygroundStreamEvent, PlaygroundToolTraceDto } from '../api';

/** 将 Playground 工具追踪 DTO 映射为诊断模式 ToolCallList 统一条目 */
export function toDiagnosticToolItems(traces: PlaygroundToolTraceDto[]): UnifiedToolCallItem[] {
  return traces.map((t) => ({
    callId: t.callId,
    toolName: t.toolName,
    status: t.status,
    durationMs: t.durationMs,
    connectorId: t.connectorId,
    args: t.args,
    result: t.result,
    error: t.error,
  }));
}

/**
 * 将单条 SSE 事件合并进当前会话的消息列表：
 * 仅接受与当前会话匹配的事件，避免切换会话后旧流事件污染新会话。
 */
export function applyPlaygroundStreamEvent(
  prev: PlaygroundSessionDto | null,
  event: PlaygroundStreamEvent,
): PlaygroundSessionDto | null {
  if (!prev || prev.id !== event.sessionId) return prev;
  const nextMessages = [...prev.messages];

  if (event.type === 'playground.message_created') {
    const idx = nextMessages.findIndex((m) => m.id === event.message.id);
    if (idx >= 0) nextMessages[idx] = event.message;
    else nextMessages.push(event.message);
    return { ...prev, messages: nextMessages };
  }

  if (event.type === 'playground.delta') {
    const idx = nextMessages.findIndex((m) => m.id === event.messageId);
    if (idx >= 0) {
      const msg = nextMessages[idx]!;
      nextMessages[idx] = { ...msg, content: msg.content + event.delta };
      return { ...prev, messages: nextMessages };
    }
    return prev;
  }

  if (event.type === 'playground.tool_trace') {
    const idx = nextMessages.findIndex((m) => m.id === event.messageId);
    if (idx >= 0) {
      const msg = nextMessages[idx]!;
      const traces = [...msg.toolTraces];
      const tIdx = traces.findIndex((t) => t.callId === event.trace.callId);
      if (tIdx >= 0) traces[tIdx] = event.trace;
      else traces.push(event.trace);
      nextMessages[idx] = { ...msg, toolTraces: traces };
      return { ...prev, messages: nextMessages };
    }
    return prev;
  }

  if (event.type === 'playground.message_completed') {
    const idx = nextMessages.findIndex((m) => m.id === event.message.id);
    if (idx >= 0) nextMessages[idx] = event.message;
    else nextMessages.push(event.message);
    return { ...prev, messages: nextMessages, updatedAt: new Date().toISOString() };
  }

  return prev;
}
