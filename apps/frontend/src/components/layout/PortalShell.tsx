import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Layers,
  LayoutGrid,
  MessageSquare,
  MessageSquarePlus,
  Pin,
} from 'lucide-react';
import { Link, Outlet, useMatch, useNavigate } from 'react-router-dom';
import { ChatRuntimeProvider, useOptionalStudioChatRuntime } from '@/applications/chat/runtime/ChatRuntimeProvider';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { CommandDialog, type CommandItem } from '@/components/ui/command-dialog';
import { ThreadList } from '@/components/ui/upstream/assistant-ui/elements/thread-list.aui';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { studioApi } from '@/lib/api';
import { formatFullTimestamp } from '@/lib/format-time';
import { prefetchPortalRoutePath } from '@/applications/chat/route-loaders';
import { cn } from '@/lib/utils';
import { UserAccountMenu } from './UserAccountMenu.tsx';

interface PortalShellProps {
  dark: boolean;
  onToggleDark: () => void;
}

function PortalSidebar({ dark, onToggleDark }: PortalShellProps) {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const closeMobileSheet = () => {
    if (isMobile) setOpenMobile(false);
  };
  const navigate = useNavigate();
  const chatRuntime = useOptionalStudioChatRuntime();

  const chatMatch = useMatch('/apps/:appId/chat/:conversationId?');
  const activeAppId = chatMatch?.params.appId;

  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const appsQuery = useQuery({
    queryKey: ['applications', 'published'],
    queryFn: () => studioApi.listApplications('published'),
    enabled: !activeAppId,
    staleTime: 60_000,
  });

  const conversationsQuery = useQuery({
    queryKey: ['conversations', activeAppId],
    queryFn: () => studioApi.listConversations(activeAppId!),
    enabled: Boolean(activeAppId),
  });

  function handleNewChat() {
    if (!activeAppId) return;
    closeMobileSheet();
    // 预热创建（或复用当前应用唯一的空会话）：提前建立 SSE 连接，避免首次发送时消息事件丢失导致空白
    if (chatRuntime) {
      void chatRuntime.startNewConversation();
      return;
    }
    navigate(`/apps/${activeAppId}/chat`);
  }

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <Link
            to="/apps"
            onMouseEnter={() => prefetchPortalRoutePath('/apps')}
            className={cn(
              'flex h-8 items-center gap-2.5 rounded-md text-sm font-semibold tracking-tight text-[var(--foreground)] transition-colors hover:bg-[var(--sidebar-accent)]/60',
              collapsed ? 'justify-center px-0' : 'px-1.5',
            )}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs">
              <Layers className="h-3.5 w-3.5" />
            </span>
            {!collapsed && <span className="truncate">Multi-Agent</span>}
          </Link>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={!activeAppId} tooltip="应用广场">
                    <Link to="/apps" onClick={closeMobileSheet}>
                      <LayoutGrid className="h-4 w-4 shrink-0" />
                      {!collapsed && <span>应用广场</span>}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                {activeAppId && (
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      type="button"
                      data-testid="new-conversation-btn"
                      onClick={() => void handleNewChat()}
                      tooltip="新建对话"
                    >
                      <MessageSquarePlus className="h-4 w-4 shrink-0" />
                      {!collapsed && <span>新建对话</span>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {activeAppId ? (
            <SidebarGroup>
              <SidebarGroupLabel>历史会话</SidebarGroupLabel>
              {!collapsed && (
                <SidebarGroupContent>
                  <div className="studio-thread-list-no-new px-1 py-0.5">
                    <ThreadList />
                  </div>
                </SidebarGroupContent>
              )}
            </SidebarGroup>
          ) : (
            <SidebarGroup>
              <SidebarGroupLabel>常用应用</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {(appsQuery.data?.applications ?? []).slice(0, 5).map((app) => (
                    <SidebarMenuItem key={app.id}>
                      <SidebarMenuButton asChild tooltip={app.name}>
                        <Link to={`/apps/${app.id}/chat`} onClick={closeMobileSheet}>
                          <ResourceAvatar
                            avatar={app.avatar}
                            name={app.name}
                            fallbackIcon="layers"
                            size="xs"
                          />
                          {!collapsed && <span className="truncate">{app.name}</span>}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </SidebarContent>

        <SidebarFooter>
          <UserAccountMenu portal="workspace" dark={dark} onToggleDark={onToggleDark} />
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

      <CommandDialog
        open={commandOpen}
        onOpenChange={setCommandOpen}
        items={(() => {
          const list: CommandItem[] = [];
          if (activeAppId) {
            list.push({
              id: 'action-new-chat',
              group: '快捷操作',
              label: '新建对话',
              description: '在当前应用开启一轮新会话',
              icon: <MessageSquarePlus className="h-3.5 w-3.5" />,
              onSelect: () => void handleNewChat(),
            });
          }
          list.push({
            id: 'action-apps',
            group: '快捷操作',
            label: '前往应用广场',
            description: '浏览并切换已发布智能体应用',
            icon: <LayoutGrid className="h-3.5 w-3.5" />,
            onSelect: () => navigate('/apps'),
          });
          for (const conv of conversationsQuery.data?.conversations ?? []) {
            list.push({
              id: `conv-${conv.id}`,
              group: '历史会话',
              label: conv.title,
              description: formatFullTimestamp(conv.updatedAt),
              icon: conv.pinned ? (
                <Pin className="h-3.5 w-3.5 text-[var(--primary)]" />
              ) : (
                <MessageSquare className="h-3.5 w-3.5" />
              ),
              onSelect: () => {
                if (activeAppId) navigate(`/apps/${activeAppId}/chat/${conv.id}`);
              },
            });
          }
          return list;
        })()}
      />
    </>
  );
}

function PortalChatShellBody({
  appId,
  activeConvId,
  dark,
  onToggleDark,
}: {
  appId: string;
  activeConvId?: string;
  dark: boolean;
  onToggleDark: () => void;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <ChatRuntimeProvider
      appId={appId}
      initialConvId={activeConvId}
      onAfterNavigate={() => {
        if (isMobile) setOpenMobile(false);
      }}
    >
      <PortalSidebar dark={dark} onToggleDark={onToggleDark} />
      <SidebarInset>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </div>
      </SidebarInset>
    </ChatRuntimeProvider>
  );
}

/**
 * ChatGPT 风格用户端外壳：统一由 ChatRuntimeProvider 包裹侧边栏 ThreadList 与主聊天区域，消除双 Runtime 割裂。
 */
export function PortalShell({ dark, onToggleDark }: PortalShellProps) {
  const chatMatch = useMatch('/apps/:appId/chat/:conversationId?');
  const activeAppId = chatMatch?.params.appId;
  const activeConvId = chatMatch?.params.conversationId;

  return (
    <SidebarProvider>
      {activeAppId ? (
        <PortalChatShellBody
          appId={activeAppId}
          activeConvId={activeConvId}
          dark={dark}
          onToggleDark={onToggleDark}
        />
      ) : (
        <>
          <PortalSidebar dark={dark} onToggleDark={onToggleDark} />
          <SidebarInset>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <Outlet />
            </div>
          </SidebarInset>
        </>
      )}
    </SidebarProvider>
  );
}
