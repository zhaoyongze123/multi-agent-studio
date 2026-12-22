import { createContext, useContext, useEffect, useState, type ComponentType, type FC } from 'react';
import {
  AuiIf,
  ComposerPrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
  type AssistantState,
} from '@assistant-ui/react';
import { ArrowDownIcon, ArrowUpIcon, QuoteIcon, SquareIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ComposerAddAttachment,
  ComposerAttachments,
} from '@/components/ui/upstream/assistant-ui/elements/attachment.aui';
import { TooltipIconButton } from '@/components/ui/upstream/assistant-ui/elements/tooltip-icon-button';
import { ChatSlotContext } from '@/features/conversation/extensions/chat-slot-context';
import { cn } from '@/lib/utils';

/**
 * StudioThread：官方 thread.aui.tsx（@assistant-ui/react 0.15.45 / registry-2026-12）的受控薄扩展实现。
 * 官方 ThreadComponents 不提供 UserMessage / Composer 完整替换插槽（见 docs/upstream/assistant-ui/SOURCE.md），
 * 此处仅保留已验收且官方暂缺的 UX 契约：引用草稿预览、Ghost Text（Tab 接受 / Escape 关闭）、
 * 本地化占位与移动端 16px 输入。领域业务逻辑不得下沉到此文件；Runtime 装配统一走 StudioRuntimeAssembly。
 */
export interface StudioThreadComponents {
  Welcome?: ComponentType;
  UserMessage?: ComponentType;
  AssistantMessage?: ComponentType;
  ComposerExtra?: ComponentType;
}

export interface StudioThreadProps {
  components?: StudioThreadComponents;
  autoFocus?: boolean;
  allowAttachments?: boolean;
  placeholder?: string;
  disabled?: boolean;
  inputTestId?: string;
  sendButtonTestId?: string;
  cancelButtonTestId?: string;
}

const ThreadComponentsContext = createContext<StudioThreadComponents>({});

const isNewChatView = (s: AssistantState) =>
  s.thread.messages.length === 0 && (!s.thread.isLoading || s.threads.isLoading);

const isHistoryLoadingView = (s: AssistantState) =>
  s.thread.messages.length === 0 &&
  s.thread.isLoading &&
  !s.thread.isDisabled &&
  !s.threads.isLoading;

const ThreadHistorySkeleton: FC = () => (
  <div
    data-slot="aui_thread-history-skeleton"
    role="status"
    className="flex flex-col gap-y-6"
  >
    <span className="sr-only">Loading conversation</span>
    <Skeleton className="ml-auto h-9 w-2/5 rounded-xl" />
    <div className="flex flex-col gap-y-2">
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-4 w-3/5" />
    </div>
  </div>
);

const DefaultWelcome: FC = () => (
  <div className="mx-auto flex w-full max-w-(--thread-max-width) flex-col items-center justify-center py-12 text-center">
    <p className="text-lg font-semibold">你好，有什么可以帮你的？</p>
  </div>
);

const StudioComposerQuotePreview: FC = () => {
  const quote = useAuiState((s) => s.composer.quote);
  const aui = useAui();
  if (!quote) return null;

  return (
    <div
      data-testid="composer-quote-preview"
      className="flex items-start justify-between gap-2 rounded-lg border-l-2 border-[var(--primary)] bg-[var(--muted)]/60 px-2.5 py-1.5 text-xs text-[var(--muted-foreground)]"
    >
      <div className="flex min-w-0 flex-1 items-start gap-1.5">
        <QuoteIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
        <span className="line-clamp-2 break-words text-[var(--foreground)]">{quote.text}</span>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        data-testid="composer-quote-dismiss"
        aria-label="取消引用"
        className="h-5 w-5 shrink-0 rounded-full"
        onClick={() => aui.composer().setQuote(undefined)}
      >
        <XIcon className="h-3 w-3" />
      </Button>
    </div>
  );
};

const StudioScrollToBottom: FC = () => (
  <ThreadPrimitive.ScrollToBottom asChild>
    <TooltipIconButton
      tooltip="Scroll to bottom"
      variant="outline"
      className="aui-thread-scroll-to-bottom bg-background/95 hover:bg-accent absolute -top-11 left-1/2 z-10 size-8 -translate-x-1/2 rounded-full shadow-sm disabled:pointer-events-none disabled:opacity-0"
      aria-label="Scroll to bottom"
    >
      <ArrowDownIcon className="size-4" />
    </TooltipIconButton>
  </ThreadPrimitive.ScrollToBottom>
);

const StudioComposer: FC<{
  autoFocus: boolean;
  allowAttachments: boolean;
  placeholder: string;
  disabled: boolean;
  inputTestId?: string;
  sendButtonTestId?: string;
  cancelButtonTestId?: string;
}> = ({
  autoFocus,
  allowAttachments,
  placeholder,
  disabled,
  inputTestId,
  sendButtonTestId,
  cancelButtonTestId,
}) => {
  const { ComposerExtra } = useContext(ThreadComponentsContext);
  const slotCtx = useContext(ChatSlotContext);
  const aui = useAui();
  const composerText = useAuiState((s) => s.composer.text);
  const isSending = useAuiState(
    (s) =>
      s.composer.submission !== undefined &&
      !(s.thread.isRunning && s.thread.capabilities.cancel),
  );
  const [dismissedGhostPrompt, setDismissedGhostPrompt] = useState<string | null>(null);

  const suggestions = slotCtx?.latestSuggestedFollowups ?? [];
  const primarySuggestion = suggestions[0]?.prompt ?? '';
  const matchedSuggestion = (() => {
    if (!primarySuggestion || slotCtx?.isReadOnlyApp) return '';
    if (!composerText) return primarySuggestion;
    const found = suggestions.find(
      (s) =>
        s.prompt.startsWith(composerText) && s.prompt.length > composerText.length,
    );
    return found ? found.prompt : '';
  })();
  const ghostSuggestion =
    matchedSuggestion && matchedSuggestion !== dismissedGhostPrompt ? matchedSuggestion : '';

  useEffect(() => {
    setDismissedGhostPrompt(null);
  }, [primarySuggestion]);

  return (
    <ComposerPrimitive.Root className="aui-composer-root relative flex w-full flex-col">
      <ComposerPrimitive.AttachmentDropzone asChild>
        <div
          data-slot="aui_composer-shell"
          className="border-foreground/10 focus-within:border-foreground/25 data-[dragging=true]:border-ring flex w-full cursor-text flex-col gap-2 rounded-(--composer-radius) border bg-(--composer-bg) p-(--composer-padding) transition-[border-color] data-[dragging=true]:border-dashed"
        >
          <StudioComposerQuotePreview />
          {allowAttachments ? <ComposerAttachments /> : null}
          <div className="relative w-full">
            {ghostSuggestion && (
              <div
                aria-hidden="true"
                data-testid="composer-ghost-text"
                className="pointer-events-none absolute inset-0 overflow-hidden px-2.5 py-1 text-base leading-6 text-muted-foreground/45 whitespace-nowrap text-ellipsis"
              >
                {composerText ? (
                  <>
                    <span className="invisible">{composerText}</span>
                    <span>{ghostSuggestion.slice(composerText.length)}</span>
                  </>
                ) : (
                  <span>{ghostSuggestion}</span>
                )}
              </div>
            )}
            <ComposerPrimitive.Input
              placeholder={ghostSuggestion ? '' : placeholder}
              className="aui-composer-input caret-primary placeholder:text-muted-foreground/60 relative z-10 max-h-48 min-h-10 w-full resize-none bg-transparent px-2.5 py-1 text-base leading-6 outline-none disabled:opacity-50"
              rows={1}
              autoFocus={autoFocus}
              disabled={disabled}
              data-testid={inputTestId}
              enterKeyHint="send"
              aria-label="Message input"
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Tab' && ghostSuggestion) {
                  e.preventDefault();
                  aui.composer().setText(ghostSuggestion);
                  return;
                }
                if (e.key === 'Escape' && ghostSuggestion) {
                  e.preventDefault();
                  setDismissedGhostPrompt(ghostSuggestion);
                }
              }}
            />
          </div>
          <div className="aui-composer-action-wrapper relative flex items-center justify-between">
            <div className="aui-composer-action-start flex items-center gap-1.5">
              {allowAttachments ? <ComposerAddAttachment /> : null}
              {ComposerExtra ? <ComposerExtra /> : null}
            </div>
            <div className="flex items-center gap-1.5">
              <AuiIf
                condition={(s) =>
                  !s.composer.canCancel ||
                  (s.thread.voice !== undefined && s.composer.submission === undefined)
                }
              >
                <ComposerPrimitive.Send asChild>
                  <TooltipIconButton
                    tooltip="Send message"
                    side="bottom"
                    type="button"
                    variant="default"
                    size="icon"
                    className="aui-composer-send size-7 rounded-full"
                    aria-label="Send message"
                    data-testid={sendButtonTestId}
                  >
                    <ArrowUpIcon className="aui-composer-send-icon size-4" />
                  </TooltipIconButton>
                </ComposerPrimitive.Send>
              </AuiIf>
              <AuiIf
                condition={(s) =>
                  s.composer.canCancel &&
                  (s.thread.voice === undefined || s.composer.submission !== undefined)
                }
              >
                <ComposerPrimitive.Cancel asChild>
                  <Button
                    type="button"
                    variant="default"
                    size="icon"
                    className="aui-composer-cancel size-7 rounded-full"
                    aria-label={isSending ? 'Cancel sending' : 'Stop generating'}
                    data-testid={cancelButtonTestId}
                  >
                    <SquareIcon className="aui-composer-cancel-icon size-3.5 fill-current" />
                  </Button>
                </ComposerPrimitive.Cancel>
              </AuiIf>
            </div>
          </div>
        </div>
      </ComposerPrimitive.AttachmentDropzone>
    </ComposerPrimitive.Root>
  );
};

const StudioThreadMessage: FC = () => {
  const { UserMessage, AssistantMessage } = useContext(ThreadComponentsContext);
  const role = useAuiState((s) => s.message.role);
  if (role === 'user') return UserMessage ? <UserMessage /> : null;
  if (role === 'assistant') return AssistantMessage ? <AssistantMessage /> : null;
  return null;
};

/**
 * 基于 @assistant-ui/react 官方 Primitives 与受保护元素的正式聊天应用容器。
 * 支持 UserMessage、AssistantMessage、Welcome、ComposerExtra 与原生 Quote 预览扩展。
 */
export const StudioThread: FC<StudioThreadProps> = ({
  components = {},
  autoFocus = true,
  allowAttachments = true,
  placeholder = '发送消息...',
  disabled = false,
  inputTestId,
  sendButtonTestId,
  cancelButtonTestId,
}) => {
  const isEmpty = useAuiState(isNewChatView);
  const { Welcome = DefaultWelcome } = components;

  return (
    <ThreadComponentsContext.Provider value={components}>
      <ThreadPrimitive.Root
        className="aui-root aui-thread-root bg-background @container flex h-full flex-col"
        style={{
          ['--thread-max-width' as string]: '44rem',
          ['--composer-bg' as string]:
            'color-mix(in oklab, var(--color-muted) 30%, transparent)',
          ['--composer-radius' as string]: '1rem',
          ['--composer-padding' as string]: '8px',
        }}
      >
        <ThreadPrimitive.Viewport
          turnAnchor="top"
          data-slot="aui_thread-viewport"
          className="relative flex flex-1 flex-col overflow-x-auto overflow-y-scroll scroll-smooth"
        >
          <div
            className={cn(
              'mx-auto flex w-full max-w-(--thread-max-width) flex-1 flex-col px-4 pt-4',
              isEmpty && 'justify-center',
            )}
          >
            <AuiIf condition={isNewChatView}>
              <Welcome />
            </AuiIf>
            <AuiIf condition={isHistoryLoadingView}>
              <ThreadHistorySkeleton />
            </AuiIf>

            <div
              data-slot="aui_message-group"
              className="mb-14 flex flex-col gap-y-6 empty:hidden"
            >
              <ThreadPrimitive.Messages>
                {() => <StudioThreadMessage />}
              </ThreadPrimitive.Messages>
            </div>

            <ThreadPrimitive.ViewportFooter
              className={cn(
                'aui-thread-viewport-footer bg-background flex flex-col gap-4 overflow-visible pb-4 md:pb-6',
                !isEmpty && 'sticky bottom-0 mt-auto rounded-t-(--composer-radius)',
              )}
            >
              <StudioScrollToBottom />
              <StudioComposer
                autoFocus={autoFocus}
                allowAttachments={allowAttachments}
                placeholder={placeholder}
                disabled={disabled}
                inputTestId={inputTestId}
                sendButtonTestId={sendButtonTestId}
                cancelButtonTestId={cancelButtonTestId}
              />
            </ThreadPrimitive.ViewportFooter>
          </div>
        </ThreadPrimitive.Viewport>
      </ThreadPrimitive.Root>
    </ThreadComponentsContext.Provider>
  );
};
