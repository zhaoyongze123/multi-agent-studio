import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, LayoutGrid, MessageSquare, MessageSquarePlus } from 'lucide-react';
import { Link, Outlet, useMatch, useNavigate } from 'react-router-dom';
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
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { studioApi } from '@/lib/api';
import { UserAccountMenu } from './UserAccountMenu.tsx';

interface PortalShellProps {
  dark: boolean;
  onToggleDark: () => void;
}

function PortalSidebar({ dark, onToggleDark }: PortalShellProps) {
  const { state, isMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const chatMatch = useMatch('/apps/:appId/chat/:conversationId?');
  const activeAppId = chatMatch?.params.appId;
  const activeConvId = chatMatch?.params.conversationId;

  const appsQuery = useQuery({
    queryKey: ['applications', 'published'],
    queryFn: () => studioApi.listApplications('published'),
  });

  const conversationsQuery = useQuery({
    queryKey: ['conversations', activeAppId],
    queryFn: () => studioApi.listConversations(activeAppId!),
    enabled: Boolean(activeAppId),
  });

  async function handleNewChat() {
    if (!activeAppId) return;
    const created = await studioApi.createConversation(activeAppId, { title: '新对话' });
    await queryClient.invalidateQueries({ queryKey: ['conversations', activeAppId] });
    navigate(`/apps/${activeAppId}/chat/${created.id}`);
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center gap-2 px-1.5 text-sm font-semibold tracking-tight">
          <Bot className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          {!collapsed && <span className="truncate">Multi-Agent</span>}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={!activeAppId} tooltip="应用广场">
                  <Link to="/apps">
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
            <SidebarGroupContent>
              <SidebarMenu>
                {(conversationsQuery.data?.conversations ?? []).map((conv) => (
                  <SidebarMenuItem key={conv.id}>
                    <SidebarMenuButton
                      asChild
                      isActive={activeConvId === conv.id}
                      tooltip={conv.title}
                    >
                      <Link to={`/apps/${activeAppId}/chat/${conv.id}`}>
                        <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                        {!collapsed && <span className="truncate">{conv.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : (
          <SidebarGroup>
            <SidebarGroupLabel>常用应用</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {(appsQuery.data?.applications ?? []).slice(0, 5).map((app) => (
                  <SidebarMenuItem key={app.id}>
                    <SidebarMenuButton asChild tooltip={app.name}>
                      <Link to={`/apps/${app.id}/chat`}>
                        <Bot className="h-3.5 w-3.5 shrink-0" />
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
  );
}

/**
 * ChatGPT 风格用户端外壳：可折叠左侧边栏（应用广场 / 新建对话 / 历史会话 / 左下角 UserAccountMenu）。
 */
export function PortalShell({ dark, onToggleDark }: PortalShellProps) {
  return (
    <SidebarProvider>
      <PortalSidebar dark={dark} onToggleDark={onToggleDark} />
      <SidebarInset>
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--background)] px-3">
          <SidebarTrigger />
          <span className="text-xs font-medium text-[var(--muted-foreground)]">
            AI 协作工作空间
          </span>
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
