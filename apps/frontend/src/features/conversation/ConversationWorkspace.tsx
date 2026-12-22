import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
  type AttachmentAdapter,
  type CompleteAttachment,
  type PendingAttachment,
} from '@assistant-ui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GripVertical } from 'lucide-react';
import {
  ArrowDown,
  PanelRight,
  PanelRightClose,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  sanitizeSuggestedFollowups,
  type ApplicationDto,
  type ArtifactRefDto,
  type ModelRuntimeOptionsDto,
  type AttachmentRefDto,
  type ContextReference,
  type ContextReferenceLocator,
  type ConversationDto,
  type ConversationMessagePartDto,
  type ConversationStreamEvent,
  type MessageDto,
  type MessageIntent,
  type SuggestedFollowup,
} from '@studio/contracts';
import {
  ConnectionStatusBanner,
  type ChatConnectionState,
} from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import { saveComposerDraft } from '@/components/blocks/ai-elements/chat-utils';
import { type MessageFeedbackRating } from '@/components/blocks/ai-elements/MessageActionBar';
import { IconActionButton } from '@/components/composite/IconActionButton';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { AnimatePresence, motion } from 'motion/react';
import { AnimatedBackground } from '@/components/ui/upstream/motion-primitives/animated-background';
import { ProgressiveBlur } from '@/components/ui/upstream/motion-primitives/progressive-blur';
import { Spotlight } from '@/components/ui/upstream/motion-primitives/spotlight';
import { TextEffect } from '@/components/ui/upstream/motion-primitives/text-effect';
import { TextRoll } from '@/components/ui/upstream/motion-primitives/text-roll';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import {
  runSnapshotQueryKey,
  useRunStream,
  type RunSnapshotQueryData,
} from '@/hooks/useRunStream';
import { useViewportMode } from '@/hooks/useViewportMode';
import { studioApi } from '@/lib/api';
import { CanvasWorkspaceProvider, useCanvasWorkspace } from '@/stores/runtime-store';
import {
  citationToContextReference,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';
import { extractBusinessCopyText } from './AgentReportCard';
import {
  ComposerDock,
  type ComposerDraft,
  type ComposerQuoteAction,
} from './ComposerDock';
import {
  BINARY_ATTACHMENT_EXTENSIONS,
  buildQuoteReference,
  createClientRequestId,
  fileToBase64,
  FIXED_WORKSPACE_TABS,
  MAX_ATTACHMENT_BYTES,
  MAX_QUOTE_EXCERPT_CHARS,
  PANEL_WIDTH_STORAGE_KEY,
  readAppendQuote,
  readMessageParts,
  readPersistedMessageQuote,
  readSavedPanelPercent,
  SUPPORTED_EXTENSIONS,
} from './conversation-helpers';
import {
  AssistantMessageRow,
  ConversationWorkspaceContext,
  type ConversationWorkspaceContextValue,
  UserMessageRow,
} from './MessageRows';
import { MessageSelectionToolbar } from './SelectionToolbar';
import type { ConversationRunSummary } from './workspace-panels';

const TabbedSideWorkspace = lazy(() =>
  import('./TabbedSideWorkspace').then((m) => ({ default: m.TabbedSideWorkspace })),
);

import type { WorkspaceTab } from './TabbedSideWorkspace';

const MODEL_OPTIONS_STORAGE_KEY = 'studio.chat.modelOptions.v1';

function loadSavedModelOptions(): ModelRuntimeOptionsDto {
  try {
    const raw = localStorage.getItem(MODEL_OPTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const next: ModelRuntimeOptionsDto = {};
    if (typeof parsed.modelId === 'string' && parsed.modelId.trim()) {
      next.modelId = parsed.modelId.trim();
    }
    if (
      parsed.reasoningEffort === 'low' ||
      parsed.reasoningEffort === 'medium' ||
      parsed.reasoningEffort === 'high'
    ) {
      next.reasoningEffort = parsed.reasoningEffort;
    }
    if (typeof parsed.enableVision === 'boolean') {
      next.enableVision = parsed.enableVision;
    }
    return next;
  } catch {
    return {};
  }
}

function saveModelOptions(next: ModelRuntimeOptionsDto): void {
  try {
    localStorage.setItem(MODEL_OPTIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略隐私模式或存储配额异常
  }
}

function buildTopologyTab(
  runId: string,
  workflowName: string | null | undefined,
  existingTabs: WorkspaceTab[],
): WorkspaceTab {
  const tabId = `topology:${runId}`;
  const existing = existingTabs.find((t) => t.id === tabId);
  if (existing && existing.kind === 'topology') {
    return existing;
  }
  const baseTitle = workflowName?.trim() || '执行拓扑';
  const sameNameCount = existingTabs.filter(
    (t) => t.kind === 'topology' && (t.title === baseTitle || t.title.startsWith(`${baseTitle} #`)),
  ).length;
  const title = sameNameCount > 0 ? `${baseTitle} #${sameNameCount + 1}` : baseTitle;
  return {
    id: tabId,
    kind: 'topology',
    runId,
    title,
    closable: true,
  };
}

export interface ConversationWorkspaceProps {
  application: ApplicationDto;
  initialConversationId?: string;
  onConversationChange?: (conversationId: string) => void;
}

/**
 * 基于 @assistant-ui/react 完整原语的多轮对话工作台：
 * - 复用 ThreadPrimitive、ComposerPrimitive、AttachmentPrimitive、ActionBarPrimitive、MessagePrimitive.Parts
 * - 领域能力聚焦于：ExecutionEvent 时间线投影、Chat<->Graph 双向联动、Workflow Output 业务结果呈现
 */
export function ConversationWorkspace(props: ConversationWorkspaceProps) {
  return (
    <CanvasWorkspaceProvider mode="live">
      <ConversationWorkspaceInner {...props} />
    </CanvasWorkspaceProvider>
  );
}

function ConversationWorkspaceInner({
  application,
  initialConversationId,
  onConversationChange,
}: ConversationWorkspaceProps) {
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConversationId ?? null);
  const [liveRunId, setLiveRunId] = useState<string | null>(null);
  const [inspectedRunId, setInspectedRunId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [tabs, setTabs] = useState<WorkspaceTab[]>(FIXED_WORKSPACE_TABS);
  const [activeTabId, setActiveTabId] = useState<string>('files');
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const [panelWidthPct, setPanelWidthPct] = useState<number>(readSavedPanelPercent);
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const [hasOpenedPanel, setHasOpenedPanel] = useState(false);
  const workspaceRowRef = useRef<HTMLDivElement | null>(null);
  const panelWidthPctRef = useRef(panelWidthPct);
  panelWidthPctRef.current = panelWidthPct;

  useEffect(() => {
    if (panelOpen) {
      setHasOpenedPanel(true);
    }
  }, [panelOpen]);

  const [sending, setSending] = useState(false);
  const [modelOptions, setModelOptionsState] = useState<ModelRuntimeOptionsDto>(loadSavedModelOptions);
  const modelOptionsRef = useRef<ModelRuntimeOptionsDto>(modelOptions);
  modelOptionsRef.current = modelOptions;
  const handleModelOptionsChange = useCallback((next: ModelRuntimeOptionsDto) => {
    setModelOptionsState(next);
    saveModelOptions(next);
  }, []);
  const modelsQuery = useQuery({
    queryKey: ['models'],
    queryFn: () => studioApi.listModels(),
    staleTime: 60_000,
  });
  const availableModels = modelsQuery.data?.models ?? [];

  useEffect(() => {
    if (!modelsQuery.isFetched || availableModels.length === 0) return;
    const currentId = modelOptionsRef.current.modelId;
    if (currentId && !availableModels.some((m) => m.id === currentId)) {
      const fallback = availableModels.find((m) => m.isDefault) ?? availableModels[0];
      if (fallback) {
        const next: ModelRuntimeOptionsDto = {
          modelId: fallback.id,
          reasoningEffort: fallback.defaultParams?.reasoningEffort ?? 'medium',
          enableVision: fallback.capabilities.vision,
        };
        setModelOptionsState(next);
        saveModelOptions(next);
      }
    }
  }, [modelsQuery.isFetched, availableModels]);
  const [pendingExecuteFollowup, setPendingExecuteFollowup] = useState<SuggestedFollowup | null>(
    null,
  );
  const [cancelling, setCancelling] = useState(false);
  const [convConnectionState, setConvConnectionState] = useState<ChatConnectionState>('idle');
  const [convReconnectSeq, setConvReconnectSeq] = useState(0);
  const viewportMode = useViewportMode();
  const isNarrowViewport = viewportMode !== 'desktop';
  const isNarrowViewportRef = useRef(isNarrowViewport);
  isNarrowViewportRef.current = isNarrowViewport;
  const sendingRef = useRef(false);
  const composerRestoreRef = useRef<((draft: ComposerDraft) => void) | null>(null);
  const registerRestoreDraft = useCallback((fn: (draft: ComposerDraft) => void) => {
    composerRestoreRef.current = fn;
  }, []);
  const composerQuoteActionRef = useRef<ComposerQuoteAction | null>(null);
  const registerQuoteAction = useCallback((actions: ComposerQuoteAction) => {
    composerQuoteActionRef.current = actions;
  }, []);

  const setSelectedNodeId = useCanvasWorkspace((s) => s.setSelectedNodeId);
  const focusExecutionTarget = useCanvasWorkspace((s) => s.focusExecutionTarget);
  const stream = useRunStream(liveRunId);
  const liveSnapshot = stream.snapshot;

  const isRunActive = Boolean(
    liveRunId &&
    (!liveSnapshot ||
      liveSnapshot.runId !== liveRunId ||
      liveSnapshot.status === 'pending' ||
      liveSnapshot.status === 'running' ||
      liveSnapshot.status === 'waiting_human' ||
      liveSnapshot.status === 'cancelling'),
  );

  const agentsCatalogQuery = useQuery({
    queryKey: ['agents'],
    queryFn: () => studioApi.listAgents(),
    staleTime: 5 * 60_000,
  });
  const agentCatalog = useMemo(
    () => new Map((agentsCatalogQuery.data?.agents ?? []).map((a) => [a.agentId, a])),
    [agentsCatalogQuery.data?.agents],
  );

  const isReadOnlyApp = application.status === 'disabled' || application.status === 'archived';
  const readOnlyNotice =
    application.status === 'disabled'
      ? '该应用当前已停用，禁止发起新任务，所有历史对话与执行记录保持只读可查。'
      : application.status === 'archived'
        ? '该应用已归档，仅保留历史对话与审计回放，不可继续发送新消息。'
        : null;

  const configuredSuggestions = useMemo(() => {
    if (application.suggestedPrompts && application.suggestedPrompts.length > 0) {
      return application.suggestedPrompts;
    }
    return [
      '你好，你能帮我做什么？',
      `请核对批次 BATCH-2026-001 的出库实发与开票差异，并通过后发起审批。`,
      '请使用「' + application.name + '」执行一次标准业务任务',
    ];
  }, [application.name, application.suggestedPrompts]);

  useEffect(() => {
    const nextId = initialConversationId ?? null;
    setActiveConvId(nextId);
    if (!nextId) {
      setLiveRunId(null);
      setInspectedRunId(null);
    }
  }, [initialConversationId]);

  const detailQuery = useQuery({
    queryKey: ['conversation', activeConvId],
    queryFn: () => studioApi.getConversation(activeConvId!),
    enabled: Boolean(activeConvId),
  });

  const messages = detailQuery.data?.messages ?? [];
  const conversationAttachments = detailQuery.data?.attachments ?? [];
  const isMainAgentStreaming = messages.some(
    (m) => m.role === 'assistant' && m.metadata?.status === 'streaming',
  );

  useEffect(() => {
    const latestWithRun = [...messages].reverse().find((m) => m.runId);
    const nextRunId = latestWithRun?.runId ?? null;
    if (nextRunId && nextRunId !== liveRunId) {
      setLiveRunId(nextRunId);
      setInspectedRunId(nextRunId);
    } else if (!nextRunId) {
      setLiveRunId(null);
      setInspectedRunId(null);
    }
  }, [activeConvId, messages, liveRunId]);

  useEffect(() => {
    if (!activeConvId || typeof EventSource === 'undefined') {
      setConvConnectionState('idle');
      return;
    }
    const convId = activeConvId;
    setConvConnectionState('connecting');
    const es = new EventSource(`/api/conversations/${encodeURIComponent(convId)}/stream`);

    const updateCache = (updater: (prev: MessageDto[]) => MessageDto[]) => {
      queryClient.setQueryData<{
        conversation: NonNullable<typeof detailQuery.data>['conversation'];
        messages: MessageDto[];
        attachments: AttachmentRefDto[];
      }>(['conversation', convId], (old) => {
        if (!old) return old;
        return { ...old, messages: updater(old.messages) };
      });
    };

    let hasOpenedOnce = false;
    let autoReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let autoReconnectAttempt = 0;

    es.onopen = () => {
      autoReconnectAttempt = 0;
      setConvConnectionState('connected');
      const state = queryClient.getQueryState(['conversation', convId]);
      const fetchedRecently = Boolean(
        state?.dataUpdatedAt && Date.now() - state.dataUpdatedAt < 5_000,
      );
      if (hasOpenedOnce || !fetchedRecently) {
        void queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
        if (hasOpenedOnce) {
          void queryClient.invalidateQueries({ queryKey: ['conversations', application.id] });
        }
      }
      hasOpenedOnce = true;
    };

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        if (autoReconnectAttempt < 5 && !autoReconnectTimer) {
          const delayMs = Math.min(1000 * 2 ** autoReconnectAttempt, 8000);
          autoReconnectAttempt += 1;
          setConvConnectionState('reconnecting');
          autoReconnectTimer = setTimeout(() => {
            autoReconnectTimer = null;
            setConvReconnectSeq((s) => s + 1);
          }, delayMs);
        } else {
          setConvConnectionState('error');
        }
        return;
      }
      setConvConnectionState('reconnecting');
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
          const runId = event.runId;
          setLiveRunId(runId);
          const wfName = event.workflowName;
          const prevTabs = tabsRef.current;
          const topoTab = buildTopologyTab(runId, wfName, prevTabs);
          setTabs((prev) => (prev.some((t) => t.id === topoTab.id) ? prev : [...prev, topoTab]));
          const currId = activeTabIdRef.current;
          const currTab = prevTabs.find((t) => t.id === currId);
          const currRunId = currTab && 'runId' in currTab ? currTab.runId : undefined;
          const inspectingOtherRun =
            panelOpenRef.current &&
            Boolean(currRunId && currRunId !== runId) &&
            (currId.startsWith('topology:') ||
              currId.startsWith('node:') ||
              currId.startsWith('artifact:'));
          if (!inspectingOtherRun) {
            setInspectedRunId(runId);
            setActiveTabId(topoTab.id);
            if (!isNarrowViewportRef.current) {
              setPanelOpen(true);
            }
          }
        } else if (event.type === 'message.completed') {
          updateCache((prev) =>
            prev.some((m) => m.id === event.message.id)
              ? prev.map((m) => (m.id === event.message.id ? event.message : m))
              : [...prev, event.message],
          );
          void queryClient.invalidateQueries({ queryKey: ['conversations', application.id] });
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
      flushPendingDeltas();
      es.close();
    };
  }, [activeConvId, application.id, convReconnectSeq, queryClient]);

  useEffect(() => {
    setTabs(FIXED_WORKSPACE_TABS);
    setActiveTabId('files');
    setSelectedNodeId(null);
  }, [activeConvId, setSelectedNodeId]);

  const upsertSentMessagesCache = useCallback(
    (
      targetConvId: string,
      res: {
        userMessage: MessageDto;
        assistantMessage: MessageDto;
      },
    ) => {
      queryClient.setQueryData<{
        conversation: ConversationDto;
        messages: MessageDto[];
        attachments: AttachmentRefDto[];
      }>(['conversation', targetConvId], (old) => {
        if (!old) return old;
        const nextMessages = [...old.messages];
        for (const msg of [res.userMessage, res.assistantMessage]) {
          const idx = nextMessages.findIndex((m) => m.id === msg.id);
          if (idx >= 0) {
            nextMessages[idx] = { ...msg, ...nextMessages[idx] };
          } else {
            nextMessages.push(msg);
          }
        }
        return {
          ...old,
          conversation: {
            ...old.conversation,
            updatedAt: res.assistantMessage.createdAt,
          },
          messages: nextMessages,
        };
      });
      queryClient.setQueryData<{ conversations: ConversationDto[] }>(
        ['conversations', application.id],
        (old) => {
          const list = old?.conversations ?? [];
          const existing = list.find((c) => c.id === targetConvId) ?? pendingCreatedConvRef.current;
          if (!existing || existing.id !== targetConvId) return old;
          const updated: ConversationDto = {
            ...existing,
            updatedAt: res.assistantMessage.createdAt,
          };
          const rest = list.filter((c) => c.id !== targetConvId);
          return { conversations: [updated, ...rest] };
        },
      );
      if (pendingCreatedConvRef.current?.id === targetConvId) {
        pendingCreatedConvRef.current = null;
      }
    },
    [application.id, queryClient],
  );

  const activeConvIdRef = useRef<string | null>(activeConvId);
  activeConvIdRef.current = activeConvId;
  const pendingCreateConvRef = useRef<Promise<string> | null>(null);
  const pendingCreatedConvRef = useRef<ConversationDto | null>(null);

  const ensureConversationId = useCallback(
    async (titleHint?: string): Promise<string> => {
      if (activeConvIdRef.current) return activeConvIdRef.current;
      if (pendingCreateConvRef.current) return pendingCreateConvRef.current;
      const promise = (async () => {
        const created = await studioApi.createConversation(application.id, {
          title: titleHint ? titleHint.slice(0, 40) : '新对话',
        });
        pendingCreatedConvRef.current = created;
        queryClient.setQueryData<{
          conversation: ConversationDto;
          messages: MessageDto[];
          attachments: AttachmentRefDto[];
        }>(['conversation', created.id], (old) =>
          old ?? { conversation: created, messages: [], attachments: [] },
        );
        activeConvIdRef.current = created.id;
        setActiveConvId(created.id);
        onConversationChange?.(created.id);
        return created.id;
      })();
      pendingCreateConvRef.current = promise;
      try {
        return await promise;
      } finally {
        pendingCreateConvRef.current = null;
      }
    },
    [application.id, onConversationChange, queryClient],
  );

  const attachmentAdapter = useMemo<AttachmentAdapter>(
    () => ({
      accept:
        '.md,.txt,.json,.csv,.tsv,.xml,.yaml,.yml,.log,.pdf,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.svg,text/*,application/json,application/pdf,image/*',
      async add({ file }): Promise<PendingAttachment> {
        if (!SUPPORTED_EXTENSIONS.test(file.name)) {
          const msg = `暂不支持该文件格式「${file.name}」，请上传文本、PDF、Excel 或图片文件`;
          toast.error(msg);
          throw new Error(msg);
        }
        if (file.size > MAX_ATTACHMENT_BYTES) {
          const msg = `文件「${file.name}」超过 10MB 限制`;
          toast.error(msg);
          throw new Error(msg);
        }
        return {
          id: `pending_${crypto.randomUUID().slice(0, 8)}`,
          type: 'document',
          name: file.name,
          contentType: file.type || 'application/octet-stream',
          file,
          status: { type: 'requires-action', reason: 'composer-send' },
        };
      },
      async send(attachment): Promise<CompleteAttachment> {
        const convId = await ensureConversationId('新对话');
        const isBinary = BINARY_ATTACHMENT_EXTENSIONS.test(attachment.name);
        const contentBase64 = isBinary ? await fileToBase64(attachment.file) : undefined;
        const contentText = isBinary
          ? `[二进制文件: ${attachment.name} (${attachment.file.size} bytes)]`
          : await attachment.file.text();
        const uploaded = await studioApi.uploadAttachment(convId, {
          name: attachment.name,
          mimeType: attachment.contentType || 'application/octet-stream',
          contentText,
          ...(contentBase64 ? { contentBase64 } : {}),
        });
        return {
          ...attachment,
          id: uploaded.id,
          status: { type: 'complete' },
          content: [{ type: 'text', text: uploaded.id }],
        };
      },
      async remove() {
        // Local composer attachment removal before send requires no server call
      },
    }),
    [ensureConversationId],
  );

  const handleCancelRun = useCallback(async () => {
    if (!liveRunId || cancelling) return;
    setCancelling(true);
    try {
      await studioApi.cancelRun(liveRunId);
      toast.success('已取消当前执行任务');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '取消任务失败');
    } finally {
      setCancelling(false);
    }
  }, [liveRunId, cancelling]);

  const handleCancelTurn = useCallback(async () => {
    if (!activeConvId) return;
    try {
      await studioApi.cancelConversationTurn(activeConvId);
    } catch {
      // Best-effort turn stop
    }
  }, [activeConvId]);

  const runtime = useExternalStoreRuntime<MessageDto>({
    isRunning: sending || isMainAgentStreaming,
    messages,
    adapters: {
      attachments: attachmentAdapter,
    },
    convertMessage: (m) => {
      if (m.role === 'user') {
        const quote = readPersistedMessageQuote(m);
        return {
          id: m.id,
          role: 'user',
          content: [{ type: 'text', text: m.content || ' ' }],
          // 将已持久化的消息引用映射为 assistant-ui 原生 quote 元数据，供 MessagePrimitive.Quote 展示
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
      let copyableText = textFromParts || m.content;
      if (sourceRunId) {
        const cached = queryClient.getQueryData<RunSnapshotQueryData>(
          runSnapshotQueryKey(sourceRunId),
        );
        const snap = liveSnapshot?.runId === sourceRunId ? liveSnapshot : (cached?.snapshot ?? null);
        const businessCopy = extractBusinessCopyText(
          cached?.run?.outputJson,
          snap,
          m.content,
          cached?.dsl ?? stream.dsl,
        );
        // 工作流消息复制需要包含完整业务结果，而不是只复制主 Agent 的确认语
        copyableText =
          businessCopy && businessCopy !== textFromParts && businessCopy !== m.content
            ? [textFromParts, businessCopy].filter(Boolean).join('\n\n')
            : businessCopy || textFromParts || m.content;
      }
      return {
        id: m.id,
        role: 'assistant',
        content: [{ type: 'text', text: copyableText || ' ' }],
        createdAt: new Date(m.createdAt),
      };
    },
    onNew: async (append) => {
      const text = append.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n')
        .trim();
      const attachmentIds = (append.attachments ?? []).map((att) => att.id).filter(Boolean);
      if ((!text && attachmentIds.length === 0) || sendingRef.current || isMainAgentStreaming) return;
      // 引用由 assistant-ui Composer 原生 quote 状态带入 AppendMessage.metadata.custom.quote
      const quote = readAppendQuote(append);
      sendingRef.current = true;
      setSending(true);
      try {
        await submitConversationMessage({
          content: text,
          attachmentIds,
          ...(quote
            ? { references: [buildQuoteReference(quote)], intent: 'ask' as MessageIntent }
            : {}),
        });
        // 消息正式提交成功后清理对应草稿（含新建对话临时草稿与当前会话草稿）
        saveComposerDraft(`new:${application.id}`, { text: '' });
        if (activeConvIdRef.current) {
          saveComposerDraft(`conv:${activeConvIdRef.current}`, { text: '' });
        }
      } catch (err) {
        const failedFiles = (append.attachments ?? [])
          .map((att) => att.file)
          .filter((f): f is File => Boolean(f));
        composerRestoreRef.current?.({
          text,
          files: failedFiles,
          ...(quote ? { quote } : {}),
        });
        toast.error(err instanceof Error ? err.message : '发送消息失败，已恢复输入内容');
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    onCancel: handleCancelTurn,
  });

  async function handleResolveHumanTask(taskId: string, response: Record<string, unknown>) {
    await studioApi.resolveHumanTask(taskId, response);
    toast.success('人工确认已提交');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(liveRunId) }),
      queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
    ]);
  }

  function upsertAndFocusTab(newTab: WorkspaceTab) {
    setTabs((prev) =>
      prev.some((t) => t.id === newTab.id)
        ? prev.map((t) => (t.id === newTab.id ? newTab : t))
        : [...prev, newTab],
    );
    setActiveTabId(newTab.id);
    setPanelOpen(true);
  }

  function handleCloseTab(tabId: string) {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1]?.id ?? 'files');
      }
      return next;
    });
  }

  function handleOpenNodeTab(
    nodeId: string,
    runId?: string,
    label?: string,
    attempt?: number,
    invocationId?: string,
  ) {
    const targetRunId = runId ?? inspectedRunId ?? liveRunId ?? 'current';
    if (targetRunId !== 'current') {
      // 来源定位到历史 Run 时同步切换检视上下文，避免侧栏仍指向最新 Run
      setInspectedRunId(targetRunId);
    }
    if (targetRunId === liveRunId) {
      setSelectedNodeId(nodeId);
    }
    upsertAndFocusTab({
      id: `node:${targetRunId}:${nodeId}:${invocationId ?? attempt ?? 'all'}`,
      attempt,
      invocationId,
      kind: 'node',
      nodeId,
      runId: targetRunId,
      title: label ?? nodeId,
      closable: true,
    });
  }

  function handleFocusNodeFromChat(
    nodeId: string,
    runId: string,
    attempt?: number,
    invocationId?: string,
  ) {
    setInspectedRunId(runId);
    focusExecutionTarget(
      runId,
      invocationId
        ? { kind: 'activity', id: invocationId, nodeId, attempt }
        : { kind: 'node', id: nodeId, attempt },
    );
    const topoTab = buildTopologyTab(runId, undefined, tabsRef.current);
    upsertAndFocusTab(topoTab);
  }

  function handleFocusEdgeFromChat(edgeId: string, runId: string) {
    setInspectedRunId(runId);
    focusExecutionTarget(runId, { kind: 'edge', id: edgeId });
    const topoTab = buildTopologyTab(runId, undefined, tabsRef.current);
    upsertAndFocusTab(topoTab);
  }

  function handleOpenArtifactTab(
    artifact: ArtifactRefDto,
    runId?: string,
    locator?: ContextReferenceLocator,
  ) {
    const targetRunId = runId ?? artifact.runId ?? inspectedRunId ?? liveRunId ?? undefined;
    if (targetRunId) {
      // 打开历史来源产物时同步检视上下文到来源 Run
      setInspectedRunId(targetRunId);
    }
    upsertAndFocusTab({
      id: `artifact:${artifact.artifactId}`,
      kind: 'artifact',
      artifactId: artifact.artifactId,
      ...(targetRunId ? { runId: targetRunId } : {}),
      ...(locator ? { locator } : {}),
      title: artifact.name,
      closable: true,
    });
  }

  const handleDownloadArtifact = useCallback(
    async (artifact: ArtifactRefDto, runId?: string) => {
      const targetRunId = runId || artifact.runId || inspectedRunId || liveRunId;
      if (!targetRunId) {
        toast.error('缺少运行标识，无法下载产物');
        return;
      }
      try {
        const res = await fetch(
          `/api/runs/${encodeURIComponent(targetRunId)}/artifacts/${encodeURIComponent(artifact.artifactId)}/download`,
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: 无法下载产物`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = artifact.name || artifact.artifactId;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
        toast.success(`已下载 ${artifact.name}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '下载产物失败');
      }
    },
    [inspectedRunId, liveRunId],
  );

  function handleOpenAttachmentTab(att: AttachmentRefDto) {
    upsertAndFocusTab({
      id: `attachment:${att.id}`,
      kind: 'attachment',
      attachmentId: att.id,
      title: att.name,
      closable: true,
    });
  }

  const conversationRuns = useMemo<ConversationRunSummary[]>(() => {
    const seen = new Set<string>();
    const list: ConversationRunSummary[] = [];
    for (const msg of messages) {
      if (!msg.runId || seen.has(msg.runId)) continue;
      seen.add(msg.runId);
      const parts = readMessageParts(msg);
      const wfPart = parts.find((p) => p.kind === 'workflow_call');
      const wfName =
        (wfPart && wfPart.kind === 'workflow_call' && wfPart.workflowName) ||
        application.name ||
        '协作流程';
      list.push({ runId: msg.runId, workflowName: wfName, createdAt: msg.createdAt });
    }
    return list;
  }, [application.name, messages]);

  function handleOpenTopology(runId: string, label?: string) {
    setInspectedRunId(runId);
    const summaryTitle = conversationRuns.find((r) => r.runId === runId)?.workflowName;
    const topoTab = buildTopologyTab(runId, label ?? summaryTitle, tabsRef.current);
    upsertAndFocusTab(topoTab);
  }

  const submitConversationMessage = useCallback(
    async (payload: {
      content: string;
      attachmentIds?: string[];
      references?: ContextReference[];
      intent?: MessageIntent;
      confirmed?: boolean;
    }) => {
      const targetConvId = await ensureConversationId(payload.content);
      const res = await studioApi.sendMessage(targetConvId, {
        content: payload.content,
        ...(payload.attachmentIds && payload.attachmentIds.length > 0
          ? { attachmentIds: payload.attachmentIds }
          : {}),
        ...(payload.references && payload.references.length > 0
          ? { references: payload.references }
          : {}),
        ...(payload.intent ? { intent: payload.intent } : {}),
        ...(payload.confirmed ? { confirmed: true } : {}),
        ...(modelOptionsRef.current.modelId ? { modelOptions: modelOptionsRef.current } : {}),
        clientRequestId: createClientRequestId(),
      });
      if (res.run?.runId) {
        const newRunId = res.run.runId;
        setLiveRunId(newRunId);
        const prevTabs = tabsRef.current;
        const topoTab = buildTopologyTab(newRunId, undefined, prevTabs);
        setTabs((prev) => (prev.some((t) => t.id === topoTab.id) ? prev : [...prev, topoTab]));
        const currId = activeTabIdRef.current;
        const currTab = prevTabs.find((t) => t.id === currId);
        const currRunId = currTab && 'runId' in currTab ? currTab.runId : undefined;
        const inspectingOtherRun =
          panelOpenRef.current &&
          Boolean(currRunId && currRunId !== newRunId) &&
          (currId.startsWith('topology:') ||
            currId.startsWith('node:') ||
            currId.startsWith('artifact:'));
        if (!inspectingOtherRun) {
          setInspectedRunId(newRunId);
          setActiveTabId(topoTab.id);
          if (!isNarrowViewportRef.current) {
            setPanelOpen(true);
          }
        }
      }
      upsertSentMessagesCache(targetConvId, res);
      return res;
    },
    [ensureConversationId, upsertSentMessagesCache],
  );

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
    [isMainAgentStreaming, submitConversationMessage],
  );

  const handleRegenerateMessage = useCallback(
    (assistantMessageId: string) => {
      const target = messages.find((m) => m.id === assistantMessageId);
      // 副作用防护：工作流执行消息或任务汇总消息绝不允许走普通重新生成
      if (target?.runId || target?.metadata?.kind === 'wakeup_summary') {
        toast.error('已触发工作流的消息请使用「重新汇总」，避免重复触发审批或业务副作用');
        return;
      }
      const idx = messages.findIndex((m) => m.id === assistantMessageId);
      let prompt = '';
      for (let i = idx - 1; i >= 0; i--) {
        if (messages[i]?.role === 'user' && messages[i]?.content.trim()) {
          prompt = messages[i]!.content;
          break;
        }
      }
      if (!prompt) {
        toast.error('未找到可重新生成的上一条用户消息');
        return;
      }
      void sendPlainMessage(prompt);
    },
    [messages, sendPlainMessage],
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
    [activeConvId, isMainAgentStreaming, queryClient],
  );

  const handleRerunFromMessage = useCallback(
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
        toast.error('未找到可重新执行的原始任务指令');
        return;
      }
      void sendPlainMessage(prompt);
    },
    [messages, sendPlainMessage],
  );

  const handleFeedbackMessage = useCallback(
    async (messageId: string, rating: MessageFeedbackRating) => {
      if (!activeConvId) return;
      try {
        const updated = await studioApi.submitMessageFeedback(activeConvId, messageId, { rating });
        queryClient.setQueryData<{
          conversation: NonNullable<typeof detailQuery.data>['conversation'];
          messages: MessageDto[];
          attachments: AttachmentRefDto[];
        }>(['conversation', activeConvId], (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) => (m.id === updated.id ? updated : m)),
          };
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '提交反馈失败');
      }
    },
    [activeConvId, queryClient],
  );

  const handleSubmitClarification = useCallback(
    (values: Record<string, string>) => {
      const summary = Object.entries(values)
        .map(([k, v]) => (k === 'batchId' ? `批次号为 ${v}，请立即开始核验` : `${k}: ${v}`))
        .join('，');
      void sendPlainMessage(summary);
    },
    [sendPlainMessage],
  );

  const handleLocateMessage = useCallback((messageId: string) => {
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(messageId)
        : messageId.replace(/["\\]/g, '\\$&');
    const el = document.querySelector<HTMLElement>(`[data-message-id="${escaped}"]`);
    if (!el) {
      toast.info('原消息不在当前会话或尚未加载，无法定位');
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (typeof el.animate === 'function') {
      el.animate(
        [
          { outline: '2px solid var(--primary)', outlineOffset: '4px' },
          { outline: '2px solid transparent', outlineOffset: '4px' },
        ],
        { duration: 1600, easing: 'ease-out' },
      );
    }
  }, []);

  const handleQuoteMessage = useCallback(
    (quote: { text: string; messageId: string }) => {
      if (isReadOnlyApp) {
        toast.info('当前应用为只读状态，无法发起新的提问');
        return;
      }
      if (sendingRef.current || isMainAgentStreaming) {
        toast.info('正在生成回复，请稍后再引用');
        return;
      }
      const text = quote.text.trim().slice(0, MAX_QUOTE_EXCERPT_CHARS);
      if (!text || !quote.messageId) return;
      composerQuoteActionRef.current?.setQuote({
        text,
        messageId: quote.messageId,
      });
      requestAnimationFrame(() => {
        document.querySelector<HTMLTextAreaElement>('[data-testid="chat-input"]')?.focus();
      });
    },
    [isMainAgentStreaming, isReadOnlyApp],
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
    [isMainAgentStreaming, isReadOnlyApp, submitConversationMessage],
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
      const reference = citationToContextReference(citation);
      if (!reference) {
        toast.error('来源缺少可校验的资源标识，无法追问');
        return;
      }
      const sourceLabel = citation.nodeLabel ?? citation.label;
      sendingRef.current = true;
      setSending(true);
      // 来源追问统一走只读 explain 意图，携带服务端可校验的 ContextReference，不产生业务副作用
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
    [isMainAgentStreaming, isReadOnlyApp, submitConversationMessage],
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
      // 执行类追问必须经过用户明确确认，不直接发送
      if (followup.intent === 'execute') {
        setPendingExecuteFollowup(followup);
        return;
      }
      composerRestoreRef.current?.({ text: followup.prompt, files: [] });
      requestAnimationFrame(() => {
        document.querySelector<HTMLTextAreaElement>('[data-testid="chat-input"]')?.focus();
      });
    },
    [isMainAgentStreaming, isReadOnlyApp],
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
      ...(followup.references && followup.references.length > 0
        ? { references: followup.references }
        : {}),
    })
      .catch((err) => toast.error(err instanceof Error ? err.message : '执行类追问发送失败'))
      .finally(() => {
        sendingRef.current = false;
        setSending(false);
      });
  }, [isMainAgentStreaming, pendingExecuteFollowup, submitConversationMessage]);

  const messageById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const lastAssistantMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === 'assistant') return messages[i]!.id;
    }
    return null;
  }, [messages]);

  const effectiveConnectionState: ChatConnectionState = useMemo(() => {
    if (convConnectionState === 'error' || stream.connectionState === 'error') return 'error';
    if (convConnectionState === 'reconnecting' || stream.connectionState === 'reconnecting') {
      return 'reconnecting';
    }
    return convConnectionState;
  }, [convConnectionState, stream.connectionState]);

  const handleReconnectAll = useCallback(() => {
    setConvReconnectSeq((s) => s + 1);
    stream.retry();
  }, [stream]);

  const dateDividerByMessageId = useMemo(() => {
    const map = new Map<string, string>();
    const todayKey = new Date().toDateString();
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayKey = yesterdayDate.toDateString();
    let prevDayKey: string | null = null;
    for (const m of messages) {
      const d = new Date(m.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const dayKey = d.toDateString();
      if (dayKey !== prevDayKey) {
        const label =
          dayKey === todayKey
            ? '今天'
            : dayKey === yesterdayKey
              ? '昨天'
              : d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
        map.set(m.id, label);
        prevDayKey = dayKey;
      }
    }
    return map;
  }, [messages]);

  const contextValue = useMemo<ConversationWorkspaceContextValue>(
    () => ({
      applicationName: application.name,
      applicationAvatar: application.avatar ?? null,
      agentCatalog,
      messages,
      messageById,
      lastAssistantMessageId,
      dateDividerByMessageId,
      isBusy: sending || isMainAgentStreaming,
      isReadOnlyApp,
      activeRunId: liveRunId,
      streamDsl: stream.dsl,
      pendingHumanTasks: stream.humanTasks,
      onFocusNode: handleFocusNodeFromChat,
      onInspectNode: handleOpenNodeTab,
      onFocusEdge: handleFocusEdgeFromChat,
      onSelectArtifact: handleOpenArtifactTab,
      onDownloadArtifact: (art, rId) => void handleDownloadArtifact(art, rId),
      onOpenTopology: handleOpenTopology,
      onAskCitation: handleAskCitation,
      onSuggestedFollowup: handleSuggestedFollowup,
      onResolveHumanTask: handleResolveHumanTask,
      onOpenAttachmentTab: handleOpenAttachmentTab,
      onRegenerateMessage: handleRegenerateMessage,
      onResummarizeRun: (runId) => void handleResummarizeRun(runId),
      onRerunFromMessage: handleRerunFromMessage,
      onFeedbackMessage: (msgId, rating) => void handleFeedbackMessage(msgId, rating),
      onSubmitClarification: handleSubmitClarification,
      onLocateMessage: handleLocateMessage,
      onQuoteMessage: handleQuoteMessage,
      onSelectionAction: handleSelectionAction,
      onRefreshConversation: () => {
        if (activeConvId) {
          void queryClient.invalidateQueries({ queryKey: ['conversation', activeConvId] });
        }
      },
    }),
    [
      application.name,
      application.avatar,
      agentCatalog,
      messages,
      messageById,
      lastAssistantMessageId,
      sending,
      isMainAgentStreaming,
      isReadOnlyApp,
      liveRunId,
      stream.dsl,
      stream.humanTasks,
      handleFocusNodeFromChat,
      handleOpenNodeTab,
      handleFocusEdgeFromChat,
      handleOpenArtifactTab,
      handleDownloadArtifact,
      handleOpenTopology,
      handleAskCitation,
      handleSuggestedFollowup,
      handleResolveHumanTask,
      handleOpenAttachmentTab,
      handleRegenerateMessage,
      handleResummarizeRun,
      handleRerunFromMessage,
      handleFeedbackMessage,
      handleSubmitClarification,
      handleLocateMessage,
      handleQuoteMessage,
      handleSelectionAction,
    ],
  );

  const chatPane = (
    <ConversationWorkspaceContext.Provider value={contextValue}>
      <AssistantRuntimeProvider runtime={runtime}>
        <ThreadPrimitive.Root className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-2.5 sm:px-3">
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger />
              <ResourceAvatar
                avatar={application.avatar}
                name={application.name}
                fallbackIcon="layers"
                size="xs"
                data-testid="chat-header-app-avatar"
              />
              <h1 className="truncate text-sm font-semibold text-[var(--foreground)]">
                {application.name}
              </h1>
              {application.status !== 'published' && (
                <StatusBadge status={application.status} className="shrink-0" />
              )}
            </div>
            {/* 单一工作区开关：纯图标 + Tooltip，与左侧 SidebarTrigger 视觉对称 */}
            <div className="flex shrink-0 items-center">
              <IconActionButton
                variant="ghost"
                aria-pressed={panelOpen}
                tooltip={panelOpen ? '收起工作区' : '打开工作区'}
                data-testid="toggle-workspace-btn"
                className={panelOpen ? 'bg-[var(--accent)] text-[var(--foreground)]' : undefined}
                onClick={() => setPanelOpen((prev) => !prev)}
                icon={
                  panelOpen ? (
                    <PanelRightClose className="h-4 w-4" />
                  ) : (
                    <PanelRight className="h-4 w-4" />
                  )
                }
              />
            </div>
          </div>

          <ConnectionStatusBanner
            state={effectiveConnectionState}
            detail={stream.error?.message}
            onReconnect={handleReconnectAll}
          />

          {(() => {
            const isLoadingThread =
              Boolean(activeConvId) &&
              (detailQuery.isLoading || (!detailQuery.isFetched && messages.length === 0));
            const isWelcomeState = !activeConvId
              ? messages.length === 0
              : !isLoadingThread && messages.length === 0;
            const welcomeDesc =
              application.welcomeMessage ||
              application.summary ||
              application.description ||
              '输入您的业务需求或上传任务文件，多智能体团队将协同处理并实时汇报进度。';

            const lastMsg = messages[messages.length - 1];
            const lastStatus =
              lastMsg && typeof lastMsg.metadata?.status === 'string'
                ? lastMsg.metadata.status
                : 'completed';
            const canPredict =
              !isReadOnlyApp &&
              !sending &&
              !isMainAgentStreaming &&
              Boolean(lastMsg && lastMsg.role === 'assistant' && lastStatus === 'completed');
            const activeFollowups = canPredict
              ? sanitizeSuggestedFollowups(lastMsg?.suggestedFollowups)
              : [];
            const predictivePrompt =
              activeFollowups.find((f) => f.intent !== 'execute')?.prompt ?? null;

            return (
              <div
                className={cn(
                  'flex min-h-0 flex-1 flex-col',
                  isWelcomeState ? 'justify-center overflow-y-auto px-3 py-6 sm:px-4' : '',
                )}
              >
                <AnimatePresence mode="wait" initial={false}>
                    {isWelcomeState ? (
                      <motion.div
                        key="chat-welcome-hero"
                        data-testid="chat-welcome-screen"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -12, transition: { duration: 0.16 } }}
                        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                        className="relative mx-auto mb-5 flex w-full max-w-xl flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl px-4 py-6 text-center"
                      >
                        <Spotlight
                          className="from-[var(--primary)]/12 via-[var(--primary)]/4 to-transparent blur-2xl"
                          size={280}
                        />
                        <motion.div
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          className="relative z-10"
                        >
                          <ResourceAvatar
                            avatar={application.avatar}
                            name={application.name}
                            fallbackIcon="layers"
                            size="xl"
                            data-testid="chat-welcome-avatar"
                          />
                        </motion.div>
                        <div className="relative z-10 space-y-1.5">
                          <TextEffect
                            per={application.name.length > 10 ? 'line' : 'word'}
                            preset="fade-in-blur"
                            as="h2"
                            className="text-lg font-semibold text-[var(--foreground)]"
                          >
                            {application.name}
                          </TextEffect>
                          <TextRoll className="text-[11px] font-medium text-[var(--primary)]">
                            多智能体协作已就绪
                          </TextRoll>
                          <TextEffect
                            per="line"
                            preset="fade-in-blur"
                            delay={0.08}
                            as="p"
                            className="text-xs leading-relaxed text-[var(--muted-foreground)] sm:text-sm"
                          >
                            {welcomeDesc}
                          </TextEffect>
                        </div>
                        {!isReadOnlyApp && configuredSuggestions.length > 0 && (
                          <div className="relative z-10 grid w-full grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                            <AnimatedBackground
                              enableHover
                              className="rounded-xl bg-[var(--accent)]/60"
                              transition={{ type: 'spring', bounce: 0.2, duration: 0.3 }}
                            >
                              {configuredSuggestions.map((prompt) => (
                                <button
                                  key={prompt}
                                  data-id={prompt}
                                  type="button"
                                  disabled={sending || isMainAgentStreaming}
                                  onClick={() => void sendPlainMessage(prompt)}
                                  className="flex w-full items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)]/90 px-3 py-2.5 text-left text-xs leading-snug text-[var(--foreground)] transition-colors hover:border-[var(--primary)]/50 disabled:opacity-50"
                                >
                                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                                  <span className="line-clamp-2">{prompt}</span>
                                </button>
                              ))}
                            </AnimatedBackground>
                          </div>
                        )}
                      </motion.div>
                    ) : (
                      <div key="chat-thread-area" className="relative min-h-0 flex-1">
                        <ThreadPrimitive.Viewport className="h-full overflow-y-auto px-3 py-3 pb-6 sm:px-4 sm:py-4 sm:pb-8">
                          <div className="mx-auto flex w-full max-w-3xl flex-col space-y-4 sm:space-y-5">
                            {isLoadingThread ? (
                              <div
                                data-testid="chat-thread-skeleton"
                                className="space-y-6 py-4"
                                aria-label="正在加载会话内容"
                              >
                                <div className="flex justify-end">
                                  <Skeleton className="h-10 w-64 rounded-2xl" />
                                </div>
                                <div className="space-y-3">
                                  <div className="flex items-center gap-2">
                                    <Skeleton className="h-6 w-6 rounded-md" />
                                    <Skeleton className="h-4 w-36" />
                                  </div>
                                  <Skeleton className="h-4 w-11/12" />
                                  <Skeleton className="h-11 w-full rounded-xl" />
                                  <Skeleton className="h-32 w-full rounded-xl" />
                                </div>
                              </div>
                            ) : (
                              <div className="chat-stage-enter space-y-4 sm:space-y-5">
                                <ThreadPrimitive.Messages
                                  components={{
                                    UserMessage: UserMessageRow,
                                    AssistantMessage: AssistantMessageRow,
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        </ThreadPrimitive.Viewport>

                        <ProgressiveBlur
                          className="pointer-events-none absolute bottom-0 left-0 z-10 h-10 w-full"
                          direction="bottom"
                          blurIntensity={0.6}
                        />

                        <ThreadPrimitive.ScrollToBottom asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label="回到底部"
                            className="absolute right-4 bottom-3 z-20 h-8 w-8 rounded-full bg-[var(--card)]/95 shadow-md backdrop-blur-xs disabled:hidden"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </Button>
                        </ThreadPrimitive.ScrollToBottom>
                      </div>
                    )}
                  </AnimatePresence>

                  <MessageSelectionToolbar />

                  <div
                    className={cn(
                      'w-full shrink-0',
                      isWelcomeState ? 'mx-auto max-w-2xl' : 'mx-auto max-w-3xl',
                    )}
                  >
                    <ComposerDock
                      applicationId={application.id}
                      activeConvId={activeConvId}
                      readOnlyNotice={readOnlyNotice}
                      showSuggestions={false}
                      suggestions={configuredSuggestions}
                      predictiveSuggestion={predictivePrompt}
                      models={availableModels}
                      modelOptions={modelOptions}
                      onModelOptionsChange={handleModelOptionsChange}
                      sending={sending}
                      isMainAgentStreaming={isMainAgentStreaming}
                      isRunActive={isRunActive}
                      activeRunId={liveRunId}
                      cancelling={cancelling}
                      isCancellingState={liveSnapshot?.status === 'cancelling'}
                      onCancelWorkflowRun={() => void handleCancelRun()}
                      onRegisterRestoreDraft={registerRestoreDraft}
                      onRegisterQuoteAction={registerQuoteAction}
                    />
                  </div>
                </div>
            );
          })()}
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </ConversationWorkspaceContext.Provider>
  );

  const sideWorkspace = (
    <Suspense
      fallback={
        <aside className="flex h-full min-h-0 flex-col border-l border-[var(--border)] bg-[var(--card)]">
          <div className="flex h-11 items-center gap-2 border-b border-[var(--border)] px-3">
            <Skeleton className="h-6 w-20 rounded-md" />
            <Skeleton className="h-6 w-24 rounded-md" />
          </div>
          <div className="flex flex-1 flex-col gap-3 p-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </aside>
      }
    >
      <TabbedSideWorkspace
        conversationId={activeConvId}
        runId={inspectedRunId}
        liveRunId={liveRunId}
        dsl={stream.dsl}
        connectionState={stream.connectionState}
        streamError={stream.error}
        onRetryStream={stream.retry}
        attachments={conversationAttachments}
        conversationRuns={conversationRuns}
        tabs={tabs}
        activeTabId={activeTabId}
        maximized={maximized}
        isFullscreenMobile={isNarrowViewport}
        onSelectTab={setActiveTabId}
        onCloseTab={handleCloseTab}
        onOpenNodeTab={(nodeId, label) =>
          handleOpenNodeTab(nodeId, inspectedRunId ?? undefined, label)
        }
        onOpenArtifactTab={(art) => handleOpenArtifactTab(art)}
        onOpenAttachmentTab={handleOpenAttachmentTab}
        onOpenTopologyTab={(targetRunId, title) => handleOpenTopology(targetRunId, title)}
        onToggleMaximize={() => setMaximized((m) => !m)}
        onClose={() => {
          setMaximized(false);
          setPanelOpen(false);
        }}
      />
    </Suspense>
  );

  const sideOverlayVisible = panelOpen && (maximized || isNarrowViewport);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const overlayReturnFocusRef = useRef<HTMLElement | null>(null);

  // 覆盖层展示时把 Chat 面板设为 inert 并转移焦点，关闭后恢复原焦点，避免键盘/读屏操作被遮挡区域；Esc 关闭覆盖层或停止生成。
  useEffect(() => {
    if (sideOverlayVisible) {
      overlayReturnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      overlayRef.current?.focus();
    } else if (overlayReturnFocusRef.current) {
      if (overlayReturnFocusRef.current.isConnected) overlayReturnFocusRef.current.focus();
      overlayReturnFocusRef.current = null;
    }
  }, [sideOverlayVisible]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (maximized) {
        e.preventDefault();
        setMaximized(false);
      } else if (isMainAgentStreaming) {
        e.preventDefault();
        void handleCancelTurn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [maximized, isMainAgentStreaming, handleCancelTurn]);

  const startPanelResize = useCallback((startEvent: React.PointerEvent<HTMLDivElement>) => {
    if (!workspaceRowRef.current) return;
    startEvent.preventDefault();
    setIsDraggingPanel(true);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const rect = workspaceRowRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const rawPct = ((rect.right - moveEvent.clientX) / rect.width) * 100;
      const clamped = Math.min(68, Math.max(28, rawPct));
      setPanelWidthPct(clamped);
    };

    const onPointerUp = () => {
      setIsDraggingPanel(false);
      window.localStorage.setItem(
        PANEL_WIDTH_STORAGE_KEY,
        String(Math.round(panelWidthPctRef.current)),
      );
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }, []);

  return (
    <div
      ref={workspaceRowRef}
      className="relative flex min-h-0 flex-1 overflow-hidden bg-[var(--background)]"
    >
      {/* 单一弹性主容器：Chat 面板与侧边工作区通过同一容器同步伸缩，最大化/收起不卸载 sideWorkspace */}
      <div
        className={cn(
          'flex h-full min-h-0 min-w-0 flex-col overflow-hidden',
          sideOverlayVisible
            ? 'pointer-events-none w-0 flex-none opacity-0'
            : 'flex-1',
          !isDraggingPanel &&
            'transition-[flex-grow,width,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]',
        )}
        inert={sideOverlayVisible || undefined}
        aria-hidden={sideOverlayVisible || undefined}
      >
        {chatPane}
      </div>

      {panelOpen && !maximized && !isNarrowViewport && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整工作区宽度"
          onPointerDown={startPanelResize}
          className="relative z-10 flex w-px shrink-0 cursor-col-resize items-center justify-center bg-[var(--border)] transition-colors hover:bg-[var(--primary)]/50"
        >
          <div className="z-10 flex h-6 w-3 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--card)]">
            <GripVertical className="h-3 w-3 text-[var(--muted-foreground)]" />
          </div>
        </div>
      )}

      <div
        ref={overlayRef}
        role={sideOverlayVisible ? 'region' : undefined}
        aria-label={sideOverlayVisible ? '侧边工作区' : undefined}
        tabIndex={sideOverlayVisible ? -1 : undefined}
        style={
          isNarrowViewport
            ? undefined
            : {
                width: !panelOpen ? '0%' : sideOverlayVisible ? '100%' : `${panelWidthPct}%`,
              }
        }
        inert={!panelOpen || undefined}
        aria-hidden={!panelOpen || undefined}
        className={cn(
          'flex min-h-0 shrink-0 flex-col overflow-hidden outline-none',
          isNarrowViewport
            ? panelOpen
              ? 'fixed inset-0 z-40 h-dvh w-full bg-[var(--card)] pt-safe pb-safe'
              : 'pointer-events-none invisible fixed inset-0 z-40 h-dvh w-full opacity-0'
            : 'relative h-full',
          !panelOpen && !isNarrowViewport && 'pointer-events-none invisible opacity-0',
          !isDraggingPanel &&
            'transition-[width,opacity,visibility] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]',
        )}
      >
        {hasOpenedPanel ? sideWorkspace : null}
      </div>

      <Dialog
        open={Boolean(pendingExecuteFollowup)}
        onOpenChange={(open) => {
          if (!open) setPendingExecuteFollowup(null);
        }}
      >
        <DialogContent className="max-w-md">
          <div data-testid="execute-followup-dialog" className="space-y-3">
            <DialogHeader>
              <DialogTitle>确认执行该推荐追问？</DialogTitle>
              <DialogDescription>
                该追问可能启动新的业务流程并产生业务副作用，只有在你明确确认后才会发送。
              </DialogDescription>
            </DialogHeader>
            {pendingExecuteFollowup && (
              <div className="space-y-3 text-xs">
                <div className="rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-2.5 text-[var(--foreground)]">
                  {pendingExecuteFollowup.prompt}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="cancel-execute-followup-btn"
                    onClick={() => setPendingExecuteFollowup(null)}
                  >
                    取消
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="confirm-execute-followup-btn"
                    onClick={handleConfirmExecuteFollowup}
                  >
                    确认发送
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
