/**
 * Centralized route-level dynamic import loaders shared by React.lazy and navigation hover prefetching.
 */
export const routeLoaders = {
  dashboard: () => import('@/pages/DashboardPage.tsx'),
  workspace: () => import('@/pages/WorkspacePage.tsx'),
  applications: () => import('@/pages/ApplicationsPage.tsx'),
  workflows: () => import('@/pages/WorkflowsPage.tsx'),
  studio: () => import('@/pages/StudioPage.tsx'),
  executions: () => import('@/pages/ExecutionsPage.tsx'),
  liveExecution: () => import('@/pages/LiveExecutionPage.tsx'),
  replay: () => import('@/pages/ReplayPage.tsx'),
  inbox: () => import('@/pages/InboxPage.tsx'),
  agents: () => import('@/pages/AgentsPage.tsx'),
  models: () => import('@/pages/ModelsManagementPage.tsx'),
  users: () => import('@/pages/UsersPage.tsx'),
  settings: () => import('@/pages/SettingsPage.tsx'),
  appsPortal: () => import('@/pages/AppsPortalPage.tsx'),
  appChat: () => import('@/pages/AppChatPage.tsx'),
  sandboxAgents: () => import('@/features/sandbox/SandboxAgentsPage.tsx'),
  sandboxModels: () => import('@/features/sandbox/SandboxModelsPage.tsx'),
  sandboxSkills: () => import('@/features/sandbox/SandboxSkillsPage.tsx'),
  sandboxConnectors: () => import('@/features/sandbox/SandboxConnectorsPage.tsx'),
  sandboxPlayground: () => import('@/features/sandbox/SandboxPlaygroundPage.tsx'),
} as const;

const prefetched = new Set<string>();

export function prefetchRoutePath(path: string): void {
  if (prefetched.has(path)) return;
  let loader: (() => Promise<unknown>) | undefined;
  if (path === '/') loader = routeLoaders.dashboard;
  else if (path === '/workspace') loader = routeLoaders.workspace;
  else if (path === '/applications') loader = routeLoaders.applications;
  else if (path === '/workflows') loader = routeLoaders.workflows;
  else if (path.startsWith('/studio/')) loader = routeLoaders.studio;
  else if (path === '/executions') loader = routeLoaders.executions;
  else if (path.startsWith('/executions/')) loader = routeLoaders.liveExecution;
  else if (path.startsWith('/replay/')) loader = routeLoaders.replay;
  else if (path === '/inbox') loader = routeLoaders.inbox;
  else if (path === '/agents') loader = routeLoaders.agents;
  else if (path === '/models') loader = routeLoaders.models;
  else if (path === '/users') loader = routeLoaders.users;
  else if (path === '/settings') loader = routeLoaders.settings;
  else if (path === '/apps') loader = routeLoaders.appsPortal;
  else if (path.startsWith('/apps/')) loader = routeLoaders.appChat;
  else if (path === '/sandbox/agents') loader = routeLoaders.sandboxAgents;
  else if (path === '/sandbox/models') loader = routeLoaders.sandboxModels;
  else if (path === '/sandbox/skills') loader = routeLoaders.sandboxSkills;
  else if (path === '/sandbox/connectors') loader = routeLoaders.sandboxConnectors;
  else if (path === '/sandbox/playground') loader = routeLoaders.sandboxPlayground;

  if (!loader) return;
  prefetched.add(path);
  void loader().catch(() => {
    prefetched.delete(path);
  });
}
