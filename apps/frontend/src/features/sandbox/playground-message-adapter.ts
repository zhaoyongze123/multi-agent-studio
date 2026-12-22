import type { ThreadMessageLike } from '@assistant-ui/react';
import type { ConversationMessagePartDto } from '@studio/contracts';
import {
  convertConversationPartToContent,
  mapMessageStatusFromString,
  type ThreadAssistantContent,
} from '@/applications/chat/runtime/adapters/message-adapter';
import { projectMessagePartsForRender } from '@/features/conversation/message-parts-projection';
import type { PlaygroundMessageDto } from './api';

/**
 * 将 Playground 调试消息映射为与正式 Chat 同构的领域 parts。
 * 保持既有呈现顺序：工具追踪 → 错误 → 正文；后续经统一业务投影层再转换为 assistant-ui 分片。
 */
export function toPlaygroundMessageParts(msg: PlaygroundMessageDto): ConversationMessagePartDto[] {
  const parts: ConversationMessagePartDto[] = [];
  for (const trace of msg.toolTraces ?? []) {
    parts.push({
      kind: 'tool_call',
      callId: trace.callId,
      toolName: trace.toolName,
      status: trace.status,
      durationMs: trace.durationMs,
      connectorId: trace.connectorId,
      args: trace.args,
      result: trace.result,
      error: trace.error,
    });
  }
  if (msg.error) {
    parts.push({
      kind: 'error',
      id: `err_${msg.id}`,
      message: msg.error,
      recoverable: true,
    });
  }
  if (msg.content.trim()) {
    parts.push({
      kind: 'text',
      id: `txt_${msg.id}`,
      phase: 'reply',
      text: msg.content,
    });
  }
  return parts;
}

/**
 * Playground 消息统一走 Message DTO → assistant-ui Parts 协议，
 * 不再把 Runtime content 投影为纯文本后二次读取 DTO 渲染结构化内容。
 */
export function convertPlaygroundMessageToThreadMessage(
  msg: PlaygroundMessageDto,
): ThreadMessageLike {
  if (msg.role === 'user') {
    return {
      id: msg.id,
      role: 'user',
      content: [{ type: 'text', text: msg.content || ' ' }],
      createdAt: new Date(msg.createdAt),
    };
  }
  const projected = projectMessagePartsForRender(toPlaygroundMessageParts(msg), {
    surface: 'diagnostic',
  });
  const content: ThreadAssistantContent[] = projected.map(convertConversationPartToContent);
  if (content.length === 0) {
    content.push({ type: 'text', text: msg.content || ' ' });
  }
  return {
    id: msg.id,
    role: 'assistant',
    content,
    status: mapMessageStatusFromString(msg.status),
    createdAt: new Date(msg.createdAt),
  };
}
