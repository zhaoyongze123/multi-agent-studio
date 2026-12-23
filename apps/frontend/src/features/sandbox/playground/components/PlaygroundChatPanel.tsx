import type { AssistantRuntime } from '@assistant-ui/react';
import { StudioOfficialThread } from '@/applications/chat/upstream/StudioOfficialThread';
import { StudioRuntimeProvider } from '@/applications/chat/runtime/StudioRuntimeAssembly';
import {
  ConnectionStatusBanner,
  type ChatConnectionState,
} from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import {
  PlaygroundAssistantMessageRow,
  PlaygroundChatContext,
  PlaygroundUserMessageRow,
  type PlaygroundChatContextValue,
} from './PlaygroundChatContext';
import { PlaygroundDraftSync } from './PlaygroundDraftSync';
import { PlaygroundWelcome } from './PlaygroundWelcome';

interface PlaygroundChatPanelProps {
  selectedAgentId: string;
  creatingSession: boolean;
  sending: boolean;
  isStreaming: boolean;
  runtime: AssistantRuntime;
  chatContextValue: PlaygroundChatContextValue;
  connectionState: ChatConnectionState;
  onReconnect: () => void;
  registerRestoreDraft: (fn: (text: string) => void) => void;
}

/** 左侧统一 StudioOfficialThread 聊天区：挂载 Playground 运行时、草稿同步与流式连接状态 */
export function PlaygroundChatPanel({
  selectedAgentId,
  creatingSession,
  sending,
  isStreaming,
  runtime,
  chatContextValue,
  connectionState,
  onReconnect,
  registerRestoreDraft,
}: PlaygroundChatPanelProps) {
  return (
    <div className="flex min-h-0 flex-col overflow-hidden border-r border-[var(--border)] lg:col-span-8">
      <PlaygroundChatContext.Provider value={chatContextValue}>
        <StudioRuntimeProvider runtime={runtime}>
          <PlaygroundDraftSync
            agentId={selectedAgentId || 'default'}
            onRegisterRestoreDraft={registerRestoreDraft}
          />
          <ConnectionStatusBanner state={connectionState} onReconnect={onReconnect} />
          <div className="min-h-0 flex-1">
            <StudioOfficialThread
              autoFocus={false}
              allowAttachments={false}
              disabled={creatingSession || sending || isStreaming}
              placeholder="输入测试消息..."
              inputTestId="playground-input"
              sendButtonTestId="playground-send-btn"
              cancelButtonTestId="playground-stop-btn"
              components={{
                Welcome: PlaygroundWelcome,
                UserMessage: PlaygroundUserMessageRow,
                AssistantMessage: PlaygroundAssistantMessageRow,
              }}
            />
          </div>
        </StudioRuntimeProvider>
      </PlaygroundChatContext.Provider>
    </div>
  );
}
