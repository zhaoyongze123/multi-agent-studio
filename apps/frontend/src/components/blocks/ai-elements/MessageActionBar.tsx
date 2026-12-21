import { ActionBarPrimitive, useAuiState } from '@assistant-ui/react';
import {
  Check,
  Copy,
  Download,
  MoreHorizontal,
  Play,
  Quote as QuoteIcon,
  RefreshCw,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  formatDurationLabel,
  formatMessageTimestamp,
  triggerMarkdownDownload,
} from './chat-utils';

export type MessageFeedbackRating = 'up' | 'down' | null;

export interface MessageActionBarProps {
  /** Fallback text used when copying/exporting outside ActionBarPrimitive text context */
  exportText?: string;
  exportFilenamePrefix?: string;
  createdAt?: string;
  durationMs?: number | null;
  /** Quote the whole assistant reply into the composer (never auto-sends) */
  onQuote?: () => void;
  /** Plain conversational regenerate (ONLY for non-workflow replies without business side effects) */
  onRegenerate?: () => void;
  /** Read-only re-summarization of an existing completed Workflow Run (never triggers side effects) */
  onResummarize?: () => void;
  /** Explicit new workflow execution (ONLY for failed/cancelled runs) */
  onRerun?: () => void;
  regenerating?: boolean;
  feedback?: MessageFeedbackRating;
  onFeedback?: (next: MessageFeedbackRating) => void;
  /** Whether rendered inside assistant-ui MessagePrimitive context */
  useAssistantPrimitive?: boolean;
  alwaysVisible?: boolean;
  className?: string;
}

function PrimitiveCopyAction({ className }: { className: string }) {
  const isCopied = useAuiState((s) => s.message.isCopied);
  return (
    <ActionBarPrimitive.Copy
      copiedDuration={1800}
      className={cn(className, isCopied && 'text-[var(--success)]')}
      title={isCopied ? '已复制' : '复制内容'}
      aria-label={isCopied ? '已复制消息内容' : '复制消息内容'}
      data-testid="msg-action-copy"
    >
      {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      <span>{isCopied ? '已复制' : '复制'}</span>
    </ActionBarPrimitive.Copy>
  );
}

export function MessageActionBar({
  exportText,
  exportFilenamePrefix = 'agent-reply',
  createdAt,
  durationMs,
  onQuote,
  onRegenerate,
  onResummarize,
  onRerun,
  regenerating = false,
  feedback = null,
  onFeedback,
  useAssistantPrimitive = true,
  alwaysVisible = false,
  className,
}: MessageActionBarProps) {
  const [manualCopied, setManualCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const timeLabel = formatMessageTimestamp(createdAt);
  const durationLabel = formatDurationLabel(durationMs);

  const handleManualCopy = async () => {
    if (!exportText) return;
    try {
      await navigator.clipboard.writeText(exportText);
      setManualCopied(true);
      window.setTimeout(() => setManualCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted frames
    }
  };

  const handleExport = () => {
    if (!exportText) return;
    triggerMarkdownDownload(exportText, exportFilenamePrefix);
    setMenuOpen(false);
  };

  const toggleFeedback = (target: 'up' | 'down') => {
    if (!onFeedback) return;
    onFeedback(feedback === target ? null : target);
  };

  const btnBase =
    'inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[11px] text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--accent)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-40';

  const hasOverflowActions = Boolean(
    exportText || onQuote || onRegenerate || onResummarize || onRerun,
  );

  const content = (
    <>
      {useAssistantPrimitive ? (
        <PrimitiveCopyAction className={btnBase} />
      ) : exportText ? (
        <button
          type="button"
          onClick={() => void handleManualCopy()}
          className={cn(btnBase, manualCopied && 'text-[var(--success)]')}
          title="复制内容"
          aria-label="复制消息内容"
          data-testid="msg-action-copy"
        >
          {manualCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          <span>{manualCopied ? '已复制' : '复制'}</span>
        </button>
      ) : null}

      {/* Desktop inline secondary actions */}
      {onQuote ? (
        <button
          type="button"
          onClick={onQuote}
          className={cn(btnBase, 'hidden sm:inline-flex')}
          title="引用整条回答到输入框（不会自动发送）"
          aria-label="引用整条回答"
          data-testid="msg-action-quote"
        >
          <QuoteIcon className="h-3 w-3" />
          <span>引用</span>
        </button>
      ) : null}

      {onRegenerate ? (
        <button
          type="button"
          onClick={onRegenerate}
          disabled={regenerating}
          className={cn(btnBase, 'hidden sm:inline-flex')}
          title="仅重新生成自然语言回复"
          aria-label="重新生成回复"
          data-testid="msg-action-regenerate"
        >
          <RotateCcw className="h-3 w-3" />
          <span>重新生成</span>
        </button>
      ) : null}

      {onResummarize ? (
        <button
          type="button"
          onClick={onResummarize}
          disabled={regenerating}
          className={cn(btnBase, 'hidden sm:inline-flex')}
          title="读取已有执行结果重新汇总，不重复触发审批或业务副作用"
          aria-label="重新汇总执行结果"
          data-testid="msg-action-resummarize"
        >
          <RefreshCw className="h-3 w-3" />
          <span>重新汇总</span>
        </button>
      ) : null}

      {onRerun ? (
        <button
          type="button"
          onClick={onRerun}
          disabled={regenerating}
          className={cn(btnBase, 'hidden sm:inline-flex')}
          title="创建新的工作流运行重新执行任务"
          aria-label="重新执行任务"
          data-testid="msg-action-rerun"
        >
          <Play className="h-3 w-3" />
          <span>重新执行任务</span>
        </button>
      ) : null}

      {exportText ? (
        <button
          type="button"
          onClick={handleExport}
          className={cn(btnBase, 'hidden sm:inline-flex')}
          title="导出 Markdown"
          aria-label="导出为 Markdown 文件"
          data-testid="msg-action-export"
        >
          <Download className="h-3 w-3" />
          <span>导出</span>
        </button>
      ) : null}

      {onFeedback ? (
        <div className="inline-flex items-center gap-0.5 pl-0.5" role="group" aria-label="回复反馈">
          <button
            type="button"
            onClick={() => toggleFeedback('up')}
            aria-label="有帮助"
            aria-pressed={feedback === 'up'}
            data-testid="msg-action-feedback-up"
            className={cn(
              btnBase,
              'px-1.5',
              feedback === 'up' && 'bg-[var(--success)]/15 text-[var(--success)]',
            )}
            title="有帮助"
          >
            <ThumbsUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => toggleFeedback('down')}
            aria-label="需改进"
            aria-pressed={feedback === 'down'}
            data-testid="msg-action-feedback-down"
            className={cn(
              btnBase,
              'px-1.5',
              feedback === 'down' && 'bg-[var(--destructive)]/15 text-[var(--destructive)]',
            )}
            title="需改进"
          >
            <ThumbsDown className="h-3 w-3" />
          </button>
        </div>
      ) : null}

      {/* Mobile overflow menu for secondary actions */}
      {hasOverflowActions ? (
        <div className="sm:hidden">
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="更多消息操作"
                data-testid="msg-action-more"
                className={cn(btnBase, 'px-1.5')}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-40 p-1" role="menu">
              {onQuote ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onQuote();
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)]"
                >
                  <QuoteIcon className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  引用回答
                </button>
              ) : null}
              {onRegenerate ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={regenerating}
                  onClick={() => {
                    setMenuOpen(false);
                    onRegenerate();
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)] disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  重新生成
                </button>
              ) : null}
              {onResummarize ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={regenerating}
                  onClick={() => {
                    setMenuOpen(false);
                    onResummarize();
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)] disabled:opacity-40"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  重新汇总
                </button>
              ) : null}
              {onRerun ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={regenerating}
                  onClick={() => {
                    setMenuOpen(false);
                    onRerun();
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)] disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  重新执行任务
                </button>
              ) : null}
              {exportText ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExport}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                  导出 Markdown
                </button>
              ) : null}
            </PopoverContent>
          </Popover>
        </div>
      ) : null}

      {timeLabel || durationLabel ? (
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums text-[var(--muted-foreground)]">
          {timeLabel ? <span>{timeLabel}</span> : null}
          {timeLabel && durationLabel ? <span>·</span> : null}
          {durationLabel ? <span>{durationLabel}</span> : null}
        </span>
      ) : null}
    </>
  );

  if (useAssistantPrimitive) {
    return (
      <ActionBarPrimitive.Root
        // 所有消息都保留操作栏（非最后一条通过 opacity + hover 显示），保证历史消息可复制/反馈
        autohide="never"
        className={cn(
          'mt-2 flex flex-wrap items-center gap-1 pt-0.5 transition-opacity duration-150',
          alwaysVisible
            ? 'opacity-75 hover:opacity-100 focus-within:opacity-100'
            : 'opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100',
          className,
        )}
      >
        {content}
      </ActionBarPrimitive.Root>
    );
  }

  return (
    <div
      className={cn(
        'mt-2 flex flex-wrap items-center gap-1 pt-0.5 transition-opacity duration-150',
        alwaysVisible
          ? 'opacity-75 hover:opacity-100 focus-within:opacity-100'
          : 'opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100',
        className,
      )}
    >
      {content}
    </div>
  );
}
