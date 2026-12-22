import { Bot } from 'lucide-react';
import { EmptyState } from '@/components/composite/EmptyState';
import { ErrorState } from '@/components/composite/ErrorState';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { PlaygroundChatPanel } from './components/PlaygroundChatPanel';
import { PlaygroundInspector } from './components/PlaygroundInspector';
import { PlaygroundToolbar } from './components/PlaygroundToolbar';
import { usePlaygroundController } from './components/usePlaygroundController';

/**
 * Sandbox Playground 页面入口：仅负责页面骨架与状态分支组装，
 * 会话状态、流式事件与对话运行时由 usePlaygroundController 持有，
 * 工具栏 / 聊天区 / 运行快照 Inspector 拆分为独立区块组件。
 */
export function SandboxPlaygroundPage() {
  const {
    agentsQuery,
    agents,
    selectedAgentId,
    selectedAgent,
    selectedModel,
    session,
    creatingSession,
    sending,
    isStreaming,
    expandedSkillId,
    toggleSkill,
    skillMap,
    messages,
    streamState,
    registerRestoreDraft,
    handleSelectAgent,
    handleClearSession,
    runtime,
    chatContextValue,
    latestAssistantMsg,
    allToolTraces,
  } = usePlaygroundController();

  if (agentsQuery.isError) {
    return (
      <div className="p-6">
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      </div>
    );
  }

  if (agentsQuery.isLoading) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="min-h-0 flex-1 w-full" />
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title="尚无可供调试的 Sandbox Agent"
          description="请先在「Agent 配置」页面创建一个 Agent。"
        />
      </div>
    );
  }

  return (
    <WorkspaceLayout
      className="bg-[var(--background)]"
      toolbar={
        <PlaygroundToolbar
          agents={agents}
          selectedAgentId={selectedAgentId}
          selectedModel={selectedModel}
          session={session}
          creatingSession={creatingSession}
          isStreaming={isStreaming}
          messagesCount={messages.length}
          onSelectAgent={handleSelectAgent}
          onClearSession={handleClearSession}
        />
      }
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        <PlaygroundChatPanel
          selectedAgentId={selectedAgentId}
          creatingSession={creatingSession}
          sending={sending}
          isStreaming={isStreaming}
          runtime={runtime}
          chatContextValue={chatContextValue}
          connectionState={streamState.connectionState}
          onReconnect={streamState.retry}
          registerRestoreDraft={registerRestoreDraft}
        />
        <PlaygroundInspector
          selectedAgent={selectedAgent}
          selectedModel={selectedModel}
          latestAssistantMsg={latestAssistantMsg}
          skillMap={skillMap}
          expandedSkillId={expandedSkillId}
          onToggleSkill={toggleSkill}
          allToolTraces={allToolTraces}
        />
      </div>
    </WorkspaceLayout>
  );
}
