import { expect, test } from '@playwright/test';

const NAV_ROUTES: Array<{ testId: string; path: string; label: string }> = [
  { testId: 'nav-dashboard', path: '/', label: 'Dashboard' },
  { testId: 'nav-inbox', path: '/inbox', label: '待办中心' },
  { testId: 'nav-applications', path: '/applications', label: '应用管理' },
  { testId: 'nav-workflows', path: '/workflows', label: '流程中心' },
  { testId: 'nav-agents', path: '/agents', label: 'Agent 管理' },
  { testId: 'nav-models', path: '/models', label: '模型管理' },
  { testId: 'nav-sandbox-skills', path: '/sandbox/skills', label: 'Skills' },
  { testId: 'nav-sandbox-connectors', path: '/sandbox/connectors', label: 'Connectors' },
  { testId: 'nav-sandbox-playground', path: '/sandbox/playground', label: 'Playground' },
  { testId: 'nav-executions', path: '/executions', label: '执行中心' },
  { testId: 'nav-users', path: '/users', label: '用户与权限' },
  { testId: 'nav-settings', path: '/settings', label: '通用设置' },
  { testId: 'nav-settings-platform', path: '/settings/runtime', label: '平台接入' },
];

test('Admin route manifest keeps sidebar, URL and breadcrumb consistent', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  for (const route of NAV_ROUTES) {
    await page.goto(route.path);
    await page.getByTestId(route.testId).click();
    await expect(page).toHaveURL(new RegExp(`${route.path === '/' ? '/$' : `${route.path}$`}`));
    await expect(page.getByTestId('admin-header')).toContainText(route.label);
  }

  // 统一资源信息架构：单一入口与资源管理分组，不再保留重复的 Native Agent 管理导航
  const sidebarText = await page.locator('[data-slot="sidebar"]').innerText();
  for (const group of ['工作台', '应用与构建', '资源管理', '运行与治理', '系统设置']) {
    expect(sidebarText).toContain(group);
  }
  expect(sidebarText).not.toContain('Native Agent 管理');
  expect(sidebarText).not.toContain('流程测试台');

  await page.goto('/models');
  await expect(page.getByTestId('admin-header')).toContainText('资源管理');
  await expect(page.getByTestId('admin-header')).toContainText('模型管理');
  await expect(page.getByTestId('admin-breadcrumb')).toContainText('资源管理');

  // 历史入口重定向到统一资源管理页面
  await page.goto('/sandbox/models');
  await expect(page).toHaveURL(/\/models$/);
  await page.goto('/sandbox/agents');
  await expect(page).toHaveURL(/\/agents$/);
  await page.goto('/workspace');
  await expect(page).toHaveURL(/\/workflows$/);
});

test('Admin system settings only shows product runtime information', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: '通用设置' })).toBeVisible();
  const text = await page.locator('main').innerText();
  for (const banned of [
    '行锁',
    'Tailwind CSS v4',
    'shadcn-admin layout',
    'AI Elements TaskProgressList',
  ]) {
    expect(text).not.toContain(banned);
  }

  await page.goto('/settings/runtime');
  await expect(page.getByRole('heading', { name: '平台接入' })).toBeVisible();
});

test('Admin DataTable persists search state in URL', async ({ page }) => {
  await page.goto('/users');
  const search = page.getByPlaceholder('搜索用户名或 ID...');
  await search.fill('admin');
  await expect(page).toHaveURL(/[?&]dt_q=admin/);
  await page.reload();
  await expect(search).toHaveValue('admin');
});
