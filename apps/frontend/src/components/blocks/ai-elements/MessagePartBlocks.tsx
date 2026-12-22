import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { ToolCallMessagePartProps } from '@assistant-ui/react';
import { Button } from '@/components/ui/button';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogImage,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from '@/components/ui/upstream/motion-primitives/morphing-dialog';
import type { SourceCitationItem } from './chat-utils';
import { MarkdownContent } from './MarkdownContent';
import { ToolActivityGroup, type UnifiedToolCallItem } from './ToolCallCard';

/**
 * 正式 Chat 与 Sandbox Playground 共用的通用消息分片呈现组件。
 * 仅负责通用内容类型（text / image / error / tool-call）的视觉呈现，
 * 领域业务（Workflow、BusinessResult、Artifact、来源、追问）由调用方通过 data 分片扩展。
 */
export function MessageTextPartBlock({
  text,
  isStreaming = false,
  citations,
  hoveredCitationIndex = null,
  onHoverCitation,
  leadConclusion = false,
  onSelectCitation,
  onDownloadArtifact,
  onOpenTopology,
  onAskCitation,
}: {
  text: string;
  isStreaming?: boolean;
  citations?: SourceCitationItem[];
  hoveredCitationIndex?: number | null;
  onHoverCitation?: (index: number | null) => void;
  leadConclusion?: boolean;
  onSelectCitation?: (citation: SourceCitationItem) => void;
  onDownloadArtifact?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  onAskCitation?: (citation: SourceCitationItem) => void;
}) {
  if (!text.trim()) return null;
  return (
    <div
      // 仅已完成的自然语言正文可被划选引用；流式变化中的内容不建立固定引用
      data-aui-quote-selectable={isStreaming ? undefined : 'true'}
      className="select-text"
    >
      <MarkdownContent
        content={text}
        variant="chat"
        isAnimating={isStreaming}
        citations={citations}
        hoveredCitationIndex={hoveredCitationIndex}
        onHoverCitation={onHoverCitation}
        leadConclusion={leadConclusion}
        onSelectCitation={onSelectCitation}
        onDownloadArtifact={onDownloadArtifact}
        onOpenTopology={onOpenTopology}
        onAskCitation={onAskCitation}
      />
    </div>
  );
}

export function MessageImagePartBlock({
  image,
  alt,
  caption,
}: {
  image: string;
  alt?: string;
  caption?: string;
}) {
  const title = caption ?? alt ?? '图片预览';
  return (
    <figure className="inline-block max-w-full space-y-1">
      <MorphingDialog
        transition={{
          type: 'spring',
          bounce: 0.05,
          duration: 0.3,
        }}
      >
        <MorphingDialogTrigger className="block overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)] transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
          <MorphingDialogImage
            src={image}
            alt={title}
            className="max-h-64 max-w-full object-contain"
          />
        </MorphingDialogTrigger>
        <MorphingDialogContainer>
          <MorphingDialogContent className="relative flex max-h-[90vh] max-w-3xl flex-col rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xl">
            <MorphingDialogTitle className="pr-8 text-sm font-semibold text-[var(--foreground)]">
              {title}
            </MorphingDialogTitle>
            <div className="mt-3 min-h-0 flex-1 overflow-auto">
              <MorphingDialogImage
                src={image}
                alt={title}
                className="mx-auto max-h-[75vh] max-w-full rounded-md object-contain"
              />
            </div>
            <MorphingDialogClose />
          </MorphingDialogContent>
        </MorphingDialogContainer>
      </MorphingDialog>
      {caption && (
        <figcaption className="text-[11px] text-[var(--muted-foreground)]">{caption}</figcaption>
      )}
    </figure>
  );
}

export function MessageErrorPartBlock({
  message,
  code,
  recoverable = false,
  onRetry,
}: {
  message: string;
  code?: string;
  recoverable?: boolean;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      data-testid="content-block-error"
      className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <div className="min-w-0 space-y-0.5">
          <p className="break-words font-medium [overflow-wrap:anywhere]">{message}</p>
          {code && <p className="font-mono text-[10px] opacity-80">错误码: {code}</p>}
        </div>
      </div>
      {recoverable && onRetry && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRetry}
          className="h-6 shrink-0 gap-1 px-2 text-[11px] text-[var(--destructive)] hover:bg-[var(--destructive)]/15"
        >
          <RefreshCw className="h-3 w-3" />
          重试
        </Button>
      )}
    </div>
  );
}

export function MessageToolPartBlock({
  part,
  rawTool,
  mode = 'business',
}: {
  part: ToolCallMessagePartProps;
  rawTool?: UnifiedToolCallItem;
  mode?: 'business' | 'diagnostic';
}) {
  const tool: UnifiedToolCallItem = rawTool ?? {
    callId: part.toolCallId,
    toolName: part.toolName,
    status: part.isError ? 'failed' : part.result !== undefined ? 'completed' : 'running',
    args: (part.args ?? {}) as Record<string, unknown>,
    result: part.result,
  };
  return <ToolActivityGroup tools={[tool]} mode={mode} />;
}
