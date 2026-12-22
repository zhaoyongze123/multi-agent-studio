import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  ArtifactRefDto,
  AttachmentRefDto,
  ContextReferenceLocator,
  MessageDto,
} from '@studio/contracts';
import {
  FIXED_WORKSPACE_TABS,
  PANEL_WIDTH_STORAGE_KEY,
  readMessageParts,
  readSavedPanelPercent,
} from '@/features/conversation/conversation-helpers';
import type { WorkspaceTab } from '@/features/conversation/TabbedSideWorkspace';
import type { ConversationRunSummary } from '@/features/conversation/workspace-panels';
import { runSnapshotQueryKey, useRunStream } from '@/hooks/useRunStream';
import { studioApi } from '@/lib/api';
import { useCanvasWorkspace } from '@/stores/runtime-store';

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

export function useRunWorkspace(params: {
  activeConvId: string | null;
  applicationName: string;
  messages: MessageDto[];
  isNarrowViewport: boolean;
  registerWorkflowListener: (fn: (info: { runId: string; workflowName?: string }) => void) => () => void;
}) {
  const { activeConvId, applicationName, messages, isNarrowViewport, registerWorkflowListener } =
    params;
  const queryClient = useQueryClient();

  const [liveRunId, setLiveRunId] = useState<string | null>(null);
  const [inspectedRunId, setInspectedRunId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [tabs, setTabs] = useState<WorkspaceTab[]>(FIXED_WORKSPACE_TABS);
  const [activeTabId, setActiveTabId] = useState<string>('files');
  const [panelWidthPct, setPanelWidthPct] = useState<number>(readSavedPanelPercent);
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const [hasOpenedPanel, setHasOpenedPanel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const workspaceRowRef = useRef<HTMLDivElement | null>(null);
  const panelWidthPctRef = useRef(panelWidthPct);
  panelWidthPctRef.current = panelWidthPct;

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

  useEffect(() => {
    if (panelOpen) {
      setHasOpenedPanel(true);
    }
  }, [panelOpen]);

  useEffect(() => {
    setTabs(FIXED_WORKSPACE_TABS);
    setActiveTabId('files');
    setSelectedNodeId(null);
    if (!activeConvId) {
      setLiveRunId(null);
      setInspectedRunId(null);
    }
  }, [activeConvId, setSelectedNodeId]);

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

  const registerWorkflowTopology = useCallback((runId: string, wfName?: string) => {
    setLiveRunId(runId);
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
    }
  }, []);

  useEffect(() => {
    return registerWorkflowListener(({ runId, workflowName }) => {
      registerWorkflowTopology(runId, workflowName);
    });
  }, [registerWorkflowListener, registerWorkflowTopology]);

  const upsertAndFocusTab = useCallback((newTab: WorkspaceTab) => {
    setTabs((prev) =>
      prev.some((t) => t.id === newTab.id)
        ? prev.map((t) => (t.id === newTab.id ? newTab : t))
        : [...prev, newTab],
    );
    setActiveTabId(newTab.id);
    setPanelOpen(true);
  }, []);

  const handleCloseTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          setActiveTabId(next[next.length - 1]?.id ?? 'files');
        }
        return next;
      });
    },
    [activeTabId],
  );

  const handleOpenNodeTab = useCallback(
    (
      nodeId: string,
      runId?: string,
      label?: string,
      attempt?: number,
      invocationId?: string,
    ) => {
      const targetRunId = runId ?? inspectedRunId ?? liveRunId ?? 'current';
      if (targetRunId !== 'current') {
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
    },
    [inspectedRunId, liveRunId, setSelectedNodeId, upsertAndFocusTab],
  );

  const handleFocusNodeFromChat = useCallback(
    (nodeId: string, runId: string, attempt?: number, invocationId?: string) => {
      setInspectedRunId(runId);
      focusExecutionTarget(
        runId,
        invocationId
          ? { kind: 'activity', id: invocationId, nodeId, attempt }
          : { kind: 'node', id: nodeId, attempt },
      );
      const topoTab = buildTopologyTab(runId, undefined, tabsRef.current);
      upsertAndFocusTab(topoTab);
    },
    [focusExecutionTarget, upsertAndFocusTab],
  );

  const handleFocusEdgeFromChat = useCallback(
    (edgeId: string, runId: string) => {
      setInspectedRunId(runId);
      focusExecutionTarget(runId, { kind: 'edge', id: edgeId });
      const topoTab = buildTopologyTab(runId, undefined, tabsRef.current);
      upsertAndFocusTab(topoTab);
    },
    [focusExecutionTarget, upsertAndFocusTab],
  );

  const handleOpenArtifactTab = useCallback(
    (artifact: ArtifactRefDto, runId?: string, locator?: ContextReferenceLocator) => {
      const targetRunId = runId ?? artifact.runId ?? inspectedRunId ?? liveRunId ?? undefined;
      if (targetRunId) {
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
    },
    [inspectedRunId, liveRunId, upsertAndFocusTab],
  );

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
        const a = document.createElement('a');
        a.href = url;
        a.download = artifact.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '下载产物失败');
      }
    },
    [inspectedRunId, liveRunId],
  );

  const handleOpenTopology = useCallback(
    (targetRunId: string, title?: string) => {
      setInspectedRunId(targetRunId);
      const topoTab = buildTopologyTab(targetRunId, title, tabsRef.current);
      upsertAndFocusTab(topoTab);
    },
    [upsertAndFocusTab],
  );

  const handleOpenAttachmentTab = useCallback(
    (attachment: AttachmentRefDto) => {
      upsertAndFocusTab({
        id: `attachment:${attachment.id}`,
        kind: 'attachment',
        attachmentId: attachment.id,
        title: attachment.name,
        closable: true,
      });
    },
    [upsertAndFocusTab],
  );

  const handleResolveHumanTask = useCallback(
    async (taskId: string, response: Record<string, unknown>) => {
      await studioApi.resolveHumanTask(taskId, response);
      toast.success('人工确认已提交');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(liveRunId) }),
        queryClient.invalidateQueries({ queryKey: ['human-tasks'] }),
      ]);
    },
    [liveRunId, queryClient],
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
        applicationName ||
        '协作流程';
      list.push({ runId: msg.runId, workflowName: wfName, createdAt: msg.createdAt });
    }
    return list;
  }, [applicationName, messages]);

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

  const sideOverlayVisible = panelOpen && (maximized || isNarrowViewport);

  return {
    liveRunId,
    inspectedRunId,
    stream,
    liveSnapshot,
    isRunActive,
    cancelling,
    panelOpen,
    setPanelOpen,
    maximized,
    setMaximized,
    tabs,
    activeTabId,
    setActiveTabId,
    panelWidthPct,
    isDraggingPanel,
    hasOpenedPanel,
    workspaceRowRef,
    sideOverlayVisible,
    conversationRuns,
    handleCloseTab,
    handleOpenNodeTab,
    handleFocusNodeFromChat,
    handleFocusEdgeFromChat,
    handleOpenArtifactTab,
    handleDownloadArtifact,
    handleOpenTopology,
    handleOpenAttachmentTab,
    handleResolveHumanTask,
    handleCancelRun,
    startPanelResize,
  };
}
