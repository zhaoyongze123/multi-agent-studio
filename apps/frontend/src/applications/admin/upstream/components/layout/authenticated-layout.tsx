import { Outlet, useLocation } from '@tanstack/react-router'
import { ForbiddenState } from '@/components/composite/ForbiddenState'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { cn } from '@/lib/utils'
import { AdminBreadcrumbs } from '../../../components/AdminBreadcrumbs'
import { resolveAdminBreadcrumbs } from '../../../navigation'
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
  const breadcrumbs = resolveAdminBreadcrumbs(pathname)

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
              '@container/content h-svh overflow-hidden',
              'peer-data-[variant=inset]:h-[calc(100svh-(var(--spacing)*4))]'
            )}
          >
            <Header data-testid='admin-header' className='h-12 border-b'>
              <AdminBreadcrumbs items={breadcrumbs} />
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
