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
import { AnimatePresence, motion } from 'motion/react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dock } from '@/components/ui/upstream/motion-primitives/dock';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/upstream/drawer';
import { useViewportMode } from '@/hooks/useViewportMode';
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
      className={cn(className, 'w-7 justify-center px-0', isCopied && 'text-[var(--success)]')}
      title={isCopied ? '已复制' : '复制内容'}
      aria-label={isCopied ? '已复制消息内容' : '复制消息内容'}
      data-testid="msg-action-copy"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={isCopied ? 'copied' : 'copy'}
          initial={{ scale: 0.75, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.75, opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="inline-flex"
        >
          {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </motion.span>
      </AnimatePresence>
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
  const viewportMode = useViewportMode();
  const isMobile = viewportMode === 'mobile';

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
    'inline-flex h-8 min-w-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--accent)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-40 md:h-6 md:min-w-0 md:px-1.5 md:text-[11px]';

  const hasOverflowActions = Boolean(
    exportText || onRegenerate || onResummarize || onRerun,
  );

  const content = (
    <>
      {useAssistantPrimitive ? (
        <PrimitiveCopyAction className={btnBase} />
      ) : exportText ? (
        <button
          type="button"
          onClick={() => void handleManualCopy()}
          className={cn(btnBase, 'w-7 justify-center px-0', manualCopied && 'text-[var(--success)]')}
          title="复制内容"
          aria-label="复制消息内容"
          data-testid="msg-action-copy"
        >
          {manualCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      ) : null}

      {onQuote ? (
        <button
          type="button"
          onClick={onQuote}
          className={cn(btnBase, 'w-7 justify-center px-0')}
          title="引用整条回答到输入框（不会自动发送）"
          aria-label="引用"
          data-testid="msg-action-quote"
        >
          <QuoteIcon className="h-3.5 w-3.5" />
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

      {/* Overflow menu: Popover on desktop/tablet, official Vaul Drawer bottom sheet on mobile */}
      {hasOverflowActions ? (
        <div>
          {isMobile ? (
            <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
              <DrawerTrigger asChild>
                <button
                  type="button"
                  aria-label="更多消息操作"
                  title="更多操作"
                  data-testid="msg-action-more"
                  className={cn(btnBase, 'w-8 justify-center px-0')}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </DrawerTrigger>
              <DrawerContent data-testid="msg-action-drawer" className="pb-safe">
                <DrawerHeader className="pb-2 text-left">
                  <DrawerTitle className="text-sm">消息操作</DrawerTitle>
                  <DrawerDescription className="text-xs">
                    选择要对当前智能体回复执行的操作
                  </DrawerDescription>
                </DrawerHeader>
                <div className="flex flex-col gap-1 px-3 pb-4" role="menu">
                  {onRegenerate ? (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={regenerating}
                      onClick={() => {
                        setMenuOpen(false);
                        onRegenerate();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-[var(--foreground)] hover:bg-[var(--accent)] disabled:opacity-40"
                    >
                      <RotateCcw className="h-4 w-4 text-[var(--muted-foreground)]" />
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
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-[var(--foreground)] hover:bg-[var(--accent)] disabled:opacity-40"
                    >
                      <RefreshCw className="h-4 w-4 text-[var(--muted-foreground)]" />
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
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-[var(--foreground)] hover:bg-[var(--accent)] disabled:opacity-40"
                    >
                      <Play className="h-4 w-4 text-[var(--muted-foreground)]" />
                      重新执行任务
                    </button>
                  ) : null}
                  {exportText ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExport}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-[var(--foreground)] hover:bg-[var(--accent)]"
                    >
                      <Download className="h-4 w-4 text-[var(--muted-foreground)]" />
                      导出 Markdown
                    </button>
                  ) : null}
                </div>
              </DrawerContent>
            </Drawer>
          ) : (
            <Popover open={menuOpen} onOpenChange={setMenuOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="更多消息操作"
                  title="更多操作"
                  data-testid="msg-action-more"
                  className={cn(btnBase, 'w-7 justify-center px-0')}
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-40 p-1" role="menu">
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
          )}
        </div>
      ) : null}
    </>
  );

  const metaNode =
    timeLabel || durationLabel ? (
      <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums text-[var(--muted-foreground)]">
        {timeLabel ? <span>{timeLabel}</span> : null}
        {timeLabel && durationLabel ? <span>·</span> : null}
        {durationLabel ? <span>{durationLabel}</span> : null}
      </span>
    ) : null;

  if (useAssistantPrimitive) {
    return (
      <div className={cn('mt-2 flex flex-wrap items-center gap-1 pt-0.5', className)}>
        <ActionBarPrimitive.Root
          // 桌面端非最后一条悬停显示，移动端始终可点击触达
          autohide="never"
          className={cn(
            'flex flex-wrap items-center gap-1 transition-opacity duration-150',
            alwaysVisible
              ? 'opacity-90 hover:opacity-100 focus-within:opacity-100 md:opacity-75'
              : 'opacity-100 md:opacity-0 md:group-hover/msg:opacity-100 focus-within:opacity-100',
          )}
        >
          {isMobile ? (
            content
          ) : (
            <Dock
              magnification={34}
              distance={68}
              panelHeight={28}
              className="gap-0.5 bg-transparent px-0"
            >
              {content}
            </Dock>
          )}
        </ActionBarPrimitive.Root>
        {metaNode}
      </div>
    );
  }

  return (
    <div className={cn('mt-2 flex flex-wrap items-center gap-1 pt-0.5', className)}>
      <div
        className={cn(
          'flex flex-wrap items-center gap-1 transition-opacity duration-150',
          alwaysVisible
            ? 'opacity-90 hover:opacity-100 focus-within:opacity-100 md:opacity-75'
            : 'opacity-100 md:opacity-0 md:group-hover/msg:opacity-100 focus-within:opacity-100',
        )}
      >
        {isMobile ? (
          content
        ) : (
          <Dock
            magnification={34}
            distance={68}
            panelHeight={28}
            className="gap-0.5 bg-transparent px-0"
          >
            {content}
          </Dock>
        )}
      </div>
      {metaNode}
    </div>
  );
}
