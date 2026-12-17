import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, MessageSquarePlus, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { ApplicationDto } from '@studio/contracts';
import { EmptyState } from '@/components/composite/EmptyState';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { studioApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useRuntimeStore } from '@/stores/runtime-store';
import { AgentReportCard } from './AgentReportCard';
import { ExecutionSidePanel } from './ExecutionSidePanel';

export interface ConversationWorkspaceProps {
  application: ApplicationDto;
  initialConversationId?: string;
  onConversationChange?: (conversationId: string) => void;
}

/**
 * 共享多轮对话协作工作台：
 * - 左侧：应用历史会话列表与新建对话
 * - 中间：用户消息与带 Agent 身份标识的流式协作汇报
 * - 右侧：可展开/收起的 ExecutionSidePanel，支持消息 <-> 节点 <-> 产物双向联动
 */
export function ConversationWorkspace({
  application,
  initialConversationId,
  onConversationChange,
}: ConversationWorkspaceProps) {
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState<string | null>(
    initialConversationId ?? null,
  );
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const selectedNodeId = useRuntimeStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useRuntimeStore((s) => s.setSelectedNodeId);

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
    }
  }, [initialConversationId]);

  const conversationsQuery = useQuery({
    queryKey: ['conversations', application.id],
    queryFn: () => studioApi.listConversations(application.id),
  });

  const conversationList = conversationsQuery.data?.conversations ?? [];

  useEffect(() => {
    if (!activeConvId && conversationList[0]) {
      setActiveConvId(conversationList[0].id);
    }
  }, [activeConvId, conversationList]);

  const detailQuery = useQuery({
    queryKey: ['conversation', activeConvId],
    queryFn: () => studioApi.getConversation(activeConvId!),
    enabled: Boolean(activeConvId),
  });

  const messages = detailQuery.data?.messages ?? [];

  useEffect(() => {
    const latestWithRun = [...messages].reverse().find((m) => m.runId);
    if (latestWithRun?.runId) {
      setActiveRunId(latestWithRun.runId);
    } else {
      setActiveRunId(null);
    }
  }, [activeConvId, messages.length]);

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks', activeRunId],
    queryFn: () => studioApi.listHumanTasks(activeRunId!),
    enabled: Boolean(activeRunId),
    refetchInterval: activeRunId ? 2500 : false,
  });

  async function handleNewConversation() {
    const created = await studioApi.createConversation(application.id, {
      title: '新对话',
    });
    setActiveConvId(created.id);
    setActiveRunId(null);
    setSelectedNodeId(null);
    onConversationChange?.(created.id);
    await queryClient.invalidateQueries({ queryKey: ['conversations', application.id] });
  }

  async function handleSend() {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        const created = await studioApi.createConversation(application.id, {
          title: content.slice(0, 40),
        });
        targetConvId = created.id;
        setActiveConvId(created.id);
        onConversationChange?.(created.id);
      }

      const res = await studioApi.sendMessage(targetConvId, { content });
      setDraft('');
      setActiveRunId(res.run.runId);
      setPanelOpen(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['conversation', targetConvId] }),
        queryClient.invalidateQueries({ queryKey: ['conversations', application.id] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发送消息失败');
    } finally {
      setSending(false);
    }
  }

  async function handleResolveHumanTask(
    taskId: string,
    response: Record<string, unknown>,
  ) {
    await studioApi.resolveHumanTask(taskId, response);
    toast.success('人工确认已提交');
    await queryClient.invalidateQueries({ queryKey: ['human-tasks', activeRunId] });
  }

  function handleSelectNode(nodeId: string, runId: string) {
    setActiveRunId(runId);
    setSelectedNodeId(nodeId);
    setPanelOpen(true);
  }

  function handleOpenTopology(runId: string) {
    setActiveRunId(runId);
    setPanelOpen(true);
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-[var(--background)]">
      {/* 左侧历史会话栏 */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--card)] md:flex">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2.5">
          <span className="truncate text-xs font-semibold text-[var(--foreground)]">
            历史会话
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleNewConversation}
            data-testid="new-conversation-btn"
            className="h-7 gap-1 px-2 text-xs"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            新对话
          </Button>
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
          {conversationList.map((conv) => (
            <button
              key={conv.id}
              type="button"
              onClick={() => {
                setActiveConvId(conv.id);
                setSelectedNodeId(null);
                onConversationChange?.(conv.id);
              }}
              className={cn(
                'w-full truncate rounded-md px-2.5 py-2 text-left text-xs transition-colors',
                activeConvId === conv.id
                  ? 'bg-[var(--accent)] font-medium text-[var(--accent-foreground)]'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]',
              )}
            >
              {conv.title}
            </button>
          ))}
          {conversationList.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-[var(--muted-foreground)]">
              暂无历史对话，发送首条消息即可开始
            </p>
          )}
        </div>
      </aside>

      {/* 中间对话区 */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-[var(--foreground)]">
              {application.name}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={panelOpen ? 'default' : 'outline'}
              size="sm"
              data-testid="toggle-topology-btn"
              onClick={() => setPanelOpen((o) => !o)}
              className="h-7 gap-1.5 text-xs"
            >
              <GitBranch className="h-3.5 w-3.5" />
              {panelOpen ? '收起拓扑' : '执行拓扑'}
            </Button>
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
              <Link to="/apps">全部应用</Link>
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <EmptyState
                title={`开始使用 ${application.name}`}
                description={application.description || '输入您的业务需求，多智能体团队将协同处理并实时汇报进度。'}
              />
            </div>
          ) : (
            messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[78%] rounded-lg bg-[var(--primary)] px-3.5 py-2.5 text-sm text-[var(--primary-foreground)]">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="max-w-[92%]">
                  <AgentReportCard
                    runId={msg.runId}
                    fallbackContent={msg.content}
                    isActiveRun={Boolean(msg.runId && msg.runId === activeRunId)}
                    selectedNodeId={selectedNodeId}
                    pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
                    onSelectNode={handleSelectNode}
                    onSelectArtifact={handleSelectNode}
                    onOpenTopology={handleOpenTopology}
                    onResolveHumanTask={handleResolveHumanTask}
                  />
                </div>
              ),
            )
          )}
        </div>

        <div className="border-t border-[var(--border)] bg-[var(--card)] p-3">
          <div className="flex items-end gap-2">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="输入业务任务指令（Enter 发送，Shift+Enter 换行）..."
              rows={2}
              data-testid="chat-input"
              className="min-h-[52px] resize-none text-sm"
            />
            <Button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending || !draft.trim()}
              data-testid="chat-send-btn"
              className="h-10 shrink-0 gap-1.5 px-4"
            >
              <Send className="h-4 w-4" />
              发送
            </Button>
          </div>
        </div>
      </section>

      {/* 右侧实时执行拓扑面板 */}
      {panelOpen && (
        <div className="flex min-h-0 w-[440px] shrink-0 flex-col lg:w-[520px]">
          <ExecutionSidePanel
            runId={activeRunId}
            onClose={() => setPanelOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
