import { Outlet, useLocation } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { ForbiddenState } from '@/components/composite/ForbiddenState'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { cn } from '@/lib/utils'
import { resolveAdminCrumb } from '../../../navigation'
import { LayoutProvider } from '../../context/layout-provider'
import { SearchProvider } from '../../context/search-provider'
import { getCookie } from '../../lib/cookies'
import { Search } from '../search'
import { SkipToMain } from '../skip-to-main'
import { ThemeSwitch } from '../theme-switch'
import { AppSidebar } from './app-sidebar'
import { Header } from './header'

type AuthenticatedLayoutProps = {
  children?: React.ReactNode
}

export function AuthenticatedLayout({ children }: AuthenticatedLayoutProps) {
  const defaultOpen = getCookie('sidebar_state') !== 'false'
  const { isLoading, canAccessStudio } = useCurrentUser()
  const pathname = useLocation({ select: (location) => location.pathname })
  const crumb = resolveAdminCrumb(pathname)

  if (!isLoading && !canAccessStudio) {
    return (
      <div className='flex h-screen flex-col bg-background'>
        <ForbiddenState />
      </div>
    )
  }

  return (
    <SearchProvider>
      <LayoutProvider>
        <SidebarProvider defaultOpen={defaultOpen}>
          <SkipToMain />
          <AppSidebar />
          <SidebarInset
            className={cn(
              '@container/content',
              'has-data-[layout=fixed]:h-svh',
              'peer-data-[variant=inset]:has-data-[layout=fixed]:h-[calc(100svh-(var(--spacing)*4))]'
            )}
          >
            <Header data-testid='admin-header' className='h-12 border-b'>
              <div className='flex min-w-0 items-center gap-1.5 text-xs'>
                <span className='hidden truncate text-muted-foreground sm:inline'>
                  {crumb.group}
                </span>
                <ChevronRight className='hidden size-3.5 shrink-0 text-muted-foreground sm:inline' />
                <span className='truncate font-medium text-foreground'>
                  {crumb.label}
                </span>
              </div>
              <div className='ms-auto flex items-center gap-2'>
                <Search placeholder='搜索页面...' />
                <ThemeSwitch />
              </div>
            </Header>
            <div
              id='content'
              className='flex min-h-0 flex-1 flex-col overflow-hidden'
            >
              {children ?? <Outlet />}
            </div>
          </SidebarInset>
        </SidebarProvider>
      </LayoutProvider>
    </SearchProvider>
  )
}
