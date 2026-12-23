import { useQuery } from '@tanstack/react-query'
import { Workflow as WorkflowIcon } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar'
import { UserAccountMenu } from '@/components/layout/UserAccountMenu'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useProviderCapabilities } from '@/hooks/useProviderCapabilities'
import { studioApi } from '@/lib/api'
import { getAdminNavGroups, prefetchAdminRoute } from '../../../navigation'
import { useLayout } from '../../context/layout-provider'
import { useTheme } from '../../context/theme-provider'
import { NavGroup } from './nav-group'

export function AppSidebar() {
  const { collapsible, variant } = useLayout()
  const { resolvedTheme, setTheme } = useTheme()
  const { canManageUsers } = useCurrentUser()
  const { sandboxEnabled } = useProviderCapabilities()

  const tasksQuery = useQuery({
    queryKey: ['human-tasks', 'pending-summary'],
    queryFn: () => studioApi.listHumanTasks({ status: 'pending', summary: true }),
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  })

  const pendingCount = tasksQuery.data?.tasks.length ?? 0
  const navGroups = getAdminNavGroups({ canManageUsers, sandboxEnabled })

  return (
    <Sidebar collapsible={collapsible} data-variant={variant}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton className='h-12' asChild>
              <a href='/'>
                <div className='flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground'>
                  <WorkflowIcon className='size-4' />
                </div>
                <div className='grid flex-1 text-start text-sm leading-tight'>
                  <span className='truncate font-semibold'>Multi-Agent Studio</span>
                  <span className='truncate text-xs text-muted-foreground'>管理工作台</span>
                </div>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {navGroups.map((group) => (
          <NavGroup
            key={group.label}
            title={group.label}
            items={group.items.map((item) => ({
              title: item.label,
              url: item.to,
              icon: item.icon,
              exact: item.end,
              testId: item.testId,
              badge:
                item.showPendingBadge && pendingCount > 0
                  ? pendingCount
                  : undefined,
              onPrefetch: () => prefetchAdminRoute(item.to),
            }))}
          />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <UserAccountMenu
          portal='studio'
          dark={resolvedTheme === 'dark'}
          onToggleDark={() =>
            setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
          }
        />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
