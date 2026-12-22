import type { ThreadMessageLike } from '@assistant-ui/react';
import type { ConversationMessagePartDto, MessageDto } from '@studio/contracts';
import { readMessageParts, readPersistedMessageQuote } from '../conversation-helpers';

export interface MessageAdapterContext {
  resolveRunCopyText?: (runId: string, textFromParts: string, fallbackContent: string) => string;
}

type AssistantContentPart =
  | { type: 'text'; text: string }
  | {
      type: 'tool-call';
      toolCallId: string;
      toolName: string;
      argsText: string;
      result?: unknown;
    };

export function convertStudioMessageToThreadMessage(
  m: MessageDto,
  ctx: MessageAdapterContext = {},
): ThreadMessageLike {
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

  const parts = readMessageParts(m);
  const textFromParts = parts
    .filter((p): p is Extract<ConversationMessagePartDto, { kind: 'text' }> => p.kind === 'text')
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join('\n\n');

  const sourceRunId =
    m.runId ?? (typeof m.metadata?.sourceRunId === 'string' ? m.metadata.sourceRunId : null);

  const copyableText =
    sourceRunId && ctx.resolveRunCopyText
      ? ctx.resolveRunCopyText(sourceRunId, textFromParts, m.content)
      : textFromParts || m.content;

  const toolCallParts: AssistantContentPart[] = parts
    .filter(
      (p): p is Extract<ConversationMessagePartDto, { kind: 'tool_call' }> =>
        p.kind === 'tool_call',
    )
    .map((tc) => ({
      type: 'tool-call' as const,
      toolCallId: tc.callId,
      toolName: tc.toolName,
      argsText: JSON.stringify(tc.args ?? {}),
      ...(tc.result !== undefined ? { result: tc.result } : {}),
    }));

  return {
    id: m.id,
    role: 'assistant',
    content: [{ type: 'text', text: copyableText || ' ' }, ...toolCallParts],
    createdAt: new Date(m.createdAt),
  };
}
