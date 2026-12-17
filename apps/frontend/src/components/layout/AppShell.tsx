import { Outlet } from 'react-router-dom';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from './AppSidebar.tsx';
import { Header } from './Header.tsx';

interface AppShellProps {
  dark: boolean;
  onToggleDark: () => void;
}

/**
 * L4 AppShell: 迁移自 shadcn-admin AuthenticatedLayout + sidebar-07。
 */
export function AppShell({ dark, onToggleDark }: AppShellProps) {
  return (
    <SidebarProvider>
      <AppSidebar dark={dark} onToggleDark={onToggleDark} />
      <SidebarInset>
        <Header />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
