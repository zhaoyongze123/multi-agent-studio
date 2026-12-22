import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { MessagePrimitive, useAui, useAuiState } from '@assistant-ui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Bot,
  Cpu,
  Loader2,
  Plus,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { ConversationMessagePartDto, ResourceAvatarDto } from '@studio/contracts';
import { StudioThread } from '@/applications/chat/StudioThread';
import { extractAppendText } from '@/applications/chat/runtime/append-text';
import {
  StudioRuntimeProvider,
  useStudioExternalStoreRuntime,
} from '@/applications/chat/runtime/StudioRuntimeAssembly';
import { loadDraftText, saveDraftText } from '@/components/blocks/ai-elements/chat-utils';
import { ConnectionStatusBanner } from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { MessageActionBar } from '@/components/blocks/ai-elements/MessageActionBar';
import {
  MessageErrorPartBlock,
  MessageTextPartBlock,
  MessageToolPartBlock,
} from '@/components/blocks/ai-elements/MessagePartBlocks';
import {
  ToolCallList,
  type UnifiedToolCallItem,
} from '@/components/blocks/ai-elements/ToolCallCard';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  sandboxApi,
  type PlaygroundMessageDto,
  type PlaygroundSessionDto,
  type PlaygroundStreamEvent,
  type PlaygroundToolTraceDto,
} from './api';
import { convertPlaygroundMessageToThreadMessage } from './playground-message-adapter';
import { usePlaygroundStream } from './usePlaygroundStream';

function toDiagnosticToolItems(traces: PlaygroundToolTraceDto[]): UnifiedToolCallItem[] {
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

interface PlaygroundChatContextValue {
  agentName: string;
  agentAvatar?: ResourceAvatarDto | null;
  welcomeDescription?: string;
  welcomePrompts: string[];
  messageById: Map<string, PlaygroundMessageDto>;
  lastAssistantMessageId: string | null;
  isBusy: boolean;
  onRegenerate: (assistantMessageId: string) => void;
}

const PlaygroundChatContext = createContext<PlaygroundChatContextValue | null>(null);

function PlaygroundUserMessageRow() {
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

function PlaygroundAssistantMessageRow() {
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

function PlaygroundWelcome() {
  const ctx = useContext(PlaygroundChatContext);
  const aui = useAui();
  const agentName = ctx?.agentName ?? 'Agent Playground';
  const prompts = ctx?.welcomePrompts ?? [];
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center gap-3 py-12 text-center">
      <ResourceAvatar
        avatar={ctx?.agentAvatar}
        name={agentName}
        fallbackIcon="sparkles"
        size="xl"
      />
      <div className="space-y-1">
        <div className="text-sm font-medium text-[var(--foreground)]">{agentName}</div>
        <p className="text-xs text-[var(--muted-foreground)]">
          {ctx?.welcomeDescription ||
            '在此直接测试单个 Agent 的系统提示词、Markdown Skills 加载与授权工具调用。'}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        {prompts.map((prompt) => (
          <Button
            key={prompt}
            type="button"
            variant="outline"
            size="sm"
            className="h-auto whitespace-normal py-1.5 text-left text-xs"
            onClick={() => aui.composer().setText(prompt)}
          >
            {prompt}
          </Button>
        ))}
      </div>
    </div>
  );
}

function PlaygroundDraftSync({
  agentId,
  onRegisterRestoreDraft,
}: {
  agentId: string;
  onRegisterRestoreDraft: (fn: (text: string) => void) => void;
}) {
  const aui = useAui();
  const composerText = useAuiState((s) => s.composer.text);
  const draftKey = `playground:${agentId}`;
  const prevKeyRef = useRef<string>(draftKey);
  const hydratedRef = useRef(false);

  useEffect(() => {
    onRegisterRestoreDraft((text: string) => {
      aui.composer().setText(text);
    });
  }, [aui, onRegisterRestoreDraft]);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const saved = loadDraftText(draftKey);
    if (saved) {
      aui.composer().setText(saved);
    }
  }, [aui, draftKey]);

  useEffect(() => {
    if (prevKeyRef.current !== draftKey) {
      prevKeyRef.current = draftKey;
      aui.composer().setText(loadDraftText(draftKey));
    }
  }, [aui, draftKey]);

  useEffect(() => {
    saveDraftText(draftKey, composerText);
  }, [draftKey, composerText]);

  return null;
}

export function SandboxPlaygroundPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedAgentId = searchParams.get('agentId');

  const agentsQuery = useQuery({
    queryKey: ['sandbox', 'agents'],
    queryFn: sandboxApi.listAgents,
  });
  const modelsQuery = useQuery({
    queryKey: ['sandbox', 'models'],
    queryFn: sandboxApi.listModels,
  });
  const skillsQuery = useQuery({
    queryKey: ['sandbox', 'skills'],
    queryFn: sandboxApi.listSkills,
  });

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
      const res = await sandboxApi.createPlaygroundSession(agentId);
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
    setSession((prev) => {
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
    });
  }, []);

  const streamState = usePlaygroundStream(session?.id ?? null, handleStreamEvent);

  const messages = session?.messages ?? [];

  const isStreaming = useMemo(
    () => Boolean(messages.some((m) => m.role === 'assistant' && m.status === 'streaming')),
    [messages],
  );

  async function handleSelectAgent(nextId: string) {
    setSelectedAgentId(nextId);
    setSearchParams({ agentId: nextId });
    await startFreshSession(nextId);
  }

  async function handleClearSession() {
    if (!selectedAgentId) return;
    if (session) {
      await sandboxApi.deletePlaygroundSession(session.id).catch(() => undefined);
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
          const created = await sandboxApi.createPlaygroundSession(selectedAgentId);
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
        const res = await sandboxApi.sendPlaygroundMessage(activeSession.id, text);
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
        void queryClient.invalidateQueries({ queryKey: ['sandbox', 'agents'] });
      } catch (err) {
        restoreDraftRef.current?.(text);
        toast.error(err instanceof Error ? err.message : '发送消息失败');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [isStreaming, queryClient, selectedAgentId, session],
  );

  const handleCancel = useCallback(async () => {
    if (!session) return;
    try {
      await sandboxApi.cancelPlaygroundTurn(session.id);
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

  const allToolTraces = useMemo(
    () => messages.flatMap((m) => m.toolTraces ?? []),
    [messages],
  );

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

  if (agentsQuery.isError) {
    return (
      <div className="p-6">
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      </div>
    );
  }

  if (agentsQuery.isLoading) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="min-h-0 flex-1 w-full" />
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title="尚无可供调试的 Sandbox Agent"
          description="请先在「Agent 配置」页面创建一个 Agent。"
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--background)]">
      {/* Top Playground Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--card)] px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <h1 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
              Playground
            </h1>
            <Badge variant="info">单 Agent 交互调试</Badge>
          </div>

          <Select
            value={selectedAgentId}
            onValueChange={(v) => void handleSelectAgent(v)}
            disabled={creatingSession || isStreaming}
          >
            <SelectTrigger data-testid="playground-agent-select" className="h-8 w-64 text-xs">
              <SelectValue placeholder="选择调试 Agent" />
            </SelectTrigger>
            <SelectContent>
              {agents.map((ag) => (
                <SelectItem key={ag.id} value={ag.id}>
                  {ag.name} ({ag.id})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {selectedModel && (
            <Badge variant="primary" className="gap-1 font-mono text-[11px]">
              <Cpu className="h-3 w-3" />
              {selectedModel.model}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {session && (
            <span className="hidden font-mono text-[11px] text-[var(--muted-foreground)] lg:inline">
              Session: {session.id}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="playground-new-session-btn"
            disabled={creatingSession || isStreaming}
            onClick={() => void handleClearSession()}
            className="h-8 gap-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            新建会话
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={creatingSession || isStreaming || messages.length === 0}
            onClick={() => void handleClearSession()}
            className="h-8 gap-1.5 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            清空
          </Button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* Left: Unified StudioThread & Playground Runtime */}
        <div className="flex min-h-0 flex-col overflow-hidden border-r border-[var(--border)] lg:col-span-8">
          <PlaygroundChatContext.Provider value={chatContextValue}>
            <StudioRuntimeProvider runtime={runtime}>
              <PlaygroundDraftSync
                agentId={selectedAgentId || 'default'}
                onRegisterRestoreDraft={registerRestoreDraft}
              />
              <ConnectionStatusBanner
                state={streamState.connectionState}
                onReconnect={streamState.retry}
              />
              <div className="min-h-0 flex-1">
                <StudioThread
                  autoFocus={false}
                  allowAttachments={false}
                  disabled={creatingSession || sending || isStreaming}
                  placeholder="输入测试消息..."
                  inputTestId="playground-input"
                  sendButtonTestId="playground-send-btn"
                  cancelButtonTestId="playground-stop-btn"
                  components={{
                    Welcome: PlaygroundWelcome,
                    UserMessage: PlaygroundUserMessageRow,
                    AssistantMessage: PlaygroundAssistantMessageRow,
                  }}
                />
              </div>
            </StudioRuntimeProvider>
          </PlaygroundChatContext.Provider>
        </div>

        {/* Right: Execution Snapshot, Loaded Skills & Tool Traces Inspector */}
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto bg-[var(--muted)]/10 p-4 lg:col-span-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                <Cpu className="h-3.5 w-3.5 text-[var(--primary)]" />
                运行配置快照
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-foreground)]">当前模型</span>
                <Badge variant="primary" className="font-mono text-[11px]">
                  {latestAssistantMsg?.modelUsed ?? selectedModel?.model ?? '-'}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-foreground)]">凭证状态</span>
                <StatusBadge
                  status={selectedModel?.apiKeyConfigured ? 'connected' : 'pending'}
                  label={
                    selectedModel?.apiKeyConfigured
                      ? `${selectedModel.apiKeyEnvRef} 已就绪`
                      : `${selectedModel?.apiKeyEnvRef ?? 'API_KEY'} 未配置`
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-foreground)]">执行快照 ID</span>
                <span className="font-mono text-[11px] text-[var(--foreground)]">
                  {latestAssistantMsg?.snapshotId ?? '发送首条消息后锁定'}
                </span>
              </div>
              <Separator />
              <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                每次推理前捕获不可变配置快照；运行中途修改 Agent / Skill / Model 配置不会污染正在执行的轮次。
              </p>
            </CardContent>
          </Card>

          <Card data-testid="playground-loaded-skills-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                <span className="flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
                  已加载 Skills
                </span>
                <Badge>
                  {(latestAssistantMsg?.loadedSkills ?? selectedAgent?.skillIds ?? []).length}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {(selectedAgent?.skillIds ?? []).length === 0 ? (
                <div className="text-[var(--muted-foreground)]">该 Agent 未绑定任何 Skill。</div>
              ) : (
                (selectedAgent?.skillIds ?? []).map((sid) => {
                  const full = skillMap.get(sid);
                  const open = expandedSkillId === sid;
                  return (
                    <div
                      key={sid}
                      className="rounded-md border border-[var(--border)] bg-[var(--card)]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedSkillId(open ? null : sid)}
                        className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[var(--muted)]/30"
                      >
                        <span className="truncate font-medium text-[var(--foreground)]">
                          {full?.name ?? sid}
                        </span>
                        <Badge variant="primary" className="shrink-0 text-[10px]">
                          {full?.version ?? 'v1'}
                        </Badge>
                      </button>
                      {open && full && (
                        <div className="border-t border-[var(--border)] p-2.5">
                          <MarkdownContent content={full.content} className="text-xs" />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card data-testid="playground-tools-inspector-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                <span className="flex items-center gap-2">
                  <Wrench className="h-3.5 w-3.5 text-[var(--primary)]" />
                  授权工具与调用追踪
                </span>
                <Badge>{allToolTraces.length} 次调用</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <div className="mb-1.5 text-[11px] text-[var(--muted-foreground)]">
                  当前已授权 Tools
                </div>
                {(selectedAgent?.allowedToolNames ?? []).length === 0 ? (
                  <div className="text-[var(--muted-foreground)]">未授权任何业务工具</div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {(selectedAgent?.allowedToolNames ?? []).map((t) => (
                      <Badge key={t} className="font-mono text-[10px]">
                        {t}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              {allToolTraces.length > 0 && (
                <>
                  <Separator />
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      本会话调用记录
                    </div>
                    <ToolCallList
                      tools={toDiagnosticToolItems(allToolTraces)}
                      mode="diagnostic"
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
