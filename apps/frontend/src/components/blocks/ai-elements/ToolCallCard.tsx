import { CheckCircle2, ChevronDown, ChevronRight, Loader2, Wrench, XCircle } from 'lucide-react';
import { useState } from 'react';
import {
  Disclosure,
  DisclosureContent,
  DisclosureTrigger,
} from '@/components/motion-primitives/disclosure';
import { SlidingNumber } from '@/components/motion-primitives/sliding-number';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  formatDurationLabel,
  formatToolDisplayName,
  formatToolSummaryLabel,
  selectVisibleInlineTools,
  type InlineToolSelection,
} from './chat-utils';

export { selectVisibleInlineTools, type InlineToolSelection };

export interface UnifiedToolCallItem {
  callId: string;
  toolName: string;
  status: 'running' | 'completed' | 'failed';
  summary?: string;
  durationMs?: number;
  connectorId?: string;
  args?: Record<string, unknown>;
  result?: unknown;
  error?: string;
}

export interface ToolCallCardProps {
  tool: UnifiedToolCallItem;
  mode?: 'business' | 'diagnostic';
  variant?: 'inline' | 'card';
  defaultExpanded?: boolean;
  className?: string;
}

function formatJsonBlock(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function ToolCallCard({
  tool,
  mode = 'business',
  variant,
  defaultExpanded,
  className,
}: ToolCallCardProps) {
  const effectiveVariant = variant ?? (mode === 'diagnostic' ? 'card' : 'inline');
  const [open, setOpen] = useState(
    defaultExpanded ?? (tool.status === 'failed' && mode === 'diagnostic'),
  );
  const displayTitle =
    mode === 'business' ? formatToolDisplayName(tool.toolName) : tool.toolName;
  const hasTechnicalAlias = mode === 'business' && displayTitle !== tool.toolName;
  const hasDetails =
    (tool.args && Object.keys(tool.args).length > 0) ||
    tool.result !== undefined ||
    Boolean(tool.error) ||
    hasTechnicalAlias;

  const summaryText =
    mode === 'business' ? formatToolSummaryLabel(tool.summary) : (tool.summary ?? '');
  const durationLabel = formatDurationLabel(tool.durationMs);

  const statusLabel =
    tool.status === 'running'
      ? '执行中'
      : tool.status === 'failed'
        ? '失败'
        : '已完成';

  if (effectiveVariant === 'inline') {
    return (
      <div
        data-testid={
          mode === 'diagnostic'
            ? `playground-tool-trace-${tool.toolName}`
            : `tool-call-card-${tool.toolName}`
        }
        data-main-tool-status={tool.status}
        className={cn('min-w-0 text-xs', className)}
      >
        <button
          type="button"
          onClick={() => hasDetails && setOpen((prev) => !prev)}
          disabled={!hasDetails}
          aria-expanded={hasDetails ? open : undefined}
          className={cn(
            'group flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-1 py-1 text-left transition-colors',
            hasDetails
              ? 'cursor-pointer hover:bg-[var(--muted)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'
              : 'cursor-default',
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            {tool.status === 'running' ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--running)] motion-reduce:animate-none" />
            ) : tool.status === 'failed' ? (
              <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--destructive)]" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
            )}
            <span
              className={cn(
                'min-w-0 truncate',
                tool.status === 'failed'
                  ? 'font-medium text-[var(--destructive)]'
                  : 'text-[var(--foreground)]/90',
              )}
              title={tool.toolName}
            >
              {displayTitle}
            </span>
            {summaryText ? (
              <span className="hidden min-w-0 truncate text-[11px] text-[var(--muted-foreground)] sm:inline">
                · {summaryText}
              </span>
            ) : null}
          </span>

          <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
            {durationLabel ? (
              <span className="font-mono tabular-nums">{durationLabel}</span>
            ) : null}
            {tool.status === 'failed' && (
              <span className="font-medium text-[var(--destructive)]">{statusLabel}</span>
            )}
            {hasDetails ? (
              open ? (
                <ChevronDown className="h-3 w-3 text-[var(--muted-foreground)]" />
              ) : (
                <ChevronRight className="h-3 w-3 text-[var(--muted-foreground)] opacity-70 group-hover:opacity-100" />
              )
            ) : null}
          </span>
        </button>

        {open && hasDetails ? (
          <div className="ml-2 mt-1 space-y-2 border-l border-[var(--border)]/70 pl-3 pb-1">
            {hasTechnicalAlias ? (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                <span>工具标识</span>
                <code className="break-all rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--foreground)]">
                  {tool.toolName}
                </code>
              </div>
            ) : null}
            {tool.args && Object.keys(tool.args).length > 0 ? (
              <div>
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                  输入参数
                </div>
                <pre className="max-h-40 overflow-auto rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-2 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                  {formatJsonBlock(tool.args)}
                </pre>
              </div>
            ) : null}
            {tool.result !== undefined ? (
              <div>
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                  返回结果
                </div>
                <pre className="max-h-48 overflow-auto rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-2 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                  {formatJsonBlock(tool.result)}
                </pre>
              </div>
            ) : null}
            {tool.error ? (
              <div className="break-words rounded-md bg-[var(--destructive)]/10 px-2.5 py-1.5 text-[11px] text-[var(--destructive)] [overflow-wrap:anywhere]">
                {tool.error}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-testid={
        mode === 'diagnostic'
          ? `playground-tool-trace-${tool.toolName}`
          : `tool-call-card-${tool.toolName}`
      }
      data-main-tool-status={tool.status}
      className={cn(
        'min-w-0 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs transition-colors',
        tool.status === 'failed' && 'border-[var(--destructive)]/50',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => hasDetails && setOpen((prev) => !prev)}
        disabled={!hasDetails}
        aria-expanded={hasDetails ? open : undefined}
        className={cn(
          'flex w-full min-w-0 items-center justify-between gap-2 px-2.5 py-2 text-left sm:px-3',
          hasDetails
            ? 'cursor-pointer rounded-lg hover:bg-[var(--accent)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'
            : 'cursor-default',
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          {tool.status === 'running' ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--running)] motion-reduce:animate-none" />
          ) : tool.status === 'failed' ? (
            <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--destructive)]" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
          )}
          <Wrench className="hidden h-3 w-3 shrink-0 text-[var(--muted-foreground)] sm:block" />
          <span
            className={cn(
              'min-w-0 truncate font-medium text-[var(--foreground)]',
              mode === 'diagnostic' && 'font-mono',
            )}
            title={tool.toolName}
          >
            {displayTitle}
          </span>
          {mode === 'diagnostic' && tool.connectorId ? (
            <Badge variant="default" className="hidden px-1.5 py-0 text-[10px] font-normal sm:inline-flex">
              {tool.connectorId}
            </Badge>
          ) : null}
          {summaryText ? (
            <span className="hidden min-w-0 truncate text-[11px] text-[var(--muted-foreground)] sm:inline">
              · {summaryText}
            </span>
          ) : null}
        </span>

        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--muted-foreground)] sm:gap-2">
          {durationLabel ? (
            <span className="font-mono tabular-nums">{durationLabel}</span>
          ) : null}
          <span
            className={cn(
              'whitespace-nowrap text-[11px] font-medium',
              tool.status === 'running' && 'text-[var(--running)]',
              tool.status === 'completed' && 'text-[var(--success)]',
              tool.status === 'failed' && 'text-[var(--destructive)]',
            )}
          >
            {statusLabel}
          </span>
          {hasDetails ? (
            open ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            )
          ) : null}
        </span>
      </button>

      {open && hasDetails ? (
        <div className="space-y-2 border-t border-[var(--border)] bg-[var(--muted)]/30 px-2.5 py-2 sm:px-3 sm:py-2.5">
          {hasTechnicalAlias ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
              <span>工具标识</span>
              <code className="break-all rounded bg-[var(--background)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--foreground)]">
                {tool.toolName}
              </code>
              {summaryText ? <span className="sm:hidden">· {summaryText}</span> : null}
            </div>
          ) : null}
          {tool.args && Object.keys(tool.args).length > 0 ? (
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                输入参数
              </div>
              <pre className="max-h-40 overflow-auto rounded-md border border-[var(--border)] bg-[var(--background)] p-2 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                {formatJsonBlock(tool.args)}
              </pre>
            </div>
          ) : null}
          {tool.result !== undefined ? (
            <div>
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                返回结果
              </div>
              <pre className="max-h-48 overflow-auto rounded-md border border-[var(--border)] bg-[var(--background)] p-2 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                {formatJsonBlock(tool.result)}
              </pre>
            </div>
          ) : null}
          {tool.error ? (
            <div className="break-words rounded-md border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-2.5 py-2 text-[11px] text-[var(--destructive)] [overflow-wrap:anywhere]">
              {tool.error}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export interface ToolCallListProps {
  tools: UnifiedToolCallItem[];
  mode?: 'business' | 'diagnostic';
  className?: string;
}

export function ToolCallList({ tools, mode = 'business', className }: ToolCallListProps) {
  if (tools.length === 0) return null;
  return (
    <div
      data-testid={mode === 'diagnostic' ? 'playground-tool-list' : 'main-agent-tool-list'}
      className={cn('space-y-1.5', className)}
    >
      {tools.map((tool) => (
        <ToolCallCard key={tool.callId} tool={tool} mode={mode} />
      ))}
    </div>
  );
}

/**
 * Codex 风格内容流工具活动聚合器（Flat by Default + Progressive Disclosure）：
 * - 单条工具直接以 Level 0 无边框单行展示；
 * - 连续多条工具自动归并为「已执行 N 项操作」折叠摘要，通过缩进与垂直引导线表达层级，不叠多层卡片。
 */
export function ToolActivityGroup({
  tools,
  mode = 'business',
  className,
}: {
  tools: UnifiedToolCallItem[];
  mode?: 'business' | 'diagnostic';
  className?: string;
}) {
  const hasRunning = tools.some((t) => t.status === 'running');
  const hasFailed = tools.some((t) => t.status === 'failed');
  const [open, setOpen] = useState(hasRunning || hasFailed);

  if (tools.length === 0) return null;
  if (mode === 'diagnostic') {
    return <ToolCallList tools={tools} mode="diagnostic" className={className} />;
  }
  if (tools.length === 1) {
    return <ToolCallCard tool={tools[0]!} mode={mode} variant="inline" className={className} />;
  }

  const totalDurationMs = tools.reduce(
    (sum, t) => sum + (typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) ? t.durationMs : 0),
    0,
  );
  const totalDurationLabel = totalDurationMs > 0 ? formatDurationLabel(totalDurationMs) : '';

  return (
    <Disclosure
      open={open}
      onOpenChange={setOpen}
      data-testid="tool-activity-group"
      className={cn('space-y-1 text-xs', className)}
    >
      <div data-testid="tool-activity-group">
        <DisclosureTrigger>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)]/50 hover:text-[var(--foreground)]"
          >
            {hasRunning ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--running)] motion-reduce:animate-none" />
            ) : hasFailed ? (
              <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--destructive)]" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />
            )}
            <span
              className={cn(
                'inline-flex items-center gap-1 font-medium',
                hasFailed && 'text-[var(--destructive)]',
              )}
            >
              {hasRunning ? (
                <>
                  <span>正在执行操作 (</span>
                  <SlidingNumber value={tools.length} />
                  <span>)</span>
                </>
              ) : (
                <>
                  <span>已执行</span>
                  <SlidingNumber value={tools.length} />
                  <span>项操作{hasFailed ? '（含异常）' : ''}</span>
                </>
              )}
            </span>
            {totalDurationLabel && (
              <span className="font-mono text-[11px] tabular-nums opacity-80">
                · {totalDurationLabel}
              </span>
            )}
            {open ? (
              <ChevronDown className="h-3 w-3 shrink-0" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0" />
            )}
          </button>
        </DisclosureTrigger>
        <DisclosureContent>
          <div className="ml-1.5 mt-1 space-y-0.5 border-l border-[var(--border)]/70 pl-3">
            {tools.map((tool) => (
              <ToolCallCard key={tool.callId} tool={tool} mode={mode} variant="inline" />
            ))}
          </div>
        </DisclosureContent>
      </div>
    </Disclosure>
  );
}

export interface ToolCallInlineStripProps {
  tools: UnifiedToolCallItem[];
  stepKey: string;
  mode?: 'business' | 'diagnostic';
  maxCollapsed?: number;
  onInteract?: () => void;
  className?: string;
}

/**
 * 轻量内联工具动作芯片条：
 * - 运行中：真实顺序展示，当前执行动作带动态加载态；
 * - 失败：红色高亮并默认展开错误详情；
 * - 已完成：紧凑可点击芯片（如「查询出库批次明细」「更新开票台账」），点击按需展开入参/结果，超过 3 项时仅聚合已完成项。
 */
export function ToolCallInlineStrip({
  tools,
  stepKey,
  mode = 'business',
  maxCollapsed = 3,
  onInteract,
  className,
}: ToolCallInlineStripProps) {
  const failedTool = tools.find((t) => t.status === 'failed');
  const [selectedCallId, setSelectedCallId] = useState<string | null>(
    failedTool ? failedTool.callId : null,
  );
  const [expandedAll, setExpandedAll] = useState(false);

  if (tools.length === 0) return null;

  const { visibleTools, hiddenCount } = selectVisibleInlineTools(tools, expandedAll, maxCollapsed);
  const activeCallId =
    selectedCallId && tools.some((t) => t.callId === selectedCallId)
      ? selectedCallId
      : failedTool && selectedCallId === null
        ? null
        : null;
  const selectedTool = activeCallId ? tools.find((t) => t.callId === activeCallId) : undefined;

  return (
    <div data-testid={`agent-tool-strip-${stepKey}`} className={cn('space-y-1.5', className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        {visibleTools.map((tool) => {
          const isSelected = activeCallId === tool.callId;
          const displayTitle =
            mode === 'business' ? formatToolDisplayName(tool.toolName) : tool.toolName;
          return (
            <button
              key={tool.callId}
              type="button"
              data-testid={`agent-tool-chip-${tool.toolName}`}
              data-tool-status={tool.status}
              aria-expanded={isSelected}
              onClick={() => {
                onInteract?.();
                setSelectedCallId((prev) => (prev === tool.callId ? null : tool.callId));
              }}
              className={cn(
                'inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                tool.status === 'running'
                  ? 'border-[var(--running)]/40 bg-[var(--running)]/10 text-[var(--foreground)]'
                  : tool.status === 'failed'
                    ? 'border-[var(--destructive)]/50 bg-[var(--destructive)]/10 text-[var(--destructive)]'
                    : isSelected
                      ? 'border-[var(--primary)]/40 bg-[var(--accent)] text-[var(--foreground)]'
                      : 'border-[var(--border)] bg-[var(--muted)]/40 text-[var(--muted-foreground)] hover:bg-[var(--accent)]/60 hover:text-[var(--foreground)]',
              )}
            >
              {tool.status === 'running' ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--running)] motion-reduce:animate-none" />
              ) : tool.status === 'failed' ? (
                <XCircle className="h-3 w-3 shrink-0 text-[var(--destructive)]" />
              ) : (
                <Wrench className="h-3 w-3 shrink-0 opacity-75" />
              )}
              <span className="truncate">{displayTitle}</span>
              {tool.status === 'running' ? (
                <span className="shrink-0 text-[10px] text-[var(--running)]">执行中</span>
              ) : null}
            </button>
          );
        })}

        {hiddenCount > 0 && (
          <button
            type="button"
            data-testid={`agent-tools-more-${stepKey}`}
            onClick={() => {
              onInteract?.();
              setExpandedAll(true);
            }}
            className="inline-flex items-center rounded-md border border-dashed border-[var(--border)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent)]/50 hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            +{hiddenCount} 项操作
          </button>
        )}
      </div>

      {selectedTool && (
        <div
          data-testid={`agent-tool-detail-${stepKey}`}
          className="border-l border-[var(--border)] pl-2.5 sm:pl-3"
        >
          <ToolCallCard tool={selectedTool} mode={mode} defaultExpanded />
        </div>
      )}
    </div>
  );
}

