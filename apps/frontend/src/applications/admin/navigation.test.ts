import { describe, expect, it } from 'vitest';
import { ADMIN_ROUTES } from './route-manifest';
import {
  findAdminRoute,
  getAdminNavGroups,
  normalizePathname,
  resolveAdminCrumb,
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
      expect(resolveAdminCrumb(item.to)).toEqual({ group, label: item.label });
    }
    // 回归：侧栏已注册 /models，但旧 Header 缺少对应面包屑分支
    expect(resolveAdminCrumb('/models')).toEqual({ group: '应用与构建', label: '模型管理' });
  });

  it('matches detail routes to manifest entries and resolves crumbs', () => {
    expect(findAdminRoute('/studio/wf_1')?.id).toBe('studio');
    expect(findAdminRoute('/executions/run_1')?.id).toBe('liveExecution');
    expect(findAdminRoute('/replay/run_1')?.id).toBe('replay');
    expect(findAdminRoute('/executions')?.id).toBe('executions');
    expect(resolveAdminCrumb('/studio/wf_1')).toEqual({ group: '应用与构建', label: '流程设计器' });
    expect(resolveAdminCrumb('/executions/run_1')).toEqual({
      group: '运行与治理',
      label: '实时执行监控',
    });
    expect(resolveAdminCrumb('/replay/run_1')).toEqual({
      group: '运行与治理',
      label: '历史执行回放',
    });
    expect(resolveAdminCrumb('/workspace?workflowId=wf_1')).toEqual({
      group: '工作空间',
      label: '流程测试台',
    });
    expect(resolveAdminCrumb('/unknown')).toEqual({
      group: '工作空间',
      label: 'Multi-Agent Studio',
    });
  });

  it('gates sandbox nav by server capability and users nav by admin role', () => {
    const withoutSandbox = getAdminNavGroups({ canManageUsers: true, sandboxEnabled: false });
    expect(withoutSandbox.some((group) => group.label === 'Native Agent 管理')).toBe(false);

    const nonAdminItems = getAdminNavGroups({
      canManageUsers: false,
      sandboxEnabled: true,
    }).flatMap((group) => group.items);
    expect(nonAdminItems.some((item) => item.to === '/users')).toBe(false);
    expect(nonAdminItems.some((item) => item.to === '/sandbox/agents')).toBe(true);
  });

  it('preserves sidebar navigation test ids and path normalization', () => {
    const items = getAdminNavGroups({ canManageUsers: true, sandboxEnabled: true }).flatMap(
      (group) => group.items,
    );
    const testIds = Object.fromEntries(items.map((item) => [item.to, item.testId]));
    expect(testIds['/']).toBe('nav-dashboard');
    expect(testIds['/workflows']).toBe('nav-workflows');
    expect(testIds['/sandbox/agents']).toBe('nav-sandbox-agents');
    expect(normalizePathname('/studio/wf_1?tab=debug#top')).toBe('/studio/wf_1');
    expect(normalizePathname('')).toBe('/');
  });
});
