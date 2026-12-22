import {
  CircleAlertIcon,
  CircleCheckIcon,
  LoaderCircleIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockActions,
} from '@/components/ui/upstream/code-block';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/upstream/trace';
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

function ToolStatusIcon({ status }: { status: UnifiedToolCallItem['status'] }) {
  if (status === 'running') {
    return <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />;
  }
  if (status === 'failed') {
    return <CircleAlertIcon />;
  }
  return <CircleCheckIcon />;
}

function ToolCodeDetails({
  tool,
  hasTechnicalAlias,
  mode,
}: {
  tool: UnifiedToolCallItem;
  hasTechnicalAlias: boolean;
  mode: 'business' | 'diagnostic';
}) {
  const argsText =
    tool.args && Object.keys(tool.args).length > 0 ? formatJsonBlock(tool.args) : null;
  const resultText = tool.result !== undefined ? formatJsonBlock(tool.result) : null;

  return (
    <div className="flex flex-col gap-2">
      {(hasTechnicalAlias || (mode === 'diagnostic' && tool.connectorId)) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {hasTechnicalAlias && (
            <Badge variant="outline" className="font-mono text-[11px]">
              {tool.toolName}
            </Badge>
          )}
          {mode === 'diagnostic' && tool.connectorId && (
            <Badge variant="secondary" className="text-[11px]">
              {tool.connectorId}
            </Badge>
          )}
        </div>
      )}

      {argsText && (
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>输入参数</CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={argsText} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent wrap className="max-h-48">
            {argsText}
          </CodeBlockContent>
        </CodeBlock>
      )}

      {resultText && (
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>返回结果</CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={resultText} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent wrap className="max-h-64">
            {resultText}
          </CodeBlockContent>
        </CodeBlock>
      )}

      {tool.error && (
        <CodeBlock size="sm" variant="destructive">
          <CodeBlockContent wrap className="max-h-64">
            {tool.error}
          </CodeBlockContent>
        </CodeBlock>
      )}
    </div>
  );
}

/**
 * Tool Call Row built directly on verbatim official shadcn/ui AI Elements Trace + CodeBlock.
 * Replaces previous custom ExpandableSection / Disclosure / SlidingNumber wrappers.
 */
export function ToolCallCard({
  tool,
  mode = 'business',
  defaultExpanded,
  className,
}: ToolCallCardProps) {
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

  const traceStatus =
    tool.status === 'running' ? 'running' : tool.status === 'failed' ? 'error' : undefined;

  const line = (
    <TraceLine status={traceStatus}>
      <TraceIcon>
        <ToolStatusIcon status={tool.status} />
      </TraceIcon>
      <TraceTitle title={tool.toolName}>
        {displayTitle}
        {summaryText ? ` · ${summaryText}` : ''}
      </TraceTitle>
      {durationLabel && <TraceDescription>{durationLabel}</TraceDescription>}
    </TraceLine>
  );

  const testId =
    mode === 'diagnostic'
      ? `playground-tool-trace-${tool.toolName}`
      : `tool-call-card-${tool.toolName}`;

  if (!hasDetails) {
    return (
      <div data-testid={testId} data-main-tool-status={tool.status} className={className}>
        {line}
      </div>
    );
  }

  return (
    <TraceCollapsible
      open={open}
      onOpenChange={setOpen}
      data-testid={testId}
      data-main-tool-status={tool.status}
      className={className}
    >
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <ToolCodeDetails tool={tool} hasTechnicalAlias={hasTechnicalAlias} mode={mode} />
      </TraceCollapsibleContent>
    </TraceCollapsible>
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
    <Trace
      data-testid={mode === 'diagnostic' ? 'playground-tool-list' : 'main-agent-tool-list'}
      className={className}
    >
      {tools.map((tool) => (
        <ToolCallCard key={tool.callId} tool={tool} mode={mode} />
      ))}
    </Trace>
  );
}

/**
 * Consecutive tool activity group rendered with verbatim shadcn/ui Trace + TraceCollapsible.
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
    return (
      <Trace className={className}>
        <ToolCallCard tool={tools[0]!} mode={mode} />
      </Trace>
    );
  }

  const totalDurationMs = tools.reduce(
    (sum, t) =>
      sum + (typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) ? t.durationMs : 0),
    0,
  );
  const totalDurationLabel = totalDurationMs > 0 ? formatDurationLabel(totalDurationMs) : '';
  const groupStatus = hasRunning ? 'running' : hasFailed ? 'error' : undefined;

  return (
    <Trace className={className}>
      <TraceCollapsible open={open} onOpenChange={setOpen} data-testid="tool-activity-group">
        <TraceCollapsibleTrigger>
          <TraceLine status={groupStatus}>
            <TraceIcon>
              <ToolStatusIcon
                status={hasRunning ? 'running' : hasFailed ? 'failed' : 'completed'}
              />
            </TraceIcon>
            <TraceTitle>
              {hasRunning
                ? `正在执行 ${tools.length} 项操作`
                : `已执行 ${tools.length} 项操作${hasFailed ? '（含异常）' : ''}`}
            </TraceTitle>
            {totalDurationLabel && <TraceDescription>{totalDurationLabel}</TraceDescription>}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {tools.map((tool) => (
              <ToolCallCard key={tool.callId} tool={tool} mode={mode} />
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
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
 * Nested Subagent Tool Trace — verbatim shadcn/ui Subagent pattern:
 * nested <Trace> with <TraceCollapsible> per tool call and <CodeBlock size="sm"> for output/error.
 */
export function ToolCallInlineStrip({
  tools,
  stepKey,
  mode = 'business',
  maxCollapsed = 3,
  onInteract,
  className,
}: ToolCallInlineStripProps) {
  const [expandedAll, setExpandedAll] = useState(false);

  if (tools.length === 0) return null;

  const { visibleTools, hiddenCount } = selectVisibleInlineTools(tools, expandedAll, maxCollapsed);

  return (
    <Trace data-testid={`agent-tool-strip-${stepKey}`} className={className}>
      {visibleTools.map((tool) => {
        const displayTitle =
          mode === 'business' ? formatToolDisplayName(tool.toolName) : tool.toolName;
        const hasTechnicalAlias = mode === 'business' && displayTitle !== tool.toolName;
        const summaryText =
          mode === 'business' ? formatToolSummaryLabel(tool.summary) : (tool.summary ?? '');
        const durationLabel = formatDurationLabel(tool.durationMs);
        const hasDetails =
          (tool.args && Object.keys(tool.args).length > 0) ||
          tool.result !== undefined ||
          Boolean(tool.error) ||
          hasTechnicalAlias;
        const traceStatus =
          tool.status === 'running' ? 'running' : tool.status === 'failed' ? 'error' : undefined;

        const line = (
          <TraceLine status={traceStatus}>
            <TraceIcon>
              <ToolStatusIcon status={tool.status} />
            </TraceIcon>
            <TraceTitle title={tool.toolName}>
              {displayTitle}
              {summaryText ? ` · ${summaryText}` : ''}
            </TraceTitle>
            {durationLabel && <TraceDescription>{durationLabel}</TraceDescription>}
          </TraceLine>
        );

        if (!hasDetails) {
          return (
            <div
              key={tool.callId}
              data-testid={`agent-tool-chip-${tool.toolName}`}
              data-tool-status={tool.status}
            >
              {line}
            </div>
          );
        }

        return (
          <TraceCollapsible
            key={tool.callId}
            defaultOpen={tool.status === 'failed'}
            onOpenChange={() => onInteract?.()}
          >
            <TraceCollapsibleTrigger
              data-testid={`agent-tool-chip-${tool.toolName}`}
              data-tool-status={tool.status}
            >
              {line}
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent data-testid={`agent-tool-detail-${stepKey}`}>
              <ToolCodeDetails tool={tool} hasTechnicalAlias={hasTechnicalAlias} mode={mode} />
            </TraceCollapsibleContent>
          </TraceCollapsible>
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
          className={cn(
            'w-fit text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          展开其余 {hiddenCount} 项操作
        </button>
      )}
    </Trace>
  );
}
