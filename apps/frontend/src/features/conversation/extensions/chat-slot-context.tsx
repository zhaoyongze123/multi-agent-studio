import { createContext, useContext } from 'react';
import type {
  ApplicationDto,
  ModelDefinitionDto,
  ModelRuntimeOptionsDto,
  SuggestedFollowup,
} from '@studio/contracts';
import type { ConversationQuote } from '../conversation-helpers';

export interface ComposerDraft {
  text: string;
  files: File[];
  quote?: ConversationQuote;
}

export interface ComposerQuoteAction {
  setQuote: (quote: ConversationQuote) => boolean;
  clearQuote: () => void;
}

export interface ChatSlotContextValue {
  application: ApplicationDto;
  activeConvId: string | null;
  configuredSuggestions: string[];
  latestSuggestedFollowups?: SuggestedFollowup[];
  isReadOnlyApp: boolean;
  readOnlyNotice: string | null;
  sending: boolean;
  isMainAgentStreaming: boolean;
  isRunActive: boolean;
  cancelling: boolean;
  isCancellingState: boolean;
  models: ModelDefinitionDto[];
  modelOptions: ModelRuntimeOptionsDto;
  onModelOptionsChange: (next: ModelRuntimeOptionsDto) => void;
  onSendPlainMessage: (prompt: string) => void;
  onCancelWorkflowRun: () => void;
  onRegisterRestoreDraft: (fn: (draft: ComposerDraft) => void) => void;
  onRegisterQuoteAction: (actions: ComposerQuoteAction) => void;
}

export const ChatSlotContext = createContext<ChatSlotContextValue | null>(null);

export function useChatSlotContext(): ChatSlotContextValue {
  const ctx = useContext(ChatSlotContext);
  if (!ctx) {
    throw new Error('useChatSlotContext must be used inside ChatSlotContext.Provider');
  }
  return ctx;
}
