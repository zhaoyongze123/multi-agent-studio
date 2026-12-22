import { useEffect, useRef, useState } from 'react';
import { useAui, useAuiState } from '@assistant-ui/react';
import type { ReasoningEffort } from '@studio/contracts';
import { Brain, Check, ChevronDown, Eye, Sparkles, Square } from 'lucide-react';
import { loadComposerDraft, saveComposerDraft } from '@/components/blocks/ai-elements/chat-utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
import type { ConversationQuote } from '../conversation-helpers';
import { type ComposerDraft, useChatSlotContext } from './chat-slot-context';

export function ComposerModelExtra() {
  const {
    application,
    activeConvId,
    isReadOnlyApp,
    isRunActive,
    cancelling,
    isCancellingState,
    models,
    modelOptions,
    onModelOptionsChange,
    onCancelWorkflowRun,
    onRegisterRestoreDraft,
    onRegisterQuoteAction,
  } = useChatSlotContext();

  const aui = useAui();
  const composerText = useAuiState((s) => s.composer.text);
  const composerQuote = useAuiState((s) => s.composer.quote);
  const composerAttachments = useAuiState((s) => s.composer.attachments);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);

  const draftScopeKey = activeConvId ? `conv:${activeConvId}` : `new:${application.id}`;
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
    onRegisterRestoreDraft((draft) => {
      aui.composer().setText(draft.text);
      aui.composer().setQuote(
        draft.quote ? { text: draft.quote.text, messageId: draft.quote.messageId } : undefined,
      );
      for (const file of draft.files) {
        void aui.composer().addAttachment(file).catch(() => undefined);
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

  useEffect(() => {
    if (prevConvKeyRef.current !== draftScopeKey) return;
    saveComposerDraft(draftScopeKey, {
      text: composerText,
      ...(composerQuote ? { quote: composerQuote } : {}),
    });
  }, [draftScopeKey, composerText, composerQuote]);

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
      const persisted = draftsByConvRef.current[nextKey] ? null : loadComposerDraft(nextKey);
      const savedDraft: ComposerDraft =
        draftsByConvRef.current[nextKey] ?? {
          text: persisted?.text ?? '',
          files: [],
          ...(persisted?.quote ? { quote: persisted.quote } : {}),
        };
      if (savedDraft.text !== latestDraftRef.current.text) {
        aui.composer().setText(savedDraft.text);
      }
      aui.composer().setQuote(
        savedDraft.quote
          ? { text: savedDraft.quote.text, messageId: savedDraft.quote.messageId }
          : undefined,
      );
      void aui
        .composer()
        .clearAttachments()
        .then(async () => {
          for (const file of savedDraft.files) {
            await aui.composer().addAttachment(file).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
  }, [draftScopeKey, aui]);

  const selectedModel = models.find((m) => m.id === modelOptions.modelId) ?? models[0] ?? null;
  const activeReasoning: ReasoningEffort =
    modelOptions.reasoningEffort ?? selectedModel?.defaultParams?.reasoningEffort ?? 'medium';
  const visionEnabled =
    Boolean(selectedModel?.capabilities.vision) && modelOptions.enableVision !== false;
  const stopDisabled = cancelling || isCancellingState;

  return (
    <div className="flex items-center gap-1">
      {selectedModel && (
        <>
          <ModelSelector open={modelPickerOpen} onOpenChange={setModelPickerOpen}>
            <ModelSelectorTrigger asChild>
              <button
                type="button"
                data-testid="composer-model-selector"
                disabled={isReadOnlyApp}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-transparent px-2 text-xs text-[var(--muted-foreground)] transition-colors hover:border-[var(--border)] hover:bg-[var(--accent)]/60 hover:text-[var(--foreground)] disabled:opacity-50"
              >
                {selectedModel.brand !== 'custom' && (
                  <ModelSelectorLogo
                    provider={selectedModel.brand === 'qwen' ? 'alibaba' : selectedModel.brand}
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
                          onModelOptionsChange({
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
                  disabled={isReadOnlyApp}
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
                    <div className="mb-1 text-[11px] text-[var(--muted-foreground)]">思考程度</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['low', 'medium', 'high'] as const).map((level) => (
                        <button
                          key={level}
                          type="button"
                          onClick={() =>
                            onModelOptionsChange({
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
                        onModelOptionsChange({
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
        </>
      )}

      {isRunActive && (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={stopDisabled}
          data-testid="cancel-run-btn"
          onClick={onCancelWorkflowRun}
          className="h-6 gap-1 px-2 text-[11px]"
        >
          <Square className="h-2.5 w-2.5" />
          {stopDisabled ? '取消中...' : '停止流程'}
        </Button>
      )}
    </div>
  );
}
