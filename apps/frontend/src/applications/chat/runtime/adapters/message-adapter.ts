import type { ThreadMessageLike } from '@assistant-ui/react';
import type { ConversationMessagePartDto, MessageDto } from '@studio/contracts';
import {
  normalizeMessageParts,
  readPersistedMessageQuote,
} from '../../../../features/conversation/conversation-helpers';

type ThreadAssistantContent = Exclude<
  Extract<ThreadMessageLike['content'], readonly unknown[]>[number],
  string
>;

function mapMessageStatus(m: MessageDto): ThreadMessageLike['status'] {
  const status = typeof m.metadata?.status === 'string' ? m.metadata.status : 'completed';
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

function convertPartToContent(part: ConversationMessagePartDto): ThreadAssistantContent {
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
 * - 严格保留后端 parts[] 原始顺序与稳定 ID；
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

  const rawParts = normalizeMessageParts(m);
  const contentParts: ThreadAssistantContent[] = rawParts.map(convertPartToContent);
  if (contentParts.length === 0) {
    contentParts.push({ type: 'text', text: m.content || ' ' });
  }

  return {
    id: m.id,
    role: 'assistant',
    content: contentParts,
    status: mapMessageStatus(m),
    createdAt: new Date(m.createdAt),
  };
}
