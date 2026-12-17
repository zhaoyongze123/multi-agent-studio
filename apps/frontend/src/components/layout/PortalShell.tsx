import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  LayoutGrid,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { Link, Outlet, useMatch, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { FormDialog } from '@/components/composite/FormDialog';
import { Input } from '@/components/ui/input';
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

  const [searchTerm, setSearchTerm] = useState('');
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [renameTitle, setRenameTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(
    null,
  );

  const appsQuery = useQuery({
    queryKey: ['applications', 'published'],
    queryFn: () => studioApi.listApplications('published'),
  });

  const conversationsQuery = useQuery({
    queryKey: ['conversations', activeAppId],
    queryFn: () => studioApi.listConversations(activeAppId!),
    enabled: Boolean(activeAppId),
  });

  const filteredConversations = (conversationsQuery.data?.conversations ?? []).filter(
    (c) =>
      !searchTerm.trim() ||
      c.title.toLowerCase().includes(searchTerm.trim().toLowerCase()),
  );

  async function handleNewChat() {
    if (!activeAppId) return;
    const created = await studioApi.createConversation(activeAppId, { title: '新对话' });
    await queryClient.invalidateQueries({ queryKey: ['conversations', activeAppId] });
    navigate(`/apps/${activeAppId}/chat/${created.id}`);
  }

  async function handleRenameSubmit() {
    if (!renameTarget || !renameTitle.trim()) return;
    await studioApi.renameConversation(renameTarget.id, renameTitle.trim());
    toast.success('会话名称已更新');
    setRenameTarget(null);
    await queryClient.invalidateQueries({ queryKey: ['conversations', activeAppId] });
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget || !activeAppId) return;
    await studioApi.deleteConversation(deleteTarget.id);
    toast.success('已删除会话');
    const deletedId = deleteTarget.id;
    setDeleteTarget(null);
    await queryClient.invalidateQueries({ queryKey: ['conversations', activeAppId] });
    if (activeConvId === deletedId) {
      navigate(`/apps/${activeAppId}/chat`, { replace: true });
    }
  }

  return (
    <>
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
              {!collapsed && (
                <div className="px-2 pb-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    <Input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="搜索历史会话..."
                      data-testid="sidebar-history-search"
                      className="h-7 pl-7 text-xs"
                    />
                  </div>
                </div>
              )}
              <SidebarGroupContent>
                <SidebarMenu>
                  {filteredConversations.map((conv) => (
                    <SidebarMenuItem key={conv.id} className="group/conv relative">
                      <SidebarMenuButton
                        asChild
                        isActive={activeConvId === conv.id}
                        tooltip={conv.title}
                        className="pr-12"
                      >
                        <Link to={`/apps/${activeAppId}/chat/${conv.id}`}>
                          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                          {!collapsed && <span className="truncate">{conv.title}</span>}
                        </Link>
                      </SidebarMenuButton>
                      {!collapsed && (
                        <div className="absolute right-1 top-1 hidden items-center gap-0.5 group-hover/conv:flex">
                          <button
                            type="button"
                            aria-label={`重命名 ${conv.title}`}
                            data-testid={`rename-conv-${conv.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setRenameTarget({ id: conv.id, title: conv.title });
                              setRenameTitle(conv.title);
                            }}
                            className="rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--background)] hover:text-[var(--foreground)]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${conv.title}`}
                            data-testid={`delete-conv-${conv.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDeleteTarget({ id: conv.id, title: conv.title });
                            }}
                            className="rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--background)] hover:text-[var(--destructive)]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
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

      <FormDialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
        title="重命名会话"
        submitLabel="保存"
        size="sm"
        submitDisabled={!renameTitle.trim()}
        submitTestId="confirm-rename-conv-btn"
        onSubmit={() => void handleRenameSubmit()}
      >
        <Input
          value={renameTitle}
          onChange={(e) => setRenameTitle(e.target.value)}
          data-testid="rename-conv-input"
          placeholder="输入新的会话标题..."
        />
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="确认删除会话"
        description={`确定删除会话「${deleteTarget?.title ?? ''}」及其全部消息和附件吗？`}
        confirmLabel="确认删除"
        variant="destructive"
        confirmTestId="confirm-delete-conv-btn"
        onConfirm={() => handleDeleteConfirm()}
      />
    </>
  );
}

/**
 * ChatGPT 风格用户端外壳：消除冗余顶栏，由单页直接承载唯一页头 + SidebarTrigger。
 */
export function PortalShell({ dark, onToggleDark }: PortalShellProps) {
  return (
    <SidebarProvider>
      <PortalSidebar dark={dark} onToggleDark={onToggleDark} />
      <SidebarInset>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
