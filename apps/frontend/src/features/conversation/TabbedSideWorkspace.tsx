import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bot,
  ChevronDown,
  Download,
  FileText,
  GitBranch,
  Maximize2,
  Minimize2,
  Paperclip,
  Plus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ArtifactRefDto,
  AttachmentRefDto,
  ContextReferenceLocator,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { IconActionButton } from '@/components/composite/IconActionButton';
import { AnimatedGroup } from '@/components/ui/upstream/motion-primitives/animated-group';
import { ScrollProgress } from '@/components/ui/upstream/motion-primitives/scroll-progress';
import { TransitionPanel } from '@/components/ui/upstream/motion-primitives/transition-panel';
import { AnimatedTabTrigger } from '@/components/patterns';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList } from '@/components/ui/tabs';
import { ArtifactViewer } from '@/components/workflow/ArtifactViewer';
import { ExecutionInspector } from '@/components/workflow/ExecutionInspector';
import { FilePreviewRenderer } from '@/components/workflow/FilePreviewRenderer';
import {
  runSnapshotQueryKey,
  useRunData,
  type RunSnapshotQueryData,
  type StreamConnectionState,
} from '@/hooks/useRunStream';
import { studioApi } from '@/lib/api';
import { MOTION_STAGGER, MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { useCanvasWorkspace } from '@/stores/runtime-store';
import {
  CORE_WORKSPACE_PANELS,
  renderCorePanelIcon,
  RunRecordsPanel,
  TaskOverviewPanel,
  type ConversationRunSummary,
  type CoreWorkspacePanelId,
} from './workspace-panels';

const WorkflowCanvas = lazy(() =>
  import('@/components/graph/WorkflowCanvas').then((m) => ({ default: m.WorkflowCanvas })),
);

export type WorkspaceTab =
  | { id: 'files'; kind: 'files'; title: string; closable: false }
  | { id: 'runs'; kind: 'runs'; title: string; closable: false }
  | { id: 'overview'; kind: 'overview'; title: string; closable: true }
  | { id: string; kind: 'topology'; runId: string; title: string; closable: true }
  | {
      id: string;
      kind: 'node';
      nodeId: string;
      runId: string;
      attempt?: number;
      invocationId?: string;
      title: string;
      closable: true;
    }
  | {
      id: string;
      kind: 'artifact';
      artifactId: string;
      runId?: string;
      locator?: ContextReferenceLocator;
      title: string;
      closable: true;
    }
  | {
      id: string;
      kind: 'attachment';
      attachmentId: string;
      title: string;
      closable: true;
    };

export const FIXED_WORKSPACE_TABS: WorkspaceTab[] = [
  { id: 'files', kind: 'files', title: '产物与附件', closable: false },
  { id: 'runs', kind: 'runs', title: '执行记录', closable: false },
];

export interface TabbedSideWorkspaceProps {
  conversationId: string | null;
  runId: string | null;
  liveRunId?: string | null;
  dsl: WorkflowDSL | null;
  connectionState: StreamConnectionState;
  streamError: Error | null;
  onRetryStream: () => void;
  attachments: AttachmentRefDto[];
  conversationRuns?: ConversationRunSummary[];
  tabs: WorkspaceTab[];
  activeTabId: string;
  maximized: boolean;
  isFullscreenMobile?: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onOpenNodeTab: (nodeId: string, label?: string) => void;
  onOpenArtifactTab: (artifact: ArtifactRefDto) => void;
  onOpenAttachmentTab: (attachment: AttachmentRefDto) => void;
  onOpenTopologyTab?: (runId: string, title?: string) => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

function AttachmentPreviewPane({
  conversationId,
  attachmentId,
  typographyVariant = 'side-doc',
}: {
  conversationId: string;
  attachmentId: string;
  typographyVariant?: 'side-doc' | 'fullscreen-doc';
}) {
  const attQuery = useQuery({
    queryKey: ['attachment', conversationId, attachmentId],
    queryFn: () => studioApi.getAttachment(conversationId, attachmentId),
  });

  if (attQuery.isLoading) {
    return <div className="p-4 text-xs text-[var(--muted-foreground)]">正在加载附件预览...</div>;
  }

  if (attQuery.isError || !attQuery.data) {
    return (
      <div className="p-4">
        <ErrorState
          title="附件加载失败"
          error={attQuery.error}
          onRetry={() => void attQuery.refetch()}
        />
      </div>
    );
  }

  const att = attQuery.data;
  const binaryUrl = studioApi.getAttachmentDownloadUrl(conversationId, att.id);

  async function handleDownload() {
    try {
      const blob = await studioApi.downloadAttachmentBlob(conversationId, att.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.name;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      const blob = new Blob([att.contentText], { type: att.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.name;
      a.click();
      URL.revokeObjectURL(url);
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-[var(--foreground)]">{att.name}</div>
          <div className="text-[11px] text-[var(--muted-foreground)]">
            {att.mimeType} · {att.sizeBytes} bytes
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void handleDownload()}
          className="h-7 gap-1 text-xs"
        >
          <Download className="h-3.5 w-3.5" />
          下载
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <FilePreviewRenderer
          name={att.name}
          mimeType={att.mimeType}
          contentText={att.contentText}
          binaryUrl={binaryUrl}
          hideHeader
          typographyVariant={typographyVariant}
        />
      </div>
    </div>
  );
}

/**
 * 侧边多标签工作区：
 * - 统一通过 useRunData(runId) 按 runId 隔离读取实时/历史快照（无全局 mode 污染、无 snapshotOverride、无冗余 human-tasks 轮询）
 */
function TopologyTabPane({
  tab,
  isActive,
  liveRunId,
  liveDsl,
  streamError,
  onRetryStream,
  onOpenNodeTab,
}: {
  tab: Extract<WorkspaceTab, { kind: 'topology' }>;
  isActive: boolean;
  liveRunId?: string | null;
  liveDsl: WorkflowDSL | null;
  streamError: Error | null;
  onRetryStream: () => void;
  onOpenNodeTab: (nodeId: string, label?: string) => void;
}) {
  const focusExecutionTarget = useCanvasWorkspace((s) => s.focusExecutionTarget);
  const tabRunId = tab.runId;
  const isHistoricalTab = Boolean(tabRunId && tabRunId !== (liveRunId ?? null));
  const tabRun = useRunData(tabRunId, { live: !isHistoricalTab });
  const topologySnapshot = tabRun.snapshot;
  const topologyDsl = tabRun.dsl ?? (!isHistoricalTab ? liveDsl : null);
  const topologyIsTerminal =
    topologySnapshot?.status === 'completed' ||
    topologySnapshot?.status === 'failed' ||
    topologySnapshot?.status === 'cancelled';
  const topologyCanvasMode = isHistoricalTab || topologyIsTerminal ? 'replay' : 'live';

  return (
    <div
      aria-hidden={!isActive || undefined}
      className={cn(
        'absolute inset-0 h-full w-full',
        !isActive && 'pointer-events-none invisible opacity-0',
      )}
    >
      {!tabRunId ? (
        <div className="flex h-full items-center justify-center p-4">
          <EmptyState
            title="暂无执行记录"
            description="发送任务消息后，可在此查看多智能体执行拓扑并点击节点下钻详情。"
          />
        </div>
      ) : !isHistoricalTab && streamError ? (
        <div className="p-4">
          <ErrorState title="执行流加载失败" error={streamError} onRetry={onRetryStream} />
        </div>
      ) : isHistoricalTab && tabRun.isError ? (
        <div className="p-4">
          <ErrorState
            title="历史执行拓扑加载失败"
            error={tabRun.error}
            onRetry={tabRun.retry}
          />
        </div>
      ) : !topologyDsl ? (
        <div
          className="flex h-full flex-col items-center justify-center gap-4 p-6"
          aria-label="正在加载执行拓扑"
        >
          <Skeleton className="h-16 w-48 rounded-xl" />
          <Skeleton className="h-5 w-0.5" />
          <Skeleton className="h-16 w-48 rounded-xl" />
          <Skeleton className="h-5 w-0.5" />
          <Skeleton className="h-16 w-48 rounded-xl" />
        </div>
      ) : (
        <Suspense
          fallback={
            <div
              className="flex h-full flex-col items-center justify-center gap-4 p-6"
              aria-label="正在加载执行拓扑画布"
            >
              <Skeleton className="h-16 w-48 rounded-xl" />
              <Skeleton className="h-5 w-0.5" />
              <Skeleton className="h-16 w-48 rounded-xl" />
              <Skeleton className="h-5 w-0.5" />
              <Skeleton className="h-16 w-48 rounded-xl" />
            </div>
          }
        >
          <WorkflowCanvas
            dsl={topologyDsl}
            snapshot={topologySnapshot}
            mode={topologyCanvasMode}
            compact
            onNodeSelect={(nodeId) => {
              if (tabRunId) {
                focusExecutionTarget(tabRunId, { kind: 'node', id: nodeId });
              }
            }}
            onNodeDoubleClick={(nodeId) => {
              const label = topologyDsl.nodes.find((n) => n.id === nodeId)?.label ?? nodeId;
              onOpenNodeTab(nodeId, label);
            }}
            onEdgeSelect={(edgeId) => {
              if (tabRunId) {
                focusExecutionTarget(tabRunId, { kind: 'edge', id: edgeId });
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export function TabbedSideWorkspace({
  conversationId,
  runId,
  liveRunId,
  dsl,
  connectionState,
  streamError,
  onRetryStream,
  attachments,
  conversationRuns = [],
  tabs,
  activeTabId,
  maximized,
  isFullscreenMobile = false,
  onSelectTab,
  onCloseTab,
  onOpenNodeTab,
  onOpenArtifactTab,
  onOpenAttachmentTab,
  onOpenTopologyTab,
  onToggleMaximize,
  onClose,
}: TabbedSideWorkspaceProps) {
  const artifactScrollRef = useRef<HTMLDivElement | null>(null);
  const queryClient = useQueryClient();

  const isHistoricalTopology = Boolean(runId && runId !== (liveRunId ?? null));
  const topologyRun = useRunData(runId, { live: !isHistoricalTopology });

  const baseSnapshot = topologyRun.snapshot;
  const baseDsl = topologyRun.dsl ?? (!isHistoricalTopology ? dsl : null);

  const [extraCorePanels, setExtraCorePanels] = useState<CoreWorkspacePanelId[]>([]);
  const [localActiveCoreId, setLocalActiveCoreId] = useState<CoreWorkspacePanelId | null>(null);

  useEffect(() => {
    setLocalActiveCoreId(null);
  }, [activeTabId, conversationId]);

  const mergedTabs = useMemo<WorkspaceTab[]>(() => {
    const existingIds = new Set(tabs.map((t) => t.id));
    const extras: WorkspaceTab[] = extraCorePanels
      .filter((id) => !existingIds.has(id) && (id === 'overview' || id === 'runs'))
      .map((id) => {
        const desc = CORE_WORKSPACE_PANELS.find((p) => p.id === id);
        return {
          id,
          kind: id,
          title: desc?.title ?? id,
          closable: true,
        } as WorkspaceTab;
      });
    return [...tabs, ...extras];
  }, [extraCorePanels, tabs]);

  const effectiveActiveId = localActiveCoreId ?? activeTabId;
  const activeTab = mergedTabs.find((t) => t.id === effectiveActiveId) ?? mergedTabs[0]!;

  function handleSelectTab(nextId: string) {
    if (
      (nextId === 'overview' || nextId === 'runs') &&
      extraCorePanels.includes(nextId) &&
      !tabs.some((t) => t.id === nextId)
    ) {
      setLocalActiveCoreId(nextId);
      return;
    }
    setLocalActiveCoreId(null);
    onSelectTab(nextId);
  }

  function handleOpenCorePanel(panelId: CoreWorkspacePanelId) {
    if (tabs.some((t) => t.id === panelId)) {
      setLocalActiveCoreId(null);
      onSelectTab(panelId);
      return;
    }
    if (panelId === 'overview' || panelId === 'runs') {
      setExtraCorePanels((prev) => (prev.includes(panelId) ? prev : [...prev, panelId]));
      setLocalActiveCoreId(panelId);
    }
  }

  function handleCloseTab(tabId: string) {
    if (tabId === 'overview' || tabId === 'runs') {
      setExtraCorePanels((prev) => prev.filter((id) => id !== tabId));
      if (localActiveCoreId === tabId) {
        setLocalActiveCoreId(null);
      }
      if (tabs.some((t) => t.id === tabId)) {
        onCloseTab(tabId);
      }
      return;
    }
    onCloseTab(tabId);
  }
  const tabRunId =
    activeTab.kind === 'topology'
      ? activeTab.runId
      : activeTab.kind === 'node' || activeTab.kind === 'artifact'
        ? (activeTab.runId ?? runId)
        : null;
  const isHistoricalTab = Boolean(tabRunId && tabRunId !== (liveRunId ?? null));
  const tabRun = useRunData(tabRunId, { live: !isHistoricalTab });

  const inspectedSnapshot = tabRun.snapshot;
  const inspectedDsl = tabRun.dsl ?? (!isHistoricalTab ? dsl : null);
  const inspectedHumanTasks = tabRun.humanTasks;
  const runArtifacts = baseSnapshot?.artifacts ?? [];
  const inspectedArtifacts = inspectedSnapshot?.artifacts ?? [];

  async function handleResolveHumanTask(taskId: string, response: Record<string, unknown>) {
    await studioApi.resolveHumanTask(taskId, response);
    toast.success('人工确认已提交，流程已恢复');
    await queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['run-snapshot', tabRunId] });
  }

  async function handleSaveArtifactNewVersion(art: ArtifactRefDto, contentText: string) {
    const res = await studioApi.updateRunArtifact(art.runId, art.artifactId, contentText);
    queryClient.setQueryData<RunSnapshotQueryData>(
      runSnapshotQueryKey(art.runId),
      (old) => (old ? { ...old, snapshot: res.snapshot } : old),
    );
    await queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(art.runId) });
    toast.success(`已保存为新版本 v${res.artifact.version}`);
    return res.artifact;
  }

  return (
    <aside
      data-testid="execution-side-panel"
      data-mobile-fullscreen={isFullscreenMobile ? 'true' : 'false'}
      className={cn(
        'flex h-full min-h-0 flex-1 flex-col bg-[var(--card)]',
        !isFullscreenMobile && 'border-l border-[var(--border)]',
      )}
    >
      {/* 顶部标签栏与工作区控制 */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-2 py-1.5">
        {isFullscreenMobile && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="mobile-workspace-back-btn"
            onClick={onClose}
            className="h-9 shrink-0 gap-1 px-2 text-xs font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            返回
          </Button>
        )}
        <Tabs value={activeTab.id} onValueChange={handleSelectTab} className="min-w-0 flex-1">
          <TabsList
            aria-label="工作区标签页"
            className="flex h-auto w-full justify-start gap-1 overflow-x-auto bg-transparent p-0"
          >
            {mergedTabs.map((tab) => (
              <div
                key={tab.id}
                className={cn(
                  'group flex shrink-0 items-center gap-0.5 rounded-md border text-xs transition-colors',
                  tab.id === activeTab.id
                    ? 'border-[var(--primary)]/40 bg-[var(--accent)] font-medium text-[var(--foreground)]'
                    : 'border-transparent text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]',
                )}
              >
                <AnimatedTabTrigger
                  value={tab.id}
                  active={tab.id === activeTab.id}
                  layoutGroupId="workspace-tabs-bg"
                  data-testid={`workspace-tab-${tab.id}`}
                  className="flex h-7 items-center gap-1.5 px-2 py-1 text-xs"
                >
                  {tab.kind === 'topology' && <GitBranch className="h-3.5 w-3.5" />}
                  {(tab.kind === 'files' ||
                    tab.kind === 'overview' ||
                    tab.kind === 'runs') &&
                    renderCorePanelIcon(tab.kind)}
                  {tab.kind === 'node' && <Bot className="h-3.5 w-3.5" />}
                  {tab.kind === 'artifact' && <FileText className="h-3.5 w-3.5" />}
                  {tab.kind === 'attachment' && <Paperclip className="h-3.5 w-3.5" />}
                  <span className="max-w-[120px] truncate">{tab.title}</span>
                </AnimatedTabTrigger>
                {tab.closable && (
                  <button
                    type="button"
                    aria-label={`关闭 ${tab.title}`}
                    data-testid={`close-tab-${tab.id}`}
                    onClick={() => handleCloseTab(tab.id)}
                    className="mr-1 rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--background)] hover:text-[var(--foreground)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex shrink-0 items-center gap-1">
          {mergedTabs.length > 4 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="切换工作区标签"
                  className="interactive-surface inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuLabel>已打开视图 ({mergedTabs.length})</DropdownMenuLabel>
                {mergedTabs.map((t) => (
                  <DropdownMenuItem key={t.id} onSelect={() => handleSelectTab(t.id)}>
                    <span className="truncate">{t.title}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                data-testid="workspace-add-panel-btn"
                aria-label="打开工作区视图"
                title="打开工作区视图"
                className="interactive-surface inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>工作区视图</DropdownMenuLabel>
              {CORE_WORKSPACE_PANELS.map((panel) => (
                <DropdownMenuItem
                  key={panel.id}
                  onSelect={() => handleOpenCorePanel(panel.id)}
                  className="items-start py-2"
                >
                  <span className="mt-0.5 shrink-0 text-[var(--muted-foreground)]">
                    {renderCorePanelIcon(panel.id)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <div className="font-medium text-[var(--foreground)]">{panel.title}</div>
                    <div className="truncate text-[10px] text-[var(--muted-foreground)]">
                      {panel.description}
                    </div>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {tabRunId && inspectedSnapshot && <StatusBadge status={inspectedSnapshot.status} />}
          {tabRunId && !isHistoricalTab && connectionState === 'reconnecting' && (
            <span className="text-[11px] text-[var(--muted-foreground)]">重连中...</span>
          )}
          {!isFullscreenMobile && (
            <IconActionButton
              data-testid="workspace-maximize-btn"
              onClick={onToggleMaximize}
              tooltip={maximized ? '还原工作区' : '最大化工作区'}
              icon={
                maximized ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )
              }
            />
          )}
          {!isFullscreenMobile && (
            <IconActionButton
              data-testid="workspace-close-btn"
              onClick={onClose}
              tooltip="收起侧边工作区"
              icon={<X className="h-3.5 w-3.5" />}
            />
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* 保活层：已打开的执行拓扑画布在切换 Tab 时保留真实尺寸与挂载状态，避免 display:none 触发 React Flow 0x0 NaN */}
        {mergedTabs.some((t) => t.kind === 'topology') && (
          <div
            aria-hidden={activeTab.kind !== 'topology' || undefined}
            className={cn(
              'absolute inset-0 overflow-hidden',
              activeTab.kind !== 'topology' && 'pointer-events-none invisible opacity-0',
            )}
          >
            {mergedTabs
              .filter((t): t is Extract<WorkspaceTab, { kind: 'topology' }> => t.kind === 'topology')
              .map((topoTab) => (
                <TopologyTabPane
                  key={topoTab.id}
                  tab={topoTab}
                  isActive={activeTab.id === topoTab.id}
                  liveRunId={liveRunId}
                  liveDsl={dsl}
                  streamError={streamError}
                  onRetryStream={onRetryStream}
                  onOpenNodeTab={onOpenNodeTab}
                />
              ))}
          </div>
        )}

        {/* 标签页内容区（非拓扑画布使用 TransitionPanel 平滑切换） */}
        <TransitionPanel
          activeIndex={Math.max(
            0,
            ['overview', 'runs', 'files', 'node', 'artifact', 'attachment'].indexOf(
              activeTab.kind,
            ),
          )}
          transition={MOTION_TRANSITION.normal}
          className={cn(
            'relative z-10 h-full w-full overflow-hidden bg-[var(--card)]',
            activeTab.kind === 'topology' && 'hidden',
          )}
        >
        <div key="overview" className="h-full">
        {activeTab.kind === 'overview' && (
          <TaskOverviewPanel
            runId={runId}
            snapshot={baseSnapshot}
            humanTasks={topologyRun.humanTasks}
            artifacts={runArtifacts}
            attachments={attachments}
            onSelectCoreTab={handleOpenCorePanel}
            onOpenArtifact={onOpenArtifactTab}
            onOpenAttachment={onOpenAttachmentTab}
          />
        )}
        </div>

        <div key="runs" className="h-full">
        {activeTab.kind === 'runs' && (
          <RunRecordsPanel
            runId={runId}
            snapshot={baseSnapshot}
            dsl={baseDsl}
            conversationRuns={conversationRuns}
            humanTasks={topologyRun.humanTasks}
            onResolveHumanTask={handleResolveHumanTask}
            onInspectNode={(nodeId, _targetRunId, label) => onOpenNodeTab(nodeId, label)}
            onOpenTopology={onOpenTopologyTab}
          />
        )}
        </div>

        <div key="files" className="h-full">
        {activeTab.kind === 'files' && (
          <div className="h-full space-y-5 overflow-y-auto p-4">
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--foreground)]">
                任务上传附件（{attachments.length}）
              </h3>
              {attachments.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">暂无上传附件</p>
              ) : (
                <AnimatedGroup
                  preset="slide"
                  variants={{
                    container: { visible: { transition: { staggerChildren: MOTION_STAGGER.tight } } },
                  }}
                  className="space-y-1.5"
                >
                  {attachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => onOpenAttachmentTab(att)}
                      className="flex w-full items-center justify-between rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-left text-xs hover:border-[var(--primary)]/60"
                    >
                      <span className="flex items-center gap-2 truncate font-medium text-[var(--foreground)]">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                        <span className="truncate">{att.name}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--muted-foreground)]">
                        {att.sizeBytes} B
                      </span>
                    </button>
                  ))}
                </AnimatedGroup>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--foreground)]">
                智能体交付产物（{runArtifacts.length}）
              </h3>
              {runArtifacts.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">暂无生成产物</p>
              ) : (
                <AnimatedGroup
                  preset="slide"
                  variants={{
                    container: { visible: { transition: { staggerChildren: MOTION_STAGGER.tight } } },
                  }}
                  className="space-y-1.5"
                >
                  {runArtifacts.map((art) => (
                    <button
                      key={art.artifactId}
                      type="button"
                      onClick={() => onOpenArtifactTab(art)}
                      className="flex w-full items-center justify-between rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-left text-xs hover:border-[var(--primary)]/60"
                    >
                      <span className="flex items-center gap-2 truncate font-medium text-[var(--foreground)]">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                        <span className="truncate">{art.name}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--muted-foreground)]">
                        v{art.version}
                      </span>
                    </button>
                  ))}
                </AnimatedGroup>
              )}
            </section>
          </div>
        )}
        </div>

        <div key="node" className="h-full">
        {activeTab.kind === 'node' &&
          (() => {
            if (isHistoricalTab && tabRun.isLoading) {
              return (
                <div className="space-y-3 p-4" aria-label="正在加载节点执行详情">
                  <Skeleton className="h-6 w-40" />
                  <Skeleton className="h-20 w-full rounded-xl" />
                  <Skeleton className="h-32 w-full rounded-xl" />
                </div>
              );
            }
            // 来源执行记录缺失/越权时展示真实错误状态，而不是渲染空详情
            if (tabRun.isError) {
              return (
                <div className="p-4" data-testid="node-load-error-state">
                  <ErrorState
                    title="执行记录加载失败"
                    error={tabRun.error}
                    onRetry={tabRun.retry}
                  />
                </div>
              );
            }
            if (!inspectedDsl) {
              return (
                <div className="space-y-3 p-4" aria-label="正在加载节点执行详情">
                  <Skeleton className="h-6 w-40" />
                  <Skeleton className="h-20 w-full rounded-xl" />
                  <Skeleton className="h-32 w-full rounded-xl" />
                </div>
              );
            }
            const nodeExists =
              !inspectedSnapshot ||
              Boolean(inspectedSnapshot.nodes[activeTab.nodeId]) ||
              Object.values(inspectedSnapshot.invocations ?? {}).some(
                (inv) => inv.nodeId === activeTab.nodeId,
              );
            if (!nodeExists) {
              return (
                <div
                  className="flex h-full items-center justify-center p-4"
                  data-testid="node-missing-state"
                >
                  <EmptyState
                    title="来源节点不存在"
                    description="该执行节点可能已被删除，或当前账号无权访问对应执行记录。"
                  />
                </div>
              );
            }
            return (
              <div className="h-full overflow-y-auto">
                <ExecutionInspector
                  dsl={inspectedDsl}
                  runId={tabRunId}
                  nodeId={activeTab.nodeId}
                  attempt={activeTab.attempt}
                  invocationId={activeTab.invocationId}
                  snapshot={inspectedSnapshot}
                  viewMode="business"
                  pendingHumanTasks={inspectedHumanTasks}
                  onClose={() => onCloseTab(activeTab.id)}
                  onResolveHumanTask={handleResolveHumanTask}
                  className="flex h-full w-full flex-col bg-[var(--card)]"
                />
              </div>
            );
          })()}
        </div>

        <div key="artifact" className="h-full">
        {activeTab.kind === 'artifact' && (
          <div ref={artifactScrollRef} className="relative flex h-full min-h-0 flex-col overflow-y-auto p-4">
            <ScrollProgress containerRef={artifactScrollRef} className="sticky top-0 z-10 shrink-0" />
            {tabRun.isLoading ? (
              <div className="space-y-3" aria-label="正在加载产物详情">
                <Skeleton className="h-6 w-44" />
                <Skeleton className="h-48 w-full rounded-xl" />
              </div>
            ) : tabRun.isError ? (
              <div data-testid="artifact-load-error-state">
                <ErrorState
                  title="来源产物加载失败"
                  error={tabRun.error}
                  onRetry={tabRun.retry}
                />
              </div>
            ) : (
              (() => {
                const target = inspectedArtifacts.find(
                  (a) => a.artifactId === activeTab.artifactId,
                );
                // 产物被删除或当前账号无权访问时展示真实状态，不伪造预览
                if (!target) {
                  return (
                    <div
                      className="flex h-full items-center justify-center"
                      data-testid="artifact-missing-state"
                    >
                      <EmptyState
                        title="来源产物不存在或无权访问"
                        description="该来源产物可能已被删除，或当前账号无权访问对应执行记录。"
                      />
                    </div>
                  );
                }
                const sameNameVersions = inspectedArtifacts.filter((a) => a.name === target.name);
                return (
                  <ArtifactViewer
                    artifacts={sameNameVersions}
                    initialSelectedId={activeTab.artifactId}
                    locator={activeTab.locator}
                    typographyVariant={
                      maximized || isFullscreenMobile ? 'fullscreen-doc' : 'side-doc'
                    }
                    onSaveNewVersion={handleSaveArtifactNewVersion}
                  />
                );
              })()
            )}
          </div>
        )}
        </div>

        <div key="attachment" className="h-full">
        {activeTab.kind === 'attachment' && conversationId && (
          <AttachmentPreviewPane
            conversationId={conversationId}
            attachmentId={activeTab.attachmentId}
            typographyVariant={maximized || isFullscreenMobile ? 'fullscreen-doc' : 'side-doc'}
          />
        )}
        </div>
        </TransitionPanel>
      </div>
    </aside>
  );
}
