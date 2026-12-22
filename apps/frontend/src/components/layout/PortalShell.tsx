import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Layers,
  LayoutGrid,
  MessageSquare,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
} from 'lucide-react';
import { Link, Outlet, useMatch, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type { AttachmentRefDto, ConversationDto, MessageDto } from '@studio/contracts';
import { groupConversationsByTime } from '@/components/blocks/ai-elements/chat-utils';
import { AnimatedBackgroundIndicator } from '@/components/motion-primitives/animated-background';
import { TextMorph } from '@/components/motion-primitives/text-morph';
import { ConfirmDialog } from '@/components/composite/ConfirmDialog';
import { FormDialog } from '@/components/composite/FormDialog';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { CommandDialog, type CommandItem } from '@/components/ui/command-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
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
import { prefetchRoutePath } from '@/lib/route-loaders';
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
  const queryClient = useQueryClient();

  const chatMatch = useMatch('/apps/:appId/chat/:conversationId?');
  const activeAppId = chatMatch?.params.appId;
  const activeConvId = chatMatch?.params.conversationId;

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [commandOpen, setCommandOpen] = useState(false);
  const [openMenuConvId, setOpenMenuConvId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);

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

  const filteredConversations = useMemo(
    () =>
      (conversationsQuery.data?.conversations ?? []).filter(
        (c) =>
          !searchTerm.trim() ||
          c.title.toLowerCase().includes(searchTerm.trim().toLowerCase()),
      ),
    [conversationsQuery.data?.conversations, searchTerm],
  );

  const groupedConversations = useMemo(
    () => groupConversationsByTime(filteredConversations),
    [filteredConversations],
  );

  async function handleNewChat() {
    if (!activeAppId) return;
    const created = await studioApi.createConversation(activeAppId, { title: '新对话' });
    queryClient.setQueryData<{ conversations: ConversationDto[] }>(
      ['conversations', activeAppId],
      (old) => {
        const list = old?.conversations ?? [];
        if (list.some((c) => c.id === created.id)) return old;
        return { conversations: [created, ...list] };
      },
    );
    queryClient.setQueryData<{
      conversation: ConversationDto;
      messages: MessageDto[];
      attachments: AttachmentRefDto[];
    }>(['conversation', created.id], {
      conversation: created,
      messages: [],
      attachments: [],
    });
    navigate(`/apps/${activeAppId}/chat/${created.id}`);
    closeMobileSheet();
  }

  async function handleTogglePin(convId: string, nextPinned: boolean) {
    setOpenMenuConvId(null);
    const updated = await studioApi.updateConversation(convId, { pinned: nextPinned });
    queryClient.setQueryData<{ conversations: ConversationDto[] }>(
      ['conversations', activeAppId],
      (old) =>
        old
          ? { conversations: old.conversations.map((c) => (c.id === convId ? updated : c)) }
          : old,
    );
    toast.success(nextPinned ? '已置顶会话' : '已取消置顶');
  }

  async function handleRenameSubmit() {
    if (!renameTarget || !renameTitle.trim()) return;
    const targetId = renameTarget.id;
    const updated = await studioApi.updateConversation(targetId, { title: renameTitle.trim() });
    queryClient.setQueryData<{ conversations: ConversationDto[] }>(
      ['conversations', activeAppId],
      (old) =>
        old
          ? { conversations: old.conversations.map((c) => (c.id === targetId ? updated : c)) }
          : old,
    );
    queryClient.setQueryData<{
      conversation: ConversationDto;
      messages: MessageDto[];
      attachments: AttachmentRefDto[];
    }>(['conversation', targetId], (old) =>
      old ? { ...old, conversation: updated } : old,
    );
    toast.success('会话名称已更新');
    setRenameTarget(null);
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget || !activeAppId) return;
    const deletedId = deleteTarget.id;
    await studioApi.deleteConversation(deletedId);
    toast.success('已删除会话');
    setDeleteTarget(null);
    queryClient.setQueryData<{ conversations: ConversationDto[] }>(
      ['conversations', activeAppId],
      (old) =>
        old
          ? { conversations: old.conversations.filter((c) => c.id !== deletedId) }
          : old,
    );
    queryClient.removeQueries({ queryKey: ['conversation', deletedId] });
    if (activeConvId === deletedId) {
      navigate(`/apps/${activeAppId}/chat`, { replace: true });
    }
  }

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <Link
            to="/apps"
            onMouseEnter={() => prefetchRoutePath('/apps')}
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
                <div className="px-2 pb-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    <Input
                      ref={searchInputRef}
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="搜索历史会话 (⌘K)..."
                      data-testid="sidebar-history-search"
                      className="h-7 pl-7 text-xs"
                    />
                  </div>
                </div>
              )}
              <SidebarGroupContent>
                {conversationsQuery.isLoading ? (
                  !collapsed && (
                    <div className="space-y-1.5 px-2 py-1" aria-label="加载历史会话">
                      <Skeleton className="h-7 w-full rounded-md" />
                      <Skeleton className="h-7 w-5/6 rounded-md" />
                      <Skeleton className="h-7 w-4/5 rounded-md" />
                    </div>
                  )
                ) : groupedConversations.length === 0 ? (
                  !collapsed && (
                    <div className="px-3 py-4 text-center text-[11px] text-[var(--muted-foreground)]">
                      {searchTerm.trim() ? '未找到匹配的会话' : '暂无历史会话'}
                    </div>
                  )
                ) : (
                  <div className="space-y-2.5">
                    {groupedConversations.map((group) => (
                      <div key={group.key} data-testid={`conv-group-${group.key}`}>
                        {!collapsed && (
                          <div className="px-2.5 pb-1 text-[10px] font-medium text-[var(--muted-foreground)]">
                            {group.label}
                          </div>
                        )}
                        <SidebarMenu>
                          {group.items.map((conv) => {
                            const menuOpen = openMenuConvId === conv.id;
                            return (
                              <SidebarMenuItem key={conv.id} className="group/conv relative">
                                <HoverCard>
                                  <HoverCardTrigger>
                                    <SidebarMenuButton
                                      asChild
                                      isActive={activeConvId === conv.id}
                                      tooltip={conv.title}
                                      className={cn(
                                        'interactive-surface',
                                        activeConvId === conv.id &&
                                          'bg-transparent hover:bg-transparent',
                                        !collapsed && 'pr-8',
                                      )}
                                    >
                                      <Link
                                        to={`/apps/${activeAppId}/chat/${conv.id}`}
                                        title={conv.title}
                                        className="relative"
                                        onClick={closeMobileSheet}
                                        onMouseEnter={() => {
                                          void queryClient.prefetchQuery({
                                            queryKey: ['conversation', conv.id],
                                            queryFn: () => studioApi.getConversation(conv.id),
                                            staleTime: 20_000,
                                          });
                                        }}
                                      >
                                        <AnimatedBackgroundIndicator
                                          active={activeConvId === conv.id}
                                          layoutGroupId="portal-conv-active"
                                          className="bg-[var(--sidebar-accent)]"
                                        />
                                        {conv.pinned ? (
                                          <Pin className="relative z-10 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                                        ) : (
                                          <MessageSquare className="relative z-10 h-3.5 w-3.5 shrink-0" />
                                        )}
                                        {!collapsed &&
                                          (activeConvId === conv.id && !searchTerm.trim() ? (
                                            <TextMorph
                                              key={conv.id}
                                              as="span"
                                              className="relative z-10 truncate"
                                            >
                                              {conv.title}
                                            </TextMorph>
                                          ) : (
                                            <span className="relative z-10 truncate">
                                              {conv.title}
                                            </span>
                                          ))}
                                      </Link>
                                    </SidebarMenuButton>
                                  </HoverCardTrigger>
                                  {!collapsed && (
                                    <HoverCardContent side="right" className="space-y-1.5">
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="line-clamp-2 font-medium text-[var(--foreground)]">
                                          {conv.title}
                                        </div>
                                        {conv.pinned && (
                                          <Pin className="mt-0.5 h-3 w-3 shrink-0 text-[var(--primary)]" />
                                        )}
                                      </div>
                                      <div className="text-[11px] text-[var(--muted-foreground)]">
                                        更新于 {formatFullTimestamp(conv.updatedAt)}
                                      </div>
                                    </HoverCardContent>
                                  )}
                                </HoverCard>
                                {!collapsed && (
                                  <div
                                    className={cn(
                                      'absolute right-1 top-1 flex items-center transition-opacity',
                                      menuOpen
                                        ? 'opacity-100'
                                        : 'opacity-100 md:opacity-0 md:group-hover/conv:opacity-100 focus-within:opacity-100',
                                    )}
                                  >
                                    <DropdownMenu
                                      open={menuOpen}
                                      onOpenChange={(open) =>
                                        setOpenMenuConvId(open ? conv.id : null)
                                      }
                                    >
                                      <DropdownMenuTrigger asChild>
                                        <button
                                          type="button"
                                          aria-label={`更多操作 ${conv.title}`}
                                          data-testid={`conv-menu-${conv.id}`}
                                          className="rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--background)] hover:text-[var(--foreground)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                        >
                                          <MoreHorizontal className="h-3.5 w-3.5" />
                                        </button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent align="end" sideOffset={4} className="w-36">
                                        <DropdownMenuItem
                                          data-testid={`pin-conv-${conv.id}`}
                                          onClick={() =>
                                            void handleTogglePin(conv.id, !conv.pinned)
                                          }
                                        >
                                          {conv.pinned ? (
                                            <PinOff className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                                          ) : (
                                            <Pin className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                                          )}
                                          <span>{conv.pinned ? '取消置顶' : '置顶会话'}</span>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          data-testid={`rename-conv-${conv.id}`}
                                          onClick={() => {
                                            setOpenMenuConvId(null);
                                            setRenameTarget({ id: conv.id, title: conv.title });
                                            setRenameTitle(conv.title);
                                          }}
                                        >
                                          <Pencil className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                                          <span>重命名</span>
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          destructive
                                          data-testid={`delete-conv-${conv.id}`}
                                          onClick={() => {
                                            setOpenMenuConvId(null);
                                            setDeleteTarget({ id: conv.id, title: conv.title });
                                          }}
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                          <span>删除会话</span>
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                  </div>
                                )}
                              </SidebarMenuItem>
                            );
                          })}
                        </SidebarMenu>
                      </div>
                    ))}
                  </div>
                )}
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
