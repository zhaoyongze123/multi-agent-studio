import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AttachmentPrimitive,
  ComposerPrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
} from '@assistant-ui/react';
import {
  AlertCircle,
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  Eye,
  Loader2,
  Paperclip,
  Quote as QuoteIcon,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { ModelDefinitionDto, ModelRuntimeOptionsDto, ReasoningEffort } from '@studio/contracts';
import {
  inferFileFormatLabel,
  renderAttachmentIcon,
} from '@/components/composite/AttachmentItem';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatFileSize } from '@/lib/format-time';
import { loadComposerDraft, saveComposerDraft } from '@/components/blocks/ai-elements/chat-utils';
import { Magnetic } from '@/components/ui/upstream/motion-primitives/magnetic';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogImage,
  MorphingDialogTrigger,
} from '@/components/ui/upstream/motion-primitives/morphing-dialog';
import {
  ModelSelector,
  ModelSelectorContent,
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorInput,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorLogo,
  ModelSelectorName,
  ModelSelectorTrigger,
} from '@/components/ui/upstream/ai-elements/model-selector';
import { TextShimmer } from '@/components/ui/upstream/motion-primitives/text-shimmer';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useVisualViewportKeyboardOffset } from '@/hooks/useViewportMode';
import { MOTION_VARIANTS } from '@/lib/motion';
import type { ConversationQuote } from './conversation-helpers';

export interface ComposerDraft {
  text: string;
  files: File[];
  quote?: ConversationQuote;
}

export interface ComposerQuoteAction {
  setQuote: (quote: ConversationQuote) => boolean;
  clearQuote: () => void;
}

function isImageFile(name: string, mimeType?: string): boolean {
  const mime = (mimeType ?? '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
}

function ComposerAttachmentItem({ attachmentId }: { attachmentId: string }) {
  const att = useAuiState((s) => s.attachment);
  const attName = att?.name ?? '附件';
  const attMime = att?.contentType ?? att?.file?.type;
  const attFile = att?.file;
  const isImage = isImageFile(attName, attMime);
  const previewUrl = useMemo(() => {
    if (!isImage || !attFile) return null;
    return URL.createObjectURL(attFile);
  }, [isImage, attFile]);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    if (!previewUrl) {
      setImgLoaded(false);
      return;
    }
    setImgLoaded(false);
    const img = new window.Image();
    img.src = previewUrl;
    if (img.complete) {
      setImgLoaded(true);
    } else {
      img.onload = () => setImgLoaded(true);
      img.onerror = () => setImgLoaded(true);
    }
    return () => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const formatLabel = inferFileFormatLabel(attName, attMime) ?? '文件';
  const sizeLabel = attFile?.size ? formatFileSize(attFile.size) : null;

  return (
    <AttachmentPrimitive.Root asChild>
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        data-testid={`composer-attachment-${attachmentId}`}
        className="group relative inline-flex items-center pt-1 pr-1"
      >
        {isImage && previewUrl ? (
          <div className="relative" onClick={(e) => e.preventDefault()}>
            <MorphingDialog transition={{ type: 'spring', bounce: 0.05, duration: 0.25 }}>
              <MorphingDialogTrigger
                style={{ borderRadius: '10px' }}
                className={`block h-14 w-14 overflow-hidden border border-[var(--border)] bg-[var(--muted)]/40 transition-colors hover:border-[var(--primary)]/50 ${imgLoaded ? '' : 'animate-pulse'}`}
              >
                <MorphingDialogImage
                  src={previewUrl}
                  alt={attName}
                  className={`h-14 w-14 object-cover transition-opacity duration-200 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
                />
              </MorphingDialogTrigger>
              <MorphingDialogContainer>
                <MorphingDialogContent className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xl">
                  <MorphingDialogImage
                    src={previewUrl}
                    alt={attName}
                    className="max-h-[75vh] max-w-[85vw] rounded-xl object-contain"
                  />
                  <div className="px-2 pt-2 pb-1 text-xs text-[var(--muted-foreground)]">
                    {attName}
                  </div>
                  <MorphingDialogClose className="top-3 right-3 rounded-full bg-[var(--background)]/90 p-1 text-[var(--foreground)] shadow-sm" />
                </MorphingDialogContent>
              </MorphingDialogContainer>
            </MorphingDialog>
            <AttachmentPrimitive.Remove
              aria-label="移除附件"
              className="absolute -top-1.5 -right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] shadow-xs transition-colors hover:text-[var(--foreground)]"
            >
              <X className="h-2.5 w-2.5" />
            </AttachmentPrimitive.Remove>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-2.5 py-1.5 text-xs text-[var(--foreground)]">
            {renderAttachmentIcon(attName, attMime, 'h-4 w-4')}
            <div className="min-w-0">
              <div className="max-w-[160px] truncate font-medium leading-tight" title={attName}>
                <AttachmentPrimitive.Name />
              </div>
              <div className="text-[10px] leading-tight text-[var(--muted-foreground)]">
                {[formatLabel, sizeLabel].filter(Boolean).join(' · ')}
              </div>
            </div>
            <AttachmentPrimitive.Remove
              aria-label="移除附件"
              className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--background)] hover:text-[var(--foreground)]"
            >
              <X className="h-3 w-3" />
            </AttachmentPrimitive.Remove>
          </div>
        )}
      </motion.div>
    </AttachmentPrimitive.Root>
  );
}

export function ComposerDock({
  applicationId,
  activeConvId,
  readOnlyNotice,
  showSuggestions,
  suggestions,
  predictiveSuggestion = null,
  models = [],
  modelOptions,
  onModelOptionsChange,
  sending,
  isMainAgentStreaming,
  isRunActive,
  activeRunId,
  cancelling,
  isCancellingState,
  onCancelWorkflowRun,
  onRegisterRestoreDraft,
  onRegisterQuoteAction,
}: {
  applicationId: string;
  activeConvId: string | null;
  readOnlyNotice?: string | null;
  showSuggestions: boolean;
  suggestions: string[];
  predictiveSuggestion?: string | null;
  models?: ModelDefinitionDto[];
  modelOptions?: ModelRuntimeOptionsDto;
  onModelOptionsChange?: (next: ModelRuntimeOptionsDto) => void;
  sending: boolean;
  isMainAgentStreaming: boolean;
  isRunActive: boolean;
  activeRunId: string | null;
  cancelling: boolean;
  isCancellingState: boolean;
  onCancelWorkflowRun: () => void;
  onRegisterRestoreDraft: (fn: (draft: ComposerDraft) => void) => void;
  onRegisterQuoteAction: (actions: ComposerQuoteAction) => void;
}) {
  const aui = useAui();
  const composerText = useAuiState((s) => s.composer.text);
  const composerQuote = useAuiState((s) => s.composer.quote);
  const composerAttachments = useAuiState((s) => s.composer.attachments);
  const isReadOnly = Boolean(readOnlyNotice);
  const [isComposing, setIsComposing] = useState(false);
  const [dismissedSuggestion, setDismissedSuggestion] = useState<string | null>(null);
  const canSend =
    !isReadOnly &&
    (composerText.trim().length > 0 || composerAttachments.length > 0) &&
    !sending &&
    !isMainAgentStreaming;
  const normalizedPrediction = predictiveSuggestion?.trim() || null;

  useEffect(() => {
    setDismissedSuggestion(null);
  }, [normalizedPrediction]);

  const ghostSuffix =
    !isReadOnly &&
    !sending &&
    !isMainAgentStreaming &&
    !isComposing &&
    composerAttachments.length === 0 &&
    normalizedPrediction &&
    dismissedSuggestion !== normalizedPrediction
      ? composerText.length === 0
        ? normalizedPrediction
        : normalizedPrediction.startsWith(composerText) &&
            composerText.length < normalizedPrediction.length
          ? normalizedPrediction.slice(composerText.length)
          : null
      : null;
  const draftScopeKey = activeConvId ? `conv:${activeConvId}` : `new:${applicationId}`;
  const draftsByConvRef = useRef<Record<string, ComposerDraft>>({});
  const prevConvKeyRef = useRef<string>(draftScopeKey);
  const hydratedRef = useRef(false);
  const composerQuoteRef = useRef<ConversationQuote | undefined>(composerQuote);
  composerQuoteRef.current = composerQuote;
  const latestDraftRef = useRef<ComposerDraft>({ text: composerText, files: [] });
  latestDraftRef.current = {
    text: composerText,
    files: composerAttachments.map((a) => a.file).filter((f): f is File => Boolean(f)),
    ...(composerQuote ? { quote: composerQuote } : {}),
  };

  useEffect(() => {
    onRegisterRestoreDraft((draft: ComposerDraft) => {
      aui.composer().setText(draft.text);
      aui.composer().setQuote(
        draft.quote ? { text: draft.quote.text, messageId: draft.quote.messageId } : undefined,
      );
      for (const file of draft.files) {
        void aui
          .composer()
          .addAttachment(file)
          .catch(() => undefined);
      }
    });
  }, [aui, onRegisterRestoreDraft]);

  useEffect(() => {
    onRegisterQuoteAction({
      setQuote: (quote) => {
        const hadQuote = Boolean(composerQuoteRef.current);
        aui.composer().setQuote({ text: quote.text, messageId: quote.messageId });
        return hadQuote;
      },
      clearQuote: () => aui.composer().setQuote(undefined),
    });
  }, [aui, onRegisterQuoteAction]);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const saved = loadComposerDraft(draftScopeKey);
    if (saved.text && !latestDraftRef.current.text) {
      aui.composer().setText(saved.text);
    }
    if (saved.quote) {
      aui.composer().setQuote({
        text: saved.quote.text,
        messageId: saved.quote.messageId,
      });
    }
  }, [aui, draftScopeKey]);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    // 会话切换首帧仍持有旧会话文本，必须跳过，避免把旧草稿写到新会话 key 造成草稿串会话
    if (prevConvKeyRef.current !== draftScopeKey) return;
    saveComposerDraft(draftScopeKey, {
      text: composerText,
      ...(composerQuote ? { quote: composerQuote } : {}),
    });
  }, [draftScopeKey, composerText, composerQuote]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [composerText]);

  useEffect(() => {
    const nextKey = draftScopeKey;
    const prevKey = prevConvKeyRef.current;
    if (prevKey !== nextKey) {
      draftsByConvRef.current[prevKey] = {
        text: latestDraftRef.current.text,
        files: [...latestDraftRef.current.files],
        ...(latestDraftRef.current.quote ? { quote: latestDraftRef.current.quote } : {}),
      };
      saveComposerDraft(prevKey, {
        text: latestDraftRef.current.text,
        ...(latestDraftRef.current.quote ? { quote: latestDraftRef.current.quote } : {}),
      });
      prevConvKeyRef.current = nextKey;
      const persisted = draftsByConvRef.current[nextKey]
        ? null
        : loadComposerDraft(nextKey);
      const savedDraft: ComposerDraft =
        draftsByConvRef.current[nextKey] ?? {
          text: persisted?.text ?? '',
          files: [],
          ...(persisted?.quote ? { quote: persisted.quote } : {}),
        };
      if (savedDraft.text !== latestDraftRef.current.text) {
        aui.composer().setText(savedDraft.text);
      }
      // 引用随会话草稿切换：无草稿引用时显式清空，避免旧会话引用串入新会话
      aui.composer().setQuote(
        savedDraft.quote ? { text: savedDraft.quote.text, messageId: savedDraft.quote.messageId } : undefined,
      );
      void aui
        .composer()
        .clearAttachments()
        .then(async () => {
          for (const file of savedDraft.files) {
            await aui
              .composer()
              .addAttachment(file)
              .catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
  }, [draftScopeKey, aui]);

  const stopDisabled = cancelling || isCancellingState;
  const keyboardOffset = useVisualViewportKeyboardOffset();
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const selectedModel =
    models.find((m) => m.id === modelOptions?.modelId) ?? models[0] ?? null;
  const activeReasoning: ReasoningEffort =
    modelOptions?.reasoningEffort ?? selectedModel?.defaultParams?.reasoningEffort ?? 'medium';
  const visionEnabled =
    Boolean(selectedModel?.capabilities.vision) && modelOptions?.enableVision !== false;

  return (
    <div
      data-testid="composer-dock"
      style={keyboardOffset > 0 ? { paddingBottom: `${keyboardOffset + 8}px` } : undefined}
      className="bg-[var(--background)] px-2.5 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] transition-[padding] duration-150 sm:px-4 sm:py-2"
    >
      <div className="mx-auto w-full max-w-3xl space-y-1.5">
        <AnimatePresence initial={false}>
          {isRunActive && activeRunId && (
            <motion.div
              key="active-workflow-bar"
              variants={MOTION_VARIANTS.fadeSlideUp}
              initial="initial"
              animate="animate"
              exit="exit"
              data-testid="active-workflow-bar"
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-2.5 py-1.5 text-xs sm:px-3"
            >
              <div className="flex min-w-0 items-center gap-1.5 text-[var(--foreground)] sm:gap-2">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--primary)] motion-reduce:animate-none" />
                <span className="truncate">
                  <span className="hidden sm:inline">
                    <TextShimmer as="span">
                      后台工作流执行中，你可以继续向主 Agent 提问或追问概念
                    </TextShimmer>
                  </span>
                  <span className="sm:hidden">
                    <TextShimmer as="span">后台工作流执行中</TextShimmer>
                  </span>
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={stopDisabled}
                  data-testid="cancel-run-btn"
                  onClick={onCancelWorkflowRun}
                  className="interactive-surface h-6 gap-1 px-2 text-[11px]"
                >
                  <Square className="h-2.5 w-2.5" />
                  {stopDisabled ? '取消中...' : '停止'}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {readOnlyNotice && (
          <div
            data-testid="app-readonly-banner"
            className="flex items-center gap-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3 py-2 text-xs text-[var(--foreground)]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
            <span>{readOnlyNotice}</span>
          </div>
        )}

        {showSuggestions && !isReadOnly && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => aui.composer().setText(s)}
                className="interactive-surface inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-left text-[11px] text-[var(--muted-foreground)] hover:border-[var(--primary)]/50 hover:text-[var(--foreground)]"
              >
                <Sparkles className="h-3 w-3 shrink-0 text-[var(--primary)]" />
                <span className="truncate">{s}</span>
              </button>
            ))}
          </div>
        )}

        <div>
          <ComposerPrimitive.Root className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 shadow-xs transition-all duration-150 focus-within:border-[var(--primary)]/45 focus-within:ring-2 focus-within:ring-[var(--ring)]/20 sm:rounded-2xl sm:px-3">
          <div>
            <ComposerPrimitive.Quote
              data-testid="composer-quote-preview"
              className="mb-1.5 flex items-start justify-between gap-2 rounded-lg border-l-2 border-[var(--primary)]/70 bg-[var(--muted)]/60 px-2.5 py-1.5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-1.5">
                <QuoteIcon className="mt-0.5 h-3 w-3 shrink-0 text-[var(--primary)]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-medium text-[var(--primary)]">引用回答片段</div>
                  <ComposerPrimitive.QuoteText className="line-clamp-2 break-words text-[11px] leading-snug text-[var(--muted-foreground)]" />
                </div>
              </div>
              <ComposerPrimitive.QuoteDismiss
                data-testid="composer-quote-dismiss"
                aria-label="取消引用"
                title="取消引用"
                className="shrink-0 rounded p-0.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <X className="h-3.5 w-3.5" />
              </ComposerPrimitive.QuoteDismiss>
            </ComposerPrimitive.Quote>
          </div>

          <ComposerPrimitive.AttachmentDropzone className="space-y-1 rounded-xl transition-colors data-[dragging=true]:bg-[var(--primary)]/[0.04]">
            <div className="flex flex-wrap gap-1.5 empty:hidden">
              <ComposerPrimitive.Attachments>
                {({ attachment }) => (
                  <ComposerAttachmentItem key={attachment.id} attachmentId={attachment.id} />
                )}
              </ComposerPrimitive.Attachments>
            </div>

            <div className="relative">
              {ghostSuffix && normalizedPrediction && (
                <div
                  aria-hidden="true"
                  data-testid="composer-ghost-text"
                  onClick={() => aui.composer().setText(normalizedPrediction)}
                  className="pointer-events-auto absolute inset-x-0 top-0 z-20 flex cursor-pointer items-center gap-1.5 overflow-hidden px-0.5 py-0.5 text-sm leading-snug"
                >
                  <span className="min-w-0 truncate">
                    <span className="invisible whitespace-pre">{composerText}</span>
                    <span className="text-[var(--muted-foreground)]/60">{ghostSuffix}</span>
                  </span>
                  <kbd className="inline-flex shrink-0 items-center rounded border border-[var(--border)] bg-[var(--muted)]/80 px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--muted-foreground)]">
                    Tab
                  </kbd>
                </div>
              )}
              <ComposerPrimitive.Input
                ref={inputRef}
                data-testid="chat-input"
                rows={1}
                disabled={isReadOnly}
                placeholder={
                  isReadOnly
                    ? '该应用已停用或归档，仅支持查阅历史记录...'
                    : ghostSuffix
                      ? ''
                      : '输入业务任务指令，可拖拽或粘贴文件...'
                }
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={() => setIsComposing(false)}
                onKeyDown={(e) => {
                  if (isComposing || e.nativeEvent.isComposing || !ghostSuffix || !normalizedPrediction) {
                    return;
                  }
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    aui.composer().setText(normalizedPrediction);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setDismissedSuggestion(normalizedPrediction);
                  }
                }}
                onPaste={(e) => {
                  if (isReadOnly) return;
                  const files = Array.from(e.clipboardData?.files ?? []);
                  if (files.length === 0) return;
                  e.preventDefault();
                  for (const file of files) {
                    void aui
                      .composer()
                      .addAttachment(file)
                      .catch(() => undefined);
                  }
                }}
                className="relative z-10 min-h-[34px] max-h-36 w-full resize-none border-0 bg-transparent px-0.5 py-1 text-base leading-snug text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:py-0.5 sm:text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1">
                <ComposerPrimitive.AddAttachment asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={sending || isReadOnly}
                    data-testid="chat-add-attachment-btn"
                    aria-label="添加附件"
                    title="添加附件"
                    className="h-9 w-9 text-[var(--muted-foreground)] hover:text-[var(--foreground)] sm:h-7 sm:w-7"
                  >
                    <Paperclip className="h-4 w-4" />
                  </Button>
                </ComposerPrimitive.AddAttachment>

                {selectedModel && (
                  <div className="flex items-center gap-1">
                    <ModelSelector open={modelPickerOpen} onOpenChange={setModelPickerOpen}>
                      <ModelSelectorTrigger asChild>
                        <button
                          type="button"
                          data-testid="composer-model-selector"
                          disabled={isReadOnly}
                          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-transparent px-2 text-xs text-[var(--muted-foreground)] transition-colors hover:border-[var(--border)] hover:bg-[var(--accent)]/60 hover:text-[var(--foreground)] disabled:opacity-50"
                        >
                          {selectedModel.brand !== 'custom' && (
                            <ModelSelectorLogo
                              provider={
                                selectedModel.brand === 'qwen'
                                  ? 'alibaba'
                                  : selectedModel.brand
                              }
                            />
                          )}
                          <span className="max-w-[120px] truncate font-medium text-[var(--foreground)]">
                            {selectedModel.name}
                          </span>
                          {selectedModel.capabilities.reasoning && (
                            <span className="hidden items-center gap-0.5 text-[10px] text-[var(--primary)] sm:inline-flex">
                              <Brain className="h-3 w-3" />
                              {activeReasoning === 'low' ? '轻度' : activeReasoning === 'high' ? '深度' : '中度'}
                            </span>
                          )}
                          {visionEnabled && (
                            <span className="hidden items-center gap-0.5 text-[10px] text-[var(--primary)] sm:inline-flex">
                              <Eye className="h-3 w-3" />
                            </span>
                          )}
                          <ChevronDown className="h-3 w-3 opacity-60" />
                        </button>
                      </ModelSelectorTrigger>
                      <ModelSelectorContent
                        title={`模型选择（${selectedModel.source === 'workbench' ? 'Workbench' : 'Sandbox'}）`}
                      >
                        <ModelSelectorInput placeholder="搜索模型名称或供应商..." />
                        <ModelSelectorList>
                          <ModelSelectorEmpty>未找到匹配的可用模型</ModelSelectorEmpty>
                          <ModelSelectorGroup
                            heading={`模型选择（${selectedModel.source === 'workbench' ? 'Workbench' : 'Sandbox'}）`}
                          >
                            {models.map((m) => {
                              const active = m.id === selectedModel.id;
                              return (
                                <ModelSelectorItem
                                  key={m.id}
                                  value={`${m.name} ${m.providerName} ${m.id}`}
                                  data-testid={`model-option-${m.id}`}
                                  onSelect={() => {
                                    onModelOptionsChange?.({
                                      ...modelOptions,
                                      modelId: m.id,
                                      reasoningEffort: m.defaultParams?.reasoningEffort ?? 'medium',
                                      enableVision: m.capabilities.vision,
                                    });
                                    setModelPickerOpen(false);
                                  }}
                                >
                                  {m.brand !== 'custom' && (
                                    <ModelSelectorLogo
                                      provider={m.brand === 'qwen' ? 'alibaba' : m.brand}
                                    />
                                  )}
                                  <ModelSelectorName>{m.name}</ModelSelectorName>
                                  <span className="text-[10px] text-[var(--muted-foreground)]">
                                    {m.providerName} · {m.capabilities.vision ? '视觉' : '文本'}
                                    {m.capabilities.reasoning ? ' · 思考' : ''}
                                  </span>
                                  {active && <Check className="ml-auto h-3.5 w-3.5 text-[var(--primary)]" />}
                                </ModelSelectorItem>
                              );
                            })}
                          </ModelSelectorGroup>
                        </ModelSelectorList>
                      </ModelSelectorContent>
                    </ModelSelector>

                    {(selectedModel.capabilities.reasoning || selectedModel.capabilities.vision) && (
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            disabled={isReadOnly}
                            aria-label="模型能力参数"
                            title="模型能力参数"
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-transparent px-1.5 text-[11px] text-[var(--muted-foreground)] transition-colors hover:border-[var(--border)] hover:bg-[var(--accent)]/60 hover:text-[var(--foreground)] disabled:opacity-50"
                          >
                            <Sparkles className="h-3 w-3" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="w-60 space-y-2 p-2.5">
                          {selectedModel.capabilities.reasoning && (
                            <div>
                              <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">
                                思考程度
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {(['low', 'medium', 'high'] as const).map((level) => (
                                  <button
                                    key={level}
                                    type="button"
                                    onClick={() =>
                                      onModelOptionsChange?.({
                                        ...modelOptions,
                                        modelId: selectedModel.id,
                                        reasoningEffort: level,
                                      })
                                    }
                                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                                      activeReasoning === level
                                        ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                                        : 'bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                                    }`}
                                  >
                                    {level === 'low' ? '轻度' : level === 'high' ? '深度' : '中度'}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          {selectedModel.capabilities.vision && (
                            <label className="flex cursor-pointer items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                              <span>多模态视觉识别</span>
                              <Checkbox
                                checked={visionEnabled}
                                onCheckedChange={(checked) =>
                                  onModelOptionsChange?.({
                                    ...modelOptions,
                                    modelId: selectedModel.id,
                                    enableVision: Boolean(checked),
                                  })
                                }
                              />
                            </label>
                          )}
                        </PopoverContent>
                      </Popover>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <ThreadPrimitive.If running>
                  <ComposerPrimitive.Cancel asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      data-testid="cancel-turn-btn"
                      aria-label="停止回复"
                      title="停止回复 (Esc)"
                      className="h-9 w-9 shrink-0 rounded-full sm:h-7 sm:w-7"
                    >
                      <motion.span
                        initial={{ scale: 0.78, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.14 }}
                        className="inline-flex"
                      >
                        <Square className="h-3 w-3" />
                      </motion.span>
                    </Button>
                  </ComposerPrimitive.Cancel>
                </ThreadPrimitive.If>

                <ThreadPrimitive.If running={false}>
                  <Magnetic intensity={0.15} range={80}>
                    <ComposerPrimitive.Send asChild>
                      <Button
                        type="submit"
                        size="icon"
                        disabled={!canSend}
                        data-testid="chat-send-btn"
                        aria-label="发送"
                        title="发送 (Enter)"
                        className="h-9 w-9 shrink-0 rounded-full sm:h-7 sm:w-7"
                      >
                        <motion.span
                          initial={{ scale: 0.78, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ duration: 0.14 }}
                          className="inline-flex"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </motion.span>
                      </Button>
                    </ComposerPrimitive.Send>
                  </Magnetic>
                </ThreadPrimitive.If>
              </div>
            </div>
          </ComposerPrimitive.AttachmentDropzone>
        </ComposerPrimitive.Root>
        </div>
      </div>
    </div>
  );
}
