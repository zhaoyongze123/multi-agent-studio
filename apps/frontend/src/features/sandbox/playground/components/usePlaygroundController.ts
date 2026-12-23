import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { toast } from 'sonner';
import { extractAppendText } from '@/applications/chat/runtime/append-text';
import { useStudioExternalStoreRuntime } from '@/applications/chat/runtime/StudioRuntimeAssembly';
import type { PlaygroundMessageDto, PlaygroundSessionDto, PlaygroundStreamEvent } from '../../api';
import { convertPlaygroundMessageToThreadMessage } from '../../playground-message-adapter';
import { usePlaygroundStream } from '../../usePlaygroundStream';
import { playgroundApi } from '../api';
import { applyPlaygroundStreamEvent } from '../adapters';
import {
  useInvalidatePlaygroundAgents,
  usePlaygroundAgentsQuery,
  usePlaygroundModelsQuery,
  usePlaygroundSkillsQuery,
} from '../queries';
import type { PlaygroundChatContextValue } from './PlaygroundChatContext';

/**
 * Playground 页面状态控制器：集中持有 Agent 选择、会话生命周期、SSE 事件合并与消息发送，
 * 页面入口只消费返回状态进行布局组装。
 */
export function usePlaygroundController() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { agentId?: string };
  const requestedAgentId = search.agentId ?? null;
  const invalidateAgents = useInvalidatePlaygroundAgents();

  const agentsQuery = usePlaygroundAgentsQuery();
  const modelsQuery = usePlaygroundModelsQuery();
  const skillsQuery = usePlaygroundSkillsQuery();

  const agents = agentsQuery.data?.agents ?? [];
  const models = modelsQuery.data?.models ?? [];
  const skills = skillsQuery.data?.skills ?? [];

  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [session, setSession] = useState<PlaygroundSessionDto | null>(null);
  const [creatingSession, setCreatingSession] = useState(false);
  const [sending, setSending] = useState(false);
  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);

  const sendingRef = useRef(false);
  const restoreDraftRef = useRef<((text: string) => void) | null>(null);
  const registerRestoreDraft = useCallback((fn: (text: string) => void) => {
    restoreDraftRef.current = fn;
  }, []);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) ?? null,
    [agents, selectedAgentId],
  );
  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedAgent?.modelConfigId) ?? null,
    [models, selectedAgent],
  );
  const skillMap = useMemo(() => new Map(skills.map((s) => [s.id, s])), [skills]);

  const startFreshSession = useCallback(async (agentId: string) => {
    if (!agentId) return;
    setCreatingSession(true);
    try {
      const res = await playgroundApi.createSession(agentId);
      setSession(res.session);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '创建调试会话失败');
    } finally {
      setCreatingSession(false);
    }
  }, []);

  useEffect(() => {
    if (agents.length === 0) return;
    const targetId =
      requestedAgentId && agents.some((a) => a.id === requestedAgentId)
        ? requestedAgentId
        : selectedAgentId && agents.some((a) => a.id === selectedAgentId)
          ? selectedAgentId
          : (agents.find((a) => a.enabled)?.id ?? agents[0]!.id);
    if (targetId && targetId !== selectedAgentId) {
      setSelectedAgentId(targetId);
      void startFreshSession(targetId);
    }
  }, [agents, requestedAgentId, selectedAgentId, startFreshSession]);

  const handleStreamEvent = useCallback((event: PlaygroundStreamEvent) => {
    setSession((prev) => applyPlaygroundStreamEvent(prev, event));
  }, []);

  const streamState = usePlaygroundStream(session?.id ?? null, handleStreamEvent);

  const messages = session?.messages ?? [];

  const isStreaming = useMemo(
    () => Boolean(messages.some((m) => m.role === 'assistant' && m.status === 'streaming')),
    [messages],
  );

  async function handleSelectAgent(nextId: string) {
    setSelectedAgentId(nextId);
    void navigate({
      to: '/sandbox/playground',
      search: (prev: Record<string, unknown>) => ({ ...prev, agentId: nextId }),
      replace: true,
    });
    await startFreshSession(nextId);
  }

  async function handleClearSession() {
    if (!selectedAgentId) return;
    if (session) {
      await playgroundApi.deleteSession(session.id).catch(() => undefined);
    }
    await startFreshSession(selectedAgentId);
    toast.success('已重置为新的独立调试会话');
  }

  const sendMessageText = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || !selectedAgentId || sendingRef.current || isStreaming) return;
      let activeSession = session;
      if (!activeSession) {
        setCreatingSession(true);
        try {
          const created = await playgroundApi.createSession(selectedAgentId);
          activeSession = created.session;
          setSession(activeSession);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : '创建调试会话失败');
          setCreatingSession(false);
          return;
        } finally {
          setCreatingSession(false);
        }
      }

      sendingRef.current = true;
      setSending(true);
      try {
        const res = await playgroundApi.sendMessage(activeSession.id, text);
        setSession((prev) => {
          if (!prev || prev.id !== activeSession!.id) return prev;
          const next = [...prev.messages];
          for (const msg of [res.userMessage, res.assistantMessage]) {
            const idx = next.findIndex((m) => m.id === msg.id);
            if (idx >= 0) next[idx] = msg;
            else next.push(msg);
          }
          return { ...prev, messages: next };
        });
        void invalidateAgents();
      } catch (err) {
        restoreDraftRef.current?.(text);
        toast.error(err instanceof Error ? err.message : '发送消息失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [invalidateAgents, isStreaming, selectedAgentId, session],
  );

  const handleCancel = useCallback(async () => {
    if (!session) return;
    try {
      await playgroundApi.cancelTurn(session.id);
      toast.info('已请求停止当前生成');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '停止失败');
    }
  }, [session]);

  const handleRegenerate = useCallback(
    (assistantMessageId: string) => {
      const idx = messages.findIndex((m) => m.id === assistantMessageId);
      let prompt = '';
      for (let i = idx - 1; i >= 0; i--) {
        if (messages[i]?.role === 'user' && messages[i]?.content.trim()) {
          prompt = messages[i]!.content;
          break;
        }
      }
      if (!prompt) {
        toast.error('未找到可重新生成的上一条消息');
        return;
      }
      void sendMessageText(prompt);
    },
    [messages, sendMessageText],
  );

  const runtime = useStudioExternalStoreRuntime<PlaygroundMessageDto>({
    isRunning: sending || isStreaming,
    messages,
    convertMessage: convertPlaygroundMessageToThreadMessage,
    onNew: async (append) => {
      await sendMessageText(extractAppendText(append.content));
    },
    onCancel: handleCancel,
  });

  const messageById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const lastAssistantMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]!.role === 'assistant') return messages[i]!.id;
    }
    return null;
  }, [messages]);

  const latestAssistantMsg = lastAssistantMessageId
    ? (messageById.get(lastAssistantMessageId) ?? null)
    : null;

  const allToolTraces = useMemo(() => messages.flatMap((m) => m.toolTraces ?? []), [messages]);

  const chatContextValue = useMemo<PlaygroundChatContextValue>(
    () => ({
      agentName: session?.agentName ?? selectedAgent?.name ?? 'Sandbox Agent',
      agentAvatar: selectedAgent?.avatar ?? null,
      welcomeDescription:
        selectedAgent?.welcomeMessage || selectedAgent?.summary || selectedAgent?.description,
      welcomePrompts: selectedAgent?.suggestedPrompts?.length
        ? selectedAgent.suggestedPrompts
        : ['请简要介绍你的职责与当前可用工具'],
      messageById,
      lastAssistantMessageId,
      isBusy: sending || isStreaming,
      onRegenerate: handleRegenerate,
    }),
    [
      session?.agentName,
      selectedAgent?.name,
      selectedAgent?.avatar,
      selectedAgent?.welcomeMessage,
      selectedAgent?.summary,
      selectedAgent?.description,
      selectedAgent?.suggestedPrompts,
      messageById,
      lastAssistantMessageId,
      sending,
      isStreaming,
      handleRegenerate,
    ],
  );

  const toggleSkill = useCallback((skillId: string) => {
    setExpandedSkillId((prev) => (prev === skillId ? null : skillId));
  }, []);

  return {
    agentsQuery,
    agents,
    selectedAgentId,
    selectedAgent,
    selectedModel,
    session,
    creatingSession,
    sending,
    isStreaming,
    expandedSkillId,
    toggleSkill,
    skillMap,
    messages,
    streamState,
    registerRestoreDraft,
    handleSelectAgent,
    handleClearSession,
    runtime,
    chatContextValue,
    latestAssistantMsg,
    allToolTraces,
  };
}
