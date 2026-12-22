import { createContext } from 'react';
import type {
  ArtifactRefDto,
  ContextReferenceLocator,
  HumanTaskDto,
  MessageDto,
  MessageIntent,
  ResourceAvatarDto,
  SuggestedFollowup,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import type { MessageFeedbackRating } from '@/components/blocks/ai-elements/MessageActionBar';
import type { SourceCitationItem } from '@/components/blocks/ai-elements/chat-utils';
import type { AgentItem } from '@/lib/api';

export interface StudioMessageContextValue {
  applicationName: string;
  applicationAvatar?: ResourceAvatarDto | null;
  agentCatalog: Map<string, AgentItem>;
  messages: MessageDto[];
  messageById: Map<string, MessageDto>;
  lastAssistantMessageId: string | null;
  isBusy: boolean;
  isReadOnlyApp: boolean;
  activeRunId: string | null;
  streamDsl: WorkflowDSL | null;
  pendingHumanTasks: HumanTaskDto[];
  onFocusNode: (nodeId: string, runId: string, attempt?: number, invocationId?: string) => void;
  onInspectNode: (
    nodeId: string,
    runId: string,
    label?: string,
    attempt?: number,
    invocationId?: string,
  ) => void;
  onFocusEdge: (edgeId: string, runId: string) => void;
  onSelectArtifact: (
    artifact: ArtifactRefDto,
    runId: string,
    locator?: ContextReferenceLocator,
  ) => void;
  onDownloadArtifact: (artifact: ArtifactRefDto, runId: string) => void;
  onOpenTopology: (runId: string) => void;
  onAskCitation: (citation: SourceCitationItem) => void;
  onSuggestedFollowup: (followup: SuggestedFollowup) => void;
  onResolveHumanTask: (taskId: string, response: Record<string, unknown>) => Promise<void>;
  onOpenAttachmentTab: (attachment: import('@studio/contracts').AttachmentRefDto) => void;
  onRegenerateMessage: (assistantMessageId: string) => void;
  onResummarizeRun: (runId: string) => void;
  onRerunFromMessage: (assistantMessageId: string) => void;
  onFeedbackMessage: (messageId: string, rating: MessageFeedbackRating) => void;
  onSubmitClarification: (values: Record<string, string>) => void;
  onLocateMessage: (messageId: string) => void;
  onQuoteMessage: (quote: { text: string; messageId: string }) => void;
  onSelectionAction: (
    intent: MessageIntent,
    payload: { text: string; messageId: string; prompt: string },
  ) => Promise<void>;
  onRefreshConversation?: () => void;
}

export const StudioMessageContext = createContext<StudioMessageContextValue | null>(null);
