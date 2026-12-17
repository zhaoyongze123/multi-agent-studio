import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AppShell } from './components/layout/AppShell.tsx';
import { PortalShell } from './components/layout/PortalShell.tsx';
import { ForbiddenState } from './components/composite/ForbiddenState.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';
import { useCurrentUser } from './hooks/useCurrentUser.ts';
import { AgentsPage } from './pages/AgentsPage.tsx';
import { AppChatPage } from './pages/AppChatPage.tsx';
import { ApplicationsPage } from './pages/ApplicationsPage.tsx';
import { AppsPortalPage } from './pages/AppsPortalPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ExecutionsPage } from './pages/ExecutionsPage.tsx';
import { InboxPage } from './pages/InboxPage.tsx';
import { LiveExecutionPage } from './pages/LiveExecutionPage.tsx';
import { ReplayPage } from './pages/ReplayPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StudioPage } from './pages/StudioPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';
import { WorkflowsPage } from './pages/WorkflowsPage.tsx';
import { WorkspacePage } from './pages/WorkspacePage.tsx';

function StudioShellGuard({
  dark,
  onToggleDark,
}: {
  dark: boolean;
  onToggleDark: () => void;
}) {
  const { isLoading, canAccessStudio } = useCurrentUser();
  if (!isLoading && !canAccessStudio) {
    return (
      <div className="flex h-screen flex-col bg-[var(--background)]">
        <ForbiddenState />
      </div>
    );
  }
  return <AppShell dark={dark} onToggleDark={onToggleDark} />;
}

function AdminOnlyUsersRoute() {
  const { isLoading, canManageUsers } = useCurrentUser();
  if (!isLoading && !canManageUsers) {
    return (
      <ForbiddenState
        title="403 · 仅系统管理员可访问"
        description="用户与权限管理仅限系统管理员（admin）操作。"
        backTo="/"
        backLabel="返回概览首页"
      />
    );
  }
  return <UsersPage />;
}

export function App() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  return (
    <TooltipProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<PortalShell dark={dark} onToggleDark={() => setDark((d) => !d)} />}>
            <Route path="/apps" element={<AppsPortalPage />} />
            <Route path="/apps/:appId/chat" element={<AppChatPage />} />
            <Route path="/apps/:appId/chat/:conversationId" element={<AppChatPage />} />
          </Route>
          <Route element={<StudioShellGuard dark={dark} onToggleDark={() => setDark((d) => !d)} />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/workspace" element={<WorkspacePage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            <Route path="/workflows" element={<WorkflowsPage />} />
            <Route path="/studio/:workflowId" element={<StudioPage />} />
            <Route path="/executions" element={<ExecutionsPage />} />
            <Route path="/executions/:runId" element={<LiveExecutionPage />} />
            <Route path="/replay/:runId" element={<ReplayPage />} />
            <Route path="/inbox" element={<InboxPage />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/users" element={<AdminOnlyUsersRoute />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="bottom-right" richColors closeButton />
    </TooltipProvider>
  );
}
