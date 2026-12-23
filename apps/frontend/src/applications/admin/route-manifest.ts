import { lazy, type ComponentType } from 'react';
import {
  Activity,
  AppWindow,
  BookOpen,
  Bot,
  Cpu,
  History,
  Inbox,
  LayoutDashboard,
  MessageSquareCode,
  Play,
  Plug,
  Settings,
  Users,
  Workflow as WorkflowIcon,
  type LucideIcon,
} from 'lucide-react';

/**
 * 管理端路由访问级别：
 * - studio：登录后可访问 Studio 的账号（应用壳级守卫）
 * - admin：仅系统管理员可访问（如用户与权限）
 * - sandbox：需要后端 `/api/system/status` 声明 sandboxEnabled
 */
export type AdminRouteAccess = 'studio' | 'admin' | 'sandbox';

export interface AdminRouteNav {
  end?: boolean;
  showPendingBadge?: boolean;
  testId: string;
}

export interface AdminRouteEntry {
  id: string;
  path: string;
  /** 侧栏菜单名与顶栏面包屑页名的唯一来源 */
  label: string;
  /** 侧栏分组名与顶栏面包屑分组名的唯一来源 */
  group: string;
  icon: LucideIcon;
  loader: () => Promise<unknown>;
  Component: ComponentType;
  access: AdminRouteAccess;
  /** 仅出现在侧栏导航的路由声明 nav；详情/编辑路由不声明则只参与路由注册与面包屑 */
  nav?: AdminRouteNav;
}

function definePage(loader: () => Promise<unknown>, exportName: string) {
  const Component = lazy(async () => {
    const mod = (await loader()) as Record<string, unknown>;
    return { default: mod[exportName] as ComponentType };
  });
  return { loader, Component: Component as ComponentType };
}

const dashboardPage = definePage(() => import('@/features/dashboard/index.tsx'), 'DashboardPage');
const inboxPage = definePage(() => import('@/features/human-tasks/index.tsx'), 'InboxPage');
const workspacePage = definePage(() => import('@/features/workspace/index.tsx'), 'WorkspacePage');
const applicationsPage = definePage(
  () => import('@/features/applications/index.tsx'),
  'ApplicationsPage',
);
const workflowsPage = definePage(() => import('@/features/workflows/index.tsx'), 'WorkflowsPage');
const studioPage = definePage(() => import('@/features/studio/index.tsx'), 'StudioPage');
const agentsPage = definePage(() => import('@/features/agents/index.tsx'), 'AgentsPage');
const modelsPage = definePage(() => import('@/features/models/index.tsx'), 'ModelsManagementPage');
const executionsPage = definePage(
  () => import('@/features/executions/index.tsx'),
  'ExecutionsPage',
);
const liveExecutionPage = definePage(
  () => import('@/features/executions/index.tsx'),
  'LiveExecutionPage',
);
const replayPage = definePage(() => import('@/features/executions/index.tsx'), 'ReplayPage');
const usersPage = definePage(() => import('@/features/users/index.tsx'), 'UsersPage');
const settingsPage = definePage(() => import('@/features/settings/index.tsx'), 'SettingsPage');
const sandboxAgentsPage = definePage(
  () => import('@/features/sandbox/agents/index.tsx'),
  'SandboxAgentsPage',
);
const sandboxModelsPage = definePage(
  () => import('@/features/sandbox/models/index.tsx'),
  'SandboxModelsPage',
);
const sandboxSkillsPage = definePage(
  () => import('@/features/sandbox/skills/index.tsx'),
  'SandboxSkillsPage',
);
const sandboxConnectorsPage = definePage(
  () => import('@/features/sandbox/SandboxConnectorsPage.tsx'),
  'SandboxConnectorsPage',
);
const sandboxPlaygroundPage = definePage(
  () => import('@/features/sandbox/playground/index.tsx'),
  'SandboxPlaygroundPage',
);

/**
 * 管理端唯一路由清单：路由注册、侧栏菜单、顶栏面包屑、权限守卫与悬停预加载均由此派生。
 * 新增页面只修改本文件，禁止再回到 App.tsx / Header / AppSidebar / route-loaders 多处维护。
 */
export const ADMIN_ROUTES: AdminRouteEntry[] = [
  {
    id: 'dashboard',
    path: '/',
    label: '概览首页',
    group: '工作空间',
    icon: LayoutDashboard,
    access: 'studio',
    nav: { end: true, testId: 'nav-dashboard' },
    ...dashboardPage,
  },
  {
    id: 'inbox',
    path: '/inbox',
    label: '待办中心',
    group: '工作空间',
    icon: Inbox,
    access: 'studio',
    nav: { showPendingBadge: true, testId: 'nav-inbox' },
    ...inboxPage,
  },
  {
    id: 'workspace',
    path: '/workspace',
    label: '流程测试台',
    group: '工作空间',
    icon: MessageSquareCode,
    access: 'studio',
    nav: { testId: 'nav-workspace' },
    ...workspacePage,
  },
  {
    id: 'applications',
    path: '/applications',
    label: '应用管理',
    group: '应用与构建',
    icon: AppWindow,
    access: 'studio',
    nav: { testId: 'nav-applications' },
    ...applicationsPage,
  },
  {
    id: 'workflows',
    path: '/workflows',
    label: '流程中心',
    group: '应用与构建',
    icon: WorkflowIcon,
    access: 'studio',
    nav: { testId: 'nav-workflows' },
    ...workflowsPage,
  },
  {
    id: 'studio',
    path: '/studio/:workflowId',
    label: '流程设计器',
    group: '应用与构建',
    icon: WorkflowIcon,
    access: 'studio',
    ...studioPage,
  },
  {
    id: 'agents',
    path: '/agents',
    label: 'Agent 目录',
    group: '应用与构建',
    icon: Bot,
    access: 'studio',
    nav: { testId: 'nav-agents' },
    ...agentsPage,
  },
  {
    id: 'models',
    path: '/models',
    label: '模型管理',
    group: '应用与构建',
    icon: Cpu,
    access: 'studio',
    nav: { testId: 'nav-models' },
    ...modelsPage,
  },
  {
    id: 'executions',
    path: '/executions',
    label: '执行中心',
    group: '运行与治理',
    icon: Activity,
    access: 'studio',
    nav: { testId: 'nav-executions' },
    ...executionsPage,
  },
  {
    id: 'liveExecution',
    path: '/executions/:runId',
    label: '实时执行监控',
    group: '运行与治理',
    icon: Activity,
    access: 'studio',
    ...liveExecutionPage,
  },
  {
    id: 'replay',
    path: '/replay/:runId',
    label: '历史执行回放',
    group: '运行与治理',
    icon: History,
    access: 'studio',
    ...replayPage,
  },
  {
    id: 'users',
    path: '/users',
    label: '用户与权限',
    group: '运行与治理',
    icon: Users,
    access: 'admin',
    nav: { testId: 'nav-users' },
    ...usersPage,
  },
  {
    id: 'settings',
    path: '/settings',
    label: '系统设置',
    group: '运行与治理',
    icon: Settings,
    access: 'studio',
    nav: { testId: 'nav-settings' },
    ...settingsPage,
  },
  {
    id: 'sandboxAgents',
    path: '/sandbox/agents',
    label: 'Agent 配置',
    group: 'Native Agent 管理',
    icon: Bot,
    access: 'sandbox',
    nav: { testId: 'nav-sandbox-agents' },
    ...sandboxAgentsPage,
  },
  {
    id: 'sandboxModels',
    path: '/sandbox/models',
    label: '模型配置',
    group: 'Native Agent 管理',
    icon: Cpu,
    access: 'sandbox',
    nav: { testId: 'nav-sandbox-models' },
    ...sandboxModelsPage,
  },
  {
    id: 'sandboxSkills',
    path: '/sandbox/skills',
    label: 'Skills',
    group: 'Native Agent 管理',
    icon: BookOpen,
    access: 'sandbox',
    nav: { testId: 'nav-sandbox-skills' },
    ...sandboxSkillsPage,
  },
  {
    id: 'sandboxConnectors',
    path: '/sandbox/connectors',
    label: 'Connectors',
    group: 'Native Agent 管理',
    icon: Plug,
    access: 'sandbox',
    nav: { testId: 'nav-sandbox-connectors' },
    ...sandboxConnectorsPage,
  },
  {
    id: 'sandboxPlayground',
    path: '/sandbox/playground',
    label: 'Playground',
    group: 'Native Agent 管理',
    icon: Play,
    access: 'sandbox',
    nav: { testId: 'nav-sandbox-playground' },
    ...sandboxPlaygroundPage,
  },
];
