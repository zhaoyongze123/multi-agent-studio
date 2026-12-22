import { lazy, Suspense, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AppShell } from './components/layout/AppShell.tsx';
import { PortalShell } from './components/layout/PortalShell.tsx';
import { ForbiddenState } from './components/composite/ForbiddenState.tsx';
import { Skeleton } from './components/ui/skeleton.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';
import { SandboxRouteGuard } from './features/sandbox/SandboxRouteGuard.tsx';
import { useCurrentUser } from './hooks/useCurrentUser.ts';
import { routeLoaders } from './lib/route-loaders.ts';

const DashboardPage = lazy(() =>
  routeLoaders.dashboard().then((m) => ({ default: m.DashboardPage })),
);
const WorkspacePage = lazy(() =>
  routeLoaders.workspace().then((m) => ({ default: m.WorkspacePage })),
);
const ApplicationsPage = lazy(() =>
  routeLoaders.applications().then((m) => ({ default: m.ApplicationsPage })),
);
const WorkflowsPage = lazy(() =>
  routeLoaders.workflows().then((m) => ({ default: m.WorkflowsPage })),
);
const StudioPage = lazy(() =>
  routeLoaders.studio().then((m) => ({ default: m.StudioPage })),
);
const ExecutionsPage = lazy(() =>
  routeLoaders.executions().then((m) => ({ default: m.ExecutionsPage })),
);
const LiveExecutionPage = lazy(() =>
  routeLoaders.liveExecution().then((m) => ({ default: m.LiveExecutionPage })),
);
const ReplayPage = lazy(() =>
  routeLoaders.replay().then((m) => ({ default: m.ReplayPage })),
);
const InboxPage = lazy(() =>
  routeLoaders.inbox().then((m) => ({ default: m.InboxPage })),
);
const AgentsPage = lazy(() =>
  routeLoaders.agents().then((m) => ({ default: m.AgentsPage })),
);
const ModelsManagementPage = lazy(() =>
  routeLoaders.models().then((m) => ({ default: m.ModelsManagementPage })),
);
const UsersPage = lazy(() =>
  routeLoaders.users().then((m) => ({ default: m.UsersPage })),
);
const SettingsPage = lazy(() =>
  routeLoaders.settings().then((m) => ({ default: m.SettingsPage })),
);
const AppsPortalPage = lazy(() =>
  routeLoaders.appsPortal().then((m) => ({ default: m.AppsPortalPage })),
);
const AppChatPage = lazy(() =>
  routeLoaders.appChat().then((m) => ({ default: m.AppChatPage })),
);
const SandboxAgentsPage = lazy(() =>
  routeLoaders.sandboxAgents().then((m) => ({ default: m.SandboxAgentsPage })),
);
const SandboxModelsPage = lazy(() =>
  routeLoaders.sandboxModels().then((m) => ({ default: m.SandboxModelsPage })),
);
const SandboxSkillsPage = lazy(() =>
  routeLoaders.sandboxSkills().then((m) => ({ default: m.SandboxSkillsPage })),
);
const SandboxConnectorsPage = lazy(() =>
  routeLoaders.sandboxConnectors().then((m) => ({ default: m.SandboxConnectorsPage })),
);
const SandboxPlaygroundPage = lazy(() =>
  routeLoaders.sandboxPlayground().then((m) => ({ default: m.SandboxPlaygroundPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6">
      <Skeleton className="h-7 w-48" />
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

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
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route element={<PortalShell dark={dark} onToggleDark={() => setDark((d) => !d)} />}>
              <Route path="/apps" element={<AppsPortalPage />} />
              <Route path="/apps/:appId/chat" element={<AppChatPage />} />
              <Route path="/apps/:appId/chat/:conversationId" element={<AppChatPage />} />
            </Route>
            <Route
              element={<StudioShellGuard dark={dark} onToggleDark={() => setDark((d) => !d)} />}
            >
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
              <Route path="/models" element={<ModelsManagementPage />} />
              <Route path="/users" element={<AdminOnlyUsersRoute />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/sandbox" element={<Navigate to="/sandbox/agents" replace />} />
              <Route
                path="/sandbox/agents"
                element={
                  <SandboxRouteGuard>
                    <SandboxAgentsPage />
                  </SandboxRouteGuard>
                }
              />
              <Route
                path="/sandbox/models"
                element={
                  <SandboxRouteGuard>
                    <SandboxModelsPage />
                  </SandboxRouteGuard>
                }
              />
              <Route
                path="/sandbox/skills"
                element={
                  <SandboxRouteGuard>
                    <SandboxSkillsPage />
                  </SandboxRouteGuard>
                }
              />
              <Route
                path="/sandbox/connectors"
                element={
                  <SandboxRouteGuard>
                    <SandboxConnectorsPage />
                  </SandboxRouteGuard>
                }
              />
              <Route
                path="/sandbox/playground"
                element={
                  <SandboxRouteGuard>
                    <SandboxPlaygroundPage />
                  </SandboxRouteGuard>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
        <Toaster position="bottom-right" richColors closeButton />
      </TooltipProvider>
    </MotionConfig>
  );
}
