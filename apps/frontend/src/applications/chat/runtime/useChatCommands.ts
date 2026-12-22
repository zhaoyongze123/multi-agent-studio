import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  ContextReference,
  MessageDto,
  MessageIntent,
  SuggestedFollowup,
} from '@studio/contracts';
import type { MessageFeedbackRating } from '@/components/blocks/ai-elements/MessageActionBar';
import {
  citationToContextReference,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import {
  buildQuoteReference,
  MAX_QUOTE_EXCERPT_CHARS,
} from '@/features/conversation/conversation-helpers';
import type {
  ComposerDraft,
  ComposerQuoteAction,
} from '@/features/conversation/extensions/chat-slot-context';
import { studioApi } from '@/lib/api';
import {
  cancelConversationTurn,
  type ConversationDetailCache,
  type SubmitConversationMessageInput,
} from './adapters/command-adapter';

export interface UseChatCommandsParams {
  activeConvId: string | null;
  activeConvIdRef: MutableRefObject<string | null>;
  messages: MessageDto[];
  isMainAgentStreaming: boolean;
  isReadOnlyApp: boolean;
  queryClient: QueryClient;
  submitConversationMessage: (payload: SubmitConversationMessageInput) => Promise<void>;
  composerRestoreRef: MutableRefObject<((draft: ComposerDraft) => void) | null>;
  composerQuoteActionRef: MutableRefObject<ComposerQuoteAction | null>;
  pendingFollowupRef: MutableRefObject<{ prompt: string; intent: MessageIntent } | null>;
  sendingRef: MutableRefObject<boolean>;
  setSending: (v: boolean) => void;
}

export function useChatCommands({
  activeConvId,
  activeConvIdRef,
  messages,
  isMainAgentStreaming,
  isReadOnlyApp,
  queryClient,
  submitConversationMessage,
  composerRestoreRef,
  composerQuoteActionRef,
  pendingFollowupRef,
  sendingRef,
  setSending,
}: UseChatCommandsParams) {
  const [pendingExecuteFollowup, setPendingExecuteFollowup] = useState<SuggestedFollowup | null>(
    null,
  );
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const sendPlainMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sendingRef.current || isMainAgentStreaming) return;
      sendingRef.current = true;
      setSending(true);
      try {
        await submitConversationMessage({ content: trimmed });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '发送消息失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [isMainAgentStreaming, sendingRef, setSending, submitConversationMessage],
  );

  const handleCancelTurn = useCallback(async () => {
    const convId = activeConvIdRef.current;
    if (!convId) return;
    try {
      await cancelConversationTurn(convId, queryClient);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '停止生成失败');
    }
  }, [activeConvIdRef, queryClient]);

  const handleRegenerateMessage = useCallback(
    (assistantMessageId: string) => {
      const list = messagesRef.current;
      const target = list.find((m) => m.id === assistantMessageId);
      if (target?.runId || target?.metadata?.kind === 'wakeup_summary') {
        toast.error('已触发工作流的消息请使用「重新汇总」，避免重复触发审批或业务副作用');
        return;
      }
      const idx = list.findIndex((m) => m.id === assistantMessageId);
      let prompt = '';
      for (let i = idx - 1; i >= 0; i--) {
        if (list[i]?.role === 'user' && list[i]?.content.trim()) {
          prompt = list[i]!.content;
          break;
        }
      }
      if (!prompt) {
        toast.error('未找到可重新生成的上一条用户消息');
        return;
      }
      void sendPlainMessage(prompt);
    },
    [sendPlainMessage],
  );

  const handleResummarizeRun = useCallback(
    async (runId: string) => {
      if (!activeConvId || sendingRef.current || isMainAgentStreaming) return;
      sendingRef.current = true;
      setSending(true);
      try {
        await studioApi.resummarizeRun(activeConvId, runId);
        toast.success('正在基于已有执行结果重新汇总（不会重复触发流程）');
        await queryClient.invalidateQueries({ queryKey: ['conversation', activeConvId] });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '重新汇总失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [activeConvId, isMainAgentStreaming, queryClient, sendingRef, setSending],
  );

  const handleRerunFromMessage = useCallback(
    (assistantMessageId: string) => {
      const list = messagesRef.current;
      const idx = list.findIndex((m) => m.id === assistantMessageId);
      let prompt = '';
      for (let i = idx - 1; i >= 0; i--) {
        if (list[i]?.role === 'user' && list[i]?.content.trim()) {
          prompt = list[i]!.content;
          break;
        }
      }
      if (!prompt) {
        toast.error('未找到可重新执行的原始任务指令');
        return;
      }
      void sendPlainMessage(prompt);
    },
    [sendPlainMessage],
  );

  const handleFeedbackMessage = useCallback(
    async (messageId: string, rating: MessageFeedbackRating) => {
      if (!activeConvId) return;
      try {
        const updated = await studioApi.submitMessageFeedback(activeConvId, messageId, { rating });
        queryClient.setQueryData<ConversationDetailCache>(['conversation', activeConvId], (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) => (m.id === updated.id ? updated : m)),
          };
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '反馈保存失败');
      }
    },
    [activeConvId, queryClient],
  );

  const handleSubmitClarification = useCallback(
    (values: Record<string, string>) => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      const prompt = Object.entries(values)
        .filter(([, v]) => v.trim().length > 0)
        .map(([k, v]) => `${k}=${v.trim()}`)
        .join(', ');
      if (prompt) {
        void sendPlainMessage(prompt);
      }
    },
    [isReadOnlyApp, sendPlainMessage],
  );

  const applyQuoteToComposer = useCallback(
    (quote: { text: string; messageId: string }) => {
      const excerpt = quote.text.trim().slice(0, MAX_QUOTE_EXCERPT_CHARS);
      if (!excerpt || !quote.messageId) return;
      composerQuoteActionRef.current?.setQuote({ text: excerpt, messageId: quote.messageId });
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLTextAreaElement>(
            '[aria-label="Message input"], .aui-composer-input, [data-testid="chat-input"]',
          )
          ?.focus();
      });
    },
    [composerQuoteActionRef],
  );

  const handleSelectionAction = useCallback(
    async (
      intent: MessageIntent,
      payload: { text: string; messageId: string; prompt: string },
    ): Promise<void> => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      if (sendingRef.current || isMainAgentStreaming) {
        toast.info('正在生成回复，请稍后再试');
        return;
      }
      const excerpt = payload.text.trim().slice(0, MAX_QUOTE_EXCERPT_CHARS);
      if (!excerpt || !payload.messageId) return;
      sendingRef.current = true;
      setSending(true);
      try {
        await submitConversationMessage({
          content: payload.prompt,
          intent,
          references: [buildQuoteReference({ text: excerpt, messageId: payload.messageId })],
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '局部操作发送失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [isMainAgentStreaming, isReadOnlyApp, sendingRef, setSending, submitConversationMessage],
  );

  const handleAskCitation = useCallback(
    (citation: SourceCitationItem) => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      if (sendingRef.current || isMainAgentStreaming) {
        toast.info('正在生成回复，请稍后再试');
        return;
      }
      const reference: ContextReference | null = citationToContextReference(citation);
      if (!reference) {
        toast.error('来源缺少可校验的资源标识，无法追问');
        return;
      }
      const sourceLabel = citation.nodeLabel ?? citation.label;
      sendingRef.current = true;
      setSending(true);
      void submitConversationMessage({
        content: `请基于来源「${sourceLabel}」说明判断依据。`,
        intent: 'explain',
        references: [reference],
      })
        .catch((err) => toast.error(err instanceof Error ? err.message : '来源追问发送失败'))
        .finally(() => {
          sendingRef.current = false;
          setSending(false);
        });
    },
    [isMainAgentStreaming, isReadOnlyApp, sendingRef, setSending, submitConversationMessage],
  );

  const handleSuggestedFollowup = useCallback(
    (followup: SuggestedFollowup) => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      if (sendingRef.current || isMainAgentStreaming) {
        toast.info('正在生成回复，请稍后再试');
        return;
      }
      if (followup.intent === 'execute') {
        setPendingExecuteFollowup(followup);
        return;
      }
      pendingFollowupRef.current = { prompt: followup.prompt, intent: followup.intent };
      composerRestoreRef.current?.({ text: followup.prompt, files: [] });
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLTextAreaElement>(
            '[aria-label="Message input"], .aui-composer-input, [data-testid="chat-input"]',
          )
          ?.focus();
      });
    },
    [composerRestoreRef, isMainAgentStreaming, isReadOnlyApp, pendingFollowupRef, sendingRef],
  );

  const handleConfirmExecuteFollowup = useCallback(() => {
    const followup = pendingExecuteFollowup;
    if (!followup) return;
    if (sendingRef.current || isMainAgentStreaming) {
      toast.info('正在生成回复，请稍后再试');
      return;
    }
    setPendingExecuteFollowup(null);
    sendingRef.current = true;
    setSending(true);
    void submitConversationMessage({
      content: followup.prompt,
      intent: 'execute',
      confirmed: true,
      ...(followup.references?.length ? { references: followup.references } : {}),
    })
      .catch((err) => toast.error(err instanceof Error ? err.message : '执行推荐追问失败'))
      .finally(() => {
        sendingRef.current = false;
        setSending(false);
      });
  }, [
    isMainAgentStreaming,
    pendingExecuteFollowup,
    sendingRef,
    setSending,
    submitConversationMessage,
  ]);

  return {
    pendingExecuteFollowup,
    setPendingExecuteFollowup,
    sendPlainMessage,
    handleCancelTurn,
    handleRegenerateMessage,
    handleResummarizeRun,
    handleRerunFromMessage,
    handleFeedbackMessage,
    handleSubmitClarification,
    applyQuoteToComposer,
    handleSelectionAction,
    handleAskCitation,
    handleSuggestedFollowup,
    handleConfirmExecuteFollowup,
  };
}
