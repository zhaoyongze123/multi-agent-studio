import { describe, expect, it } from 'vitest';
import { ADMIN_ROUTES } from './route-manifest';
import {
  findAdminRoute,
  getAdminNavGroups,
  normalizePathname,
  resolveAdminBreadcrumbs,
  resolveAdminParent,
} from './navigation';

describe('admin route manifest', () => {
  it('registers unique ids and paths with labels and groups', () => {
    const ids = new Set(ADMIN_ROUTES.map((route) => route.id));
    const paths = new Set(ADMIN_ROUTES.map((route) => route.path));
    expect(ids.size).toBe(ADMIN_ROUTES.length);
    expect(paths.size).toBe(ADMIN_ROUTES.length);
    for (const route of ADMIN_ROUTES) {
      expect(route.label.trim().length).toBeGreaterThan(0);
      expect(route.group.trim().length).toBeGreaterThan(0);
    }
  });

  it('derives breadcrumb for every nav route consistently', () => {
    const navGroups = getAdminNavGroups({ canManageUsers: true, sandboxEnabled: true });
    const navItems = navGroups.flatMap((group) =>
      group.items.map((item) => ({ group: group.label, item })),
    );
    expect(navItems.length).toBe(ADMIN_ROUTES.filter((route) => route.nav).length);
    for (const { group, item } of navItems) {
      expect(resolveAdminBreadcrumbs(item.to)).toEqual([
        { id: `group:${group}`, label: group },
        { id: expect.any(String), label: item.label },
      ]);
    }
    expect(resolveAdminBreadcrumbs('/models')).toEqual([
      { id: 'group:资源管理', label: '资源管理' },
      { id: 'models', label: '模型管理' },
    ]);
    expect(resolveAdminBreadcrumbs('/agents')).toEqual([
      { id: 'group:资源管理', label: '资源管理' },
      { id: 'agents', label: 'Agent 管理' },
    ]);
  });

  it('matches detail routes and derives clickable parent hierarchy from manifest', () => {
    expect(findAdminRoute('/studio/wf_1')?.id).toBe('studio');
    expect(findAdminRoute('/executions/run_1')?.id).toBe('liveExecution');
    expect(findAdminRoute('/replay/run_1')?.id).toBe('replay');
    expect(findAdminRoute('/executions')?.id).toBe('executions');
    expect(findAdminRoute('/settings/runtime')?.id).toBe('settingsRuntime');
    expect(findAdminRoute('/workspace')).toBeUndefined();

    expect(resolveAdminBreadcrumbs('/studio/wf_1')).toEqual([
      { id: 'group:应用与构建', label: '应用与构建' },
      { id: 'workflows', label: '流程中心', to: '/workflows' },
      { id: 'studio', label: '流程设计器' },
    ]);
    expect(resolveAdminBreadcrumbs('/executions/run_1')).toEqual([
      { id: 'group:运行与治理', label: '运行与治理' },
      { id: 'executions', label: '执行中心', to: '/executions' },
      { id: 'liveExecution', label: '实时执行监控' },
    ]);
    expect(resolveAdminBreadcrumbs('/replay/run_1')).toEqual([
      { id: 'group:运行与治理', label: '运行与治理' },
      { id: 'executions', label: '执行中心', to: '/executions' },
      { id: 'replay', label: '历史执行回放' },
    ]);
    expect(resolveAdminBreadcrumbs('/settings/runtime')).toEqual([
      { id: 'group:系统设置', label: '系统设置' },
      { id: 'settingsRuntime', label: '平台接入' },
    ]);
    expect(resolveAdminBreadcrumbs('/unknown')).toEqual([
      { id: 'fallback', label: 'Multi-Agent Studio' },
    ]);
  });

  it('declares valid parentId chains for all drill-down routes', () => {
    const ids = new Map(ADMIN_ROUTES.map((route) => [route.id, route]));
    for (const route of ADMIN_ROUTES) {
      if (!route.parentId) continue;
      const parent = ids.get(route.parentId);
      expect(parent, `${route.id} parentId`).toBeDefined();
      expect(parent?.group).toBe(route.group);
      expect(route.nav).toBeUndefined();
    }
    expect(resolveAdminParent('/studio/wf_1')?.path).toBe('/workflows');
    expect(resolveAdminParent('/executions/run_1')?.path).toBe('/executions');
    expect(resolveAdminParent('/replay/run_1')?.path).toBe('/executions');
    expect(resolveAdminParent('/settings/runtime')).toBeUndefined();
    expect(resolveAdminParent('/executions')).toBeUndefined();
    expect(resolveAdminParent('/unknown')).toBeUndefined();
  });

  it('gates Native-only resource entries by server capability and users nav by admin role', () => {
    const groupsWithSandbox = getAdminNavGroups({ canManageUsers: true, sandboxEnabled: true });
    const groupLabels = groupsWithSandbox.map((group) => group.label);
    expect(groupLabels).toEqual(['工作台', '应用与构建', '资源管理', '运行与治理', '系统设置']);
    expect(groupLabels).not.toContain('Native Agent 管理');

    const resourceItems = groupsWithSandbox
      .find((group) => group.label === '资源管理')!
      .items.map((item) => item.to);
    expect(resourceItems).toEqual([
      '/agents',
      '/models',
      '/sandbox/skills',
      '/sandbox/connectors',
      '/sandbox/playground',
    ]);

    const withoutSandbox = getAdminNavGroups({ canManageUsers: true, sandboxEnabled: false });
    const withoutSandboxItems = withoutSandbox.flatMap((group) => group.items);
    // External 模式保留统一 Agent 管理（只读发现），隐藏 Native 专属的模型/Skills/Connectors/Playground
    expect(withoutSandboxItems.some((item) => item.to === '/agents')).toBe(true);
    expect(withoutSandboxItems.some((item) => item.to === '/models')).toBe(false);
    expect(withoutSandboxItems.some((item) => item.to === '/sandbox/skills')).toBe(false);
    expect(withoutSandboxItems.some((item) => item.to === '/sandbox/playground')).toBe(false);
    expect(withoutSandbox.some((group) => group.label === '资源管理')).toBe(true);

    const nonAdminItems = getAdminNavGroups({
      canManageUsers: false,
      sandboxEnabled: true,
    }).flatMap((group) => group.items);
    expect(nonAdminItems.some((item) => item.to === '/users')).toBe(false);
    expect(nonAdminItems.some((item) => item.to === '/agents')).toBe(true);
  });

  it('preserves sidebar navigation test ids and path normalization', () => {
    const items = getAdminNavGroups({ canManageUsers: true, sandboxEnabled: true }).flatMap(
      (group) => group.items,
    );
    const testIds = Object.fromEntries(items.map((item) => [item.to, item.testId]));
    expect(testIds['/']).toBe('nav-dashboard');
    expect(testIds['/workflows']).toBe('nav-workflows');
    expect(testIds['/agents']).toBe('nav-agents');
    expect(testIds['/models']).toBe('nav-models');
    expect(testIds['/sandbox/playground']).toBe('nav-sandbox-playground');
    expect(testIds['/settings']).toBe('nav-settings');
    expect(testIds['/settings/runtime']).toBe('nav-settings-platform');
    expect(testIds['/workspace']).toBeUndefined();
    expect(normalizePathname('/studio/wf_1?tab=debug#top')).toBe('/studio/wf_1');
    expect(normalizePathname('')).toBe('/');
  });
});
