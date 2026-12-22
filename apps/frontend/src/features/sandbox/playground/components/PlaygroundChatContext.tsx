import { createContext, useContext } from 'react';
import { MessagePrimitive, useAuiState } from '@assistant-ui/react';
import { Loader2 } from 'lucide-react';
import type { ConversationMessagePartDto, ResourceAvatarDto } from '@studio/contracts';
import { MessageActionBar } from '@/components/blocks/ai-elements/MessageActionBar';
import {
  MessageErrorPartBlock,
  MessageTextPartBlock,
  MessageToolPartBlock,
} from '@/components/blocks/ai-elements/MessagePartBlocks';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { Badge } from '@/components/ui/badge';
import type { PlaygroundMessageDto } from '../../api';

export interface PlaygroundChatContextValue {
  agentName: string;
  agentAvatar?: ResourceAvatarDto | null;
  welcomeDescription?: string;
  welcomePrompts: string[];
  messageById: Map<string, PlaygroundMessageDto>;
  lastAssistantMessageId: string | null;
  isBusy: boolean;
  onRegenerate: (assistantMessageId: string) => void;
}

export const PlaygroundChatContext = createContext<PlaygroundChatContextValue | null>(null);

export function PlaygroundUserMessageRow() {
  const ctx = useContext(PlaygroundChatContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!msg) return null;

  return (
    <MessagePrimitive.Root
      data-testid="playground-msg-user"
      className="group/msg flex flex-col items-end gap-1"
    >
      <div className="max-w-[78%] rounded-2xl bg-[var(--muted)] px-4 py-2.5 text-sm whitespace-pre-wrap text-[var(--foreground)]">
        {msg.content}
      </div>
      <MessageActionBar
        exportText={msg.content}
        createdAt={msg.createdAt}
        className="mt-0.5 justify-end"
      />
    </MessagePrimitive.Root>
  );
}

export function PlaygroundAssistantMessageRow() {
  const ctx = useContext(PlaygroundChatContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  if (!msg || !ctx) return null;

  const isStreaming = msg.status === 'streaming';
  const isLast = ctx.lastAssistantMessageId === msg.id;
  const toolTraceByCallId = new Map((msg.toolTraces ?? []).map((trace) => [trace.callId, trace]));
  const hasStructuredParts =
    (msg.toolTraces?.length ?? 0) > 0 || Boolean(msg.error) || msg.content.trim().length > 0;

  return (
    <MessagePrimitive.Root
      data-testid="playground-msg-assistant"
      className="group/msg flex flex-col items-start gap-2"
    >
      <div className="w-full space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
          <span className="flex items-center gap-2 font-medium text-[var(--foreground)]">
            <ResourceAvatar
              avatar={ctx.agentAvatar}
              name={ctx.agentName}
              fallbackIcon="sparkles"
              size="xs"
              shape="circle"
            />
            {ctx.agentName}
            {msg.modelUsed && (
              <Badge variant="primary" className="font-mono text-[10px]">
                {msg.modelUsed}
              </Badge>
            )}
          </span>
          <span className="flex items-center gap-2">
            {msg.snapshotId && (
              <span className="font-mono text-[10px]">snapshot: {msg.snapshotId}</span>
            )}
            {isStreaming && (
              <span className="inline-flex items-center gap-1 text-[var(--primary)]">
                <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
                生成中
              </span>
            )}
            {msg.status === 'cancelled' && <Badge variant="warning">已停止</Badge>}
            {msg.status === 'failed' && <Badge variant="danger">执行失败</Badge>}
          </span>
        </div>

        {hasStructuredParts ? (
          <MessagePrimitive.Parts>
            {({ part }) => {
              if (part.type === 'text') {
                return <MessageTextPartBlock text={part.text} isStreaming={isStreaming} />;
              }
              if (part.type === 'tool-call') {
                const trace = toolTraceByCallId.get(part.toolCallId);
                return (
                  <MessageToolPartBlock
                    part={part}
                    mode="diagnostic"
                    rawTool={
                      trace
                        ? {
                            callId: trace.callId,
                            toolName: trace.toolName,
                            status: trace.status,
                            durationMs: trace.durationMs,
                            connectorId: trace.connectorId,
                            args: trace.args,
                            result: trace.result,
                            error: trace.error,
                          }
                        : undefined
                    }
                  />
                );
              }
              if (part.type === 'data' && part.name === 'error') {
                const data = part.data as unknown as ConversationMessagePartDto;
                if (data.kind === 'error') {
                  return (
                    <MessageErrorPartBlock
                      message={data.message}
                      code={data.code}
                      recoverable={data.recoverable}
                      onRetry={() => ctx.onRegenerate(msg.id)}
                    />
                  );
                }
              }
              return null;
            }}
          </MessagePrimitive.Parts>
        ) : (
          isStreaming && (
            <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--primary)] motion-reduce:animate-none" />
              <span>正在思考并调用授权工具...</span>
            </div>
          )
        )}

        {!isStreaming && (
          <MessageActionBar
            exportText={msg.content}
            exportFilenamePrefix={ctx.agentName}
            createdAt={msg.createdAt}
            onRegenerate={() => ctx.onRegenerate(msg.id)}
            regenerating={ctx.isBusy}
            alwaysVisible={isLast}
          />
        )}
      </div>
    </MessagePrimitive.Root>
  );
}
