import { expect, test } from '@playwright/test';

const NAV_ROUTES: Array<{ testId: string; path: string; label: string }> = [
  { testId: 'nav-dashboard', path: '/', label: '概览首页' },
  { testId: 'nav-workspace', path: '/workspace', label: '流程测试台' },
  { testId: 'nav-applications', path: '/applications', label: '应用管理' },
  { testId: 'nav-workflows', path: '/workflows', label: '流程中心' },
  { testId: 'nav-agents', path: '/agents', label: 'Agent 目录' },
  { testId: 'nav-models', path: '/models', label: '模型管理' },
  { testId: 'nav-executions', path: '/executions', label: '执行中心' },
  { testId: 'nav-users', path: '/users', label: '用户与权限' },
  { testId: 'nav-settings', path: '/settings', label: '系统设置' },
];

test('Admin route manifest keeps sidebar, URL and breadcrumb consistent', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  for (const route of NAV_ROUTES) {
    await page.goto(route.path);
    await page.getByTestId(route.testId).click();
    await expect(page).toHaveURL(new RegExp(`${route.path === '/' ? '/$' : `${route.path}$`}`));
    await expect(page.getByTestId('admin-header')).toContainText(route.label);
  }

  // 回归：侧栏已注册 /models，旧顶栏曾缺少对应面包屑
  await page.goto('/models');
  await expect(page.getByTestId('admin-header')).toContainText('应用与构建');
  await expect(page.getByTestId('admin-header')).toContainText('模型管理');
});

test('Admin system settings only shows product runtime information', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: '平台连通性' })).toBeVisible();
  const text = await page.locator('main').innerText();
  for (const banned of [
    '行锁',
    'Tailwind CSS v4',
    'shadcn-admin layout',
    'AI Elements TaskProgressList',
  ]) {
    expect(text).not.toContain(banned);
  }
});

test('Admin DataTable persists search state in URL', async ({ page }) => {
  await page.goto('/users');
  const search = page.getByPlaceholder('搜索用户名或 ID...');
  await search.fill('admin');
  await expect(page).toHaveURL(/[?&]dt_q=admin/);
  await page.reload();
  await expect(search).toHaveValue('admin');
});
