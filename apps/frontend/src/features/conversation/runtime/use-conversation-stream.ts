import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AttachmentRefDto, ConversationDto, ConversationStreamEvent, MessageDto } from '@studio/contracts';
import type { ChatConnectionState } from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import { readMessageParts } from '../conversation-helpers';

export interface UseConversationStreamOptions {
  conversationId: string | null;
  applicationId: string;
  onWorkflowStarted?: (payload: { runId: string; workflowName?: string }) => void;
}

export function useConversationStream({
  conversationId,
  applicationId,
  onWorkflowStarted,
}: UseConversationStreamOptions) {
  const queryClient = useQueryClient();
  const [connectionState, setConnectionState] = useState<ChatConnectionState>('idle');
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const onWorkflowStartedRef = useRef(onWorkflowStarted);
  onWorkflowStartedRef.current = onWorkflowStarted;

  useEffect(() => {
    if (!conversationId || typeof EventSource === 'undefined') {
      setConnectionState('idle');
      return;
    }
    const convId = conversationId;
    setConnectionState('connecting');
    const es = new EventSource(`/api/conversations/${encodeURIComponent(convId)}/stream`);

    const updateCache = (updater: (prev: MessageDto[]) => MessageDto[]) => {
      queryClient.setQueryData<{
        conversation: ConversationDto;
        messages: MessageDto[];
        attachments: AttachmentRefDto[];
      }>(['conversation', convId], (old) => {
        if (!old) return old;
        return { ...old, messages: updater(old.messages) };
      });
    };

    let hasOpenedOnce = false;
    let autoReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let followupSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let autoReconnectAttempt = 0;

    es.onopen = () => {
      autoReconnectAttempt = 0;
      setConnectionState('connected');
      const state = queryClient.getQueryState<{ messages?: MessageDto[] }>(['conversation', convId]);
      const fetchedRecently = Boolean(
        state?.dataUpdatedAt && Date.now() - state.dataUpdatedAt < 5_000,
      );
      const msgs = state?.data?.messages ?? [];
      const hasStaleStreaming = Boolean(
        msgs.some((m) => m.metadata?.status === 'streaming'),
      );
      const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
      const missingFollowups = Boolean(
        lastAssistant &&
          lastAssistant.metadata?.status !== 'streaming' &&
          (!lastAssistant.suggestedFollowups || lastAssistant.suggestedFollowups.length === 0),
      );
      if (hasOpenedOnce || !fetchedRecently || hasStaleStreaming || missingFollowups) {
        void queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
        if (hasOpenedOnce) {
          void queryClient.invalidateQueries({ queryKey: ['conversations', applicationId] });
        }
      }
      hasOpenedOnce = true;
    };

    es.onerror = () => {
      // 断线时若存在滞留 streaming 消息，刷新服务端终态避免长期卡在「正在思考」
      const cached = queryClient.getQueryData<{ messages?: MessageDto[] }>(['conversation', convId]);
      if (cached?.messages?.some((m) => m.metadata?.status === 'streaming')) {
        void queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
      }
      if (es.readyState === EventSource.CLOSED) {
        if (autoReconnectAttempt < 5 && !autoReconnectTimer) {
          const delayMs = Math.min(1000 * 2 ** autoReconnectAttempt, 8000);
          autoReconnectAttempt += 1;
          setConnectionState('reconnecting');
          autoReconnectTimer = setTimeout(() => {
            autoReconnectTimer = null;
            setReconnectSeq((s) => s + 1);
          }, delayMs);
        } else {
          setConnectionState('error');
        }
        return;
      }
      setConnectionState('reconnecting');
    };

    // Coalesce high-frequency message.delta frames to at most 1 cache update per animation frame (~60fps)
    const pendingDeltas = new Map<string, { messageId: string; partId?: string; delta: string }>();
    let rafId: number | null = null;

    const flushPendingDeltas = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (pendingDeltas.size === 0) return;
      const batch = Array.from(pendingDeltas.values());
      pendingDeltas.clear();

      updateCache((prev) =>
        prev.map((m) => {
          const matching = batch.filter((b) => b.messageId === m.id);
          if (matching.length === 0) return m;
          let nextParts = readMessageParts(m);
          let appendedContent = '';
          for (const item of matching) {
            appendedContent += item.delta;
            if (item.partId) {
              const idx = nextParts.findIndex(
                (p) => p.kind === 'text' && p.id === item.partId,
              );
              if (idx >= 0) {
                nextParts = nextParts.map((p, i) =>
                  i === idx && p.kind === 'text' ? { ...p, text: `${p.text}${item.delta}` } : p,
                );
              } else {
                nextParts = [...nextParts, { kind: 'text', id: item.partId, text: item.delta }];
              }
            } else if (nextParts.length > 0) {
              const lastTextIdx = [...nextParts].reverse().findIndex((p) => p.kind === 'text');
              if (lastTextIdx >= 0) {
                const actualIdx = nextParts.length - 1 - lastTextIdx;
                nextParts = nextParts.map((p, i) =>
                  i === actualIdx && p.kind === 'text'
                    ? { ...p, text: `${p.text}${item.delta}` }
                    : p,
                );
              }
            }
          }
          return {
            ...m,
            content: `${m.content}${appendedContent}`,
            metadata: { ...(m.metadata ?? {}), parts: nextParts },
          };
        }),
      );
    };

    const scheduleDeltaFlush = () => {
      if (rafId !== null) return;
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          flushPendingDeltas();
        });
      } else {
        flushPendingDeltas();
      }
    };

    es.onmessage = (ev) => {
      try {
        const event = JSON.parse(ev.data) as ConversationStreamEvent;
        if (event.type === 'message.delta') {
          const key = `${event.messageId}::${event.partId ?? ''}`;
          const prev = pendingDeltas.get(key);
          if (prev) {
            prev.delta += event.delta;
          } else {
            pendingDeltas.set(key, {
              messageId: event.messageId,
              partId: event.partId,
              delta: event.delta,
            });
          }
          scheduleDeltaFlush();
          return;
        }

        flushPendingDeltas();

        if (event.type === 'message.created') {
          updateCache((prev) => {
            if (prev.some((m) => m.id === event.message.id)) return prev;
            return [...prev, event.message];
          });
        } else if (event.type === 'message.updated') {
          if (
            Array.isArray(event.message.suggestedFollowups) &&
            event.message.suggestedFollowups.length > 0 &&
            followupSyncTimer
          ) {
            clearTimeout(followupSyncTimer);
            followupSyncTimer = null;
          }
          updateCache((prev) =>
            prev.some((m) => m.id === event.message.id)
              ? prev.map((m) => (m.id === event.message.id ? event.message : m))
              : [...prev, event.message],
          );
        } else if (event.type === 'message.tool_call') {
          updateCache((prev) =>
            prev.map((m) => {
              if (m.id !== event.messageId) return m;
              const prevParts = readMessageParts(m);
              const idx = prevParts.findIndex(
                (p) => p.kind === 'tool_call' && p.callId === event.part.callId,
              );
              const nextParts =
                idx >= 0
                  ? prevParts.map((p, i) => (i === idx ? event.part : p))
                  : [...prevParts, event.part];
              return {
                ...m,
                metadata: { ...(m.metadata ?? {}), parts: nextParts },
              };
            }),
          );
        } else if (event.type === 'message.workflow_started') {
          updateCache((prev) =>
            prev.map((m) => {
              if (m.id !== event.messageId) return m;
              const prevParts = readMessageParts(m);
              const nextParts = prevParts.some(
                (p) => p.kind === 'workflow_call' && p.runId === event.runId,
              )
                ? prevParts
                : [...prevParts, event.part];
              return {
                ...m,
                runId: event.runId,
                metadata: { ...(m.metadata ?? {}), parts: nextParts },
              };
            }),
          );
          onWorkflowStartedRef.current?.({
            runId: event.runId,
            workflowName: event.workflowName,
          });
        } else if (event.type === 'message.completed') {
          updateCache((prev) =>
            prev.some((m) => m.id === event.message.id)
              ? prev.map((m) => (m.id === event.message.id ? event.message : m))
              : [...prev, event.message],
          );
          void queryClient.invalidateQueries({ queryKey: ['conversations', applicationId] });
          void queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
          if (
            !event.message.suggestedFollowups ||
            event.message.suggestedFollowups.length === 0
          ) {
            if (followupSyncTimer) clearTimeout(followupSyncTimer);
            followupSyncTimer = setTimeout(() => {
              followupSyncTimer = null;
              void queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
            }, 800);
          }
        }
      } catch {
        // Ignore malformed SSE frames
      }
    };

    return () => {
      if (autoReconnectTimer) {
        clearTimeout(autoReconnectTimer);
        autoReconnectTimer = null;
      }
      if (followupSyncTimer) {
        clearTimeout(followupSyncTimer);
        followupSyncTimer = null;
      }
      flushPendingDeltas();
      es.close();
    };
  }, [conversationId, applicationId, reconnectSeq, queryClient]);

  return {
    connectionState,
    reconnect: () => setReconnectSeq((s) => s + 1),
  };
}
