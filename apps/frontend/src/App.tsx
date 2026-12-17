import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AppShell } from './components/layout/AppShell.tsx';
import { PortalShell } from './components/layout/PortalShell.tsx';
import { TooltipProvider } from './components/ui/tooltip.tsx';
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
import { WorkflowsPage } from './pages/WorkflowsPage.tsx';
import { WorkspacePage } from './pages/WorkspacePage.tsx';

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
          <Route element={<AppShell dark={dark} onToggleDark={() => setDark((d) => !d)} />}>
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
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="top-right" richColors closeButton />
    </TooltipProvider>
  );
}
