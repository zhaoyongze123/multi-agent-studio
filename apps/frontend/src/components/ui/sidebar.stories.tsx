import type { Meta, StoryObj } from '@storybook/react-vite';
import { LayoutGrid, MessageSquare, MessageSquarePlus, Pin } from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from './sidebar.tsx';

function SidebarStateDemo({ defaultOpen = true }: { defaultOpen?: boolean }) {
  const collapsed = !defaultOpen;
  return (
    <div className="h-[360px] w-full overflow-hidden rounded-lg border border-[var(--border)]">
      <SidebarProvider defaultOpen={defaultOpen}>
        <Sidebar>
          <SidebarHeader>
            <div className="flex h-8 items-center justify-between px-1">
              {!collapsed && (
                <span className="text-sm font-semibold text-[var(--foreground)]">Multi-Agent</span>
              )}
              <SidebarTrigger />
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton tooltip="应用广场">
                      <LayoutGrid className="h-4 w-4 shrink-0" />
                      {!collapsed && <span>应用广场</span>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton tooltip="新建对话">
                      <MessageSquarePlus className="h-4 w-4 shrink-0" />
                      {!collapsed && <span>新建对话</span>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>历史会话</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      isActive
                      tooltip="置顶：超长会话标题在展开时应当正确省略且不挤压左侧图标"
                      className={!collapsed ? 'pr-8' : undefined}
                    >
                      <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                      {!collapsed && (
                        <span className="truncate">
                          置顶：超长会话标题在展开时应当正确省略且不挤压左侧图标
                        </span>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      tooltip="出库批次核验与维护分析"
                      className={!collapsed ? 'pr-8' : undefined}
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                      {!collapsed && <span className="truncate">出库批次核验与维护分析</span>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <SidebarInset>
          <div className="flex h-full items-center justify-center text-xs text-[var(--muted-foreground)]">
            主对话区域
          </div>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}

const meta: Meta<typeof SidebarStateDemo> = {
  title: 'UI/Sidebar',
  component: SidebarStateDemo,
};

export default meta;
type Story = StoryObj<typeof SidebarStateDemo>;

export const Expanded: Story = {
  args: {
    defaultOpen: true,
  },
};

export const Collapsed: Story = {
  args: {
    defaultOpen: false,
  },
};
