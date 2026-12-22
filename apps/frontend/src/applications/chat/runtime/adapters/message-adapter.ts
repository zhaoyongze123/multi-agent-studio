import type { ThreadMessageLike } from '@assistant-ui/react';
import type { ConversationMessagePartDto, MessageDto } from '@studio/contracts';
import {
  normalizeMessageParts,
  readPersistedMessageQuote,
} from '../../../../features/conversation/conversation-helpers';
import { projectMessagePartsForRender } from '../../../../features/conversation/message-parts-projection';

export type ThreadAssistantContent = Exclude<
  Extract<ThreadMessageLike['content'], readonly unknown[]>[number],
  string
>;

/** 后端消息状态到 assistant-ui 消息状态的统一映射（正式 Chat 与 Playground 共用）。 */
export function mapMessageStatusFromString(status?: string): ThreadMessageLike['status'] {
  if (status === 'streaming') {
    return { type: 'running' };
  }
  if (status === 'failed' || status === 'error') {
    return { type: 'incomplete', reason: 'error' };
  }
  if (status === 'cancelled') {
    return { type: 'incomplete', reason: 'cancelled' };
  }
  return { type: 'complete', reason: 'stop' };
}

/** 将领域 ConversationMessagePartDto 映射为 assistant-ui 内容分片（通用分片走上游类型，领域分片走 data renderer）。 */
export function convertConversationPartToContent(
  part: ConversationMessagePartDto,
): ThreadAssistantContent {
  switch (part.kind) {
    case 'text':
      return { type: 'text', text: part.text };
    case 'tool_call':
      return {
        type: 'tool-call',
        toolCallId: part.callId,
        toolName: part.toolName,
        args: (part.args ?? {}) as Record<string, never>,
        argsText: JSON.stringify(part.args ?? {}),
        ...(part.result !== undefined ? { result: part.result } : {}),
        ...(part.status === 'failed' ? { isError: true } : {}),
      };
    case 'image':
      return {
        type: 'image',
        image: part.url,
      };
    case 'workflow_call':
    case 'artifact':
    case 'citation':
    case 'structured_result':
    case 'business_entity':
    case 'error':
      return {
        type: 'data',
        name: part.kind,
        data: part as unknown as Record<string, never>,
      };
  }
}

/**
 * 将后端结构化 MessageDto 有序投影为 assistant-ui ThreadMessageLike。
 * - 通用与领域分片统一经业务投影层（工作流/工具去重、fallback 摘要去重、正文→产物→引用顺序）；
 * - 展示投影与业务复制文本（copy-text.ts）彻底分离。
 */
export function convertStudioMessageToThreadMessage(m: MessageDto): ThreadMessageLike {
  if (m.role === 'user') {
    const quote = readPersistedMessageQuote(m);
    return {
      id: m.id,
      role: 'user',
      content: [{ type: 'text', text: m.content || ' ' }],
      ...(m.attachments.length > 0
        ? {
            attachments: m.attachments.map((att) => ({
              id: att.id,
              type: att.mimeType.startsWith('image/') ? ('image' as const) : ('document' as const),
              name: att.name,
              contentType: att.mimeType,
              content: [],
              status: { type: 'complete' as const },
            })),
          }
        : {}),
      ...(quote ? { metadata: { custom: { quote } } } : {}),
      createdAt: new Date(m.createdAt),
    };
  }

  const rawParts = projectMessagePartsForRender(normalizeMessageParts(m), {
    surface: 'business',
  });
  const contentParts: ThreadAssistantContent[] = rawParts.map(convertConversationPartToContent);
  if (contentParts.length === 0) {
    contentParts.push({ type: 'text', text: m.content || ' ' });
  }

  return {
    id: m.id,
    role: 'assistant',
    content: contentParts,
    status: mapMessageStatusFromString(
      typeof m.metadata?.status === 'string' ? m.metadata.status : 'completed',
    ),
    createdAt: new Date(m.createdAt),
  };
}
