import { expect, test } from '@playwright/test';

test('Admin hierarchical breadcrumb supports clickable ancestors, refresh and browser history', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // 系统设置分组：通用设置与平台接入为同级资源入口，面包屑由真实路由派生
  await page.goto('/settings/runtime');
  const breadcrumb = page.getByTestId('admin-breadcrumb');
  await expect(breadcrumb).toContainText('系统设置');
  await expect(breadcrumb).toContainText('平台接入');
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('平台接入');
  await expect(breadcrumb.locator('a', { hasText: '系统设置' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '平台接入' })).toBeVisible();

  // 通过侧栏导航到通用设置，浏览器后退/前进/刷新保持真实路由
  await page.getByTestId('nav-settings').click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: '通用设置' })).toBeVisible();
  await expect(breadcrumb.locator('a', { hasText: '系统设置' })).toHaveCount(0);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('通用设置');

  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/runtime$/);
  await expect(page.getByRole('heading', { name: '平台接入' })).toBeVisible();

  await page.reload();
  await expect(breadcrumb).toContainText('平台接入');
  await page.goForward();
  await expect(page).toHaveURL(/\/settings$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/runtime$/);

  // 直接访问详情链接（无站内历史）：返回按钮兜底到真实上级路由
  await page.goto('/executions/run_nav_direct_probe');
  const execBreadcrumb = page.getByTestId('admin-breadcrumb');
  await expect(execBreadcrumb).toContainText('实时执行监控');
  await expect(execBreadcrumb.getByRole('link', { name: '执行中心' })).toHaveAttribute(
    'href',
    '/executions',
  );
  await page.getByTestId('admin-back-btn').click();
  await expect(page).toHaveURL(/\/executions$/);
  await expect(execBreadcrumb).toContainText('执行中心');

  await page.goto('/replay/run_nav_direct_probe');
  await expect(page.getByTestId('admin-breadcrumb')).toContainText('历史执行回放');
  await page.getByTestId('admin-back-btn').click();
  await expect(page).toHaveURL(/\/executions$/);

  await page.goto('/studio/wf_nav_direct_probe');
  await expect(page.getByTestId('admin-breadcrumb')).toContainText('流程设计器');
  await expect(
    page.getByTestId('admin-breadcrumb').getByRole('link', { name: '流程中心' }),
  ).toHaveAttribute('href', '/workflows');
  await page.getByTestId('admin-back-btn').click();
  await expect(page).toHaveURL(/\/workflows$/);

  // 窄屏保留当前页与无横向溢出，分组前缀隐藏
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings/runtime');
  const mobileCrumb = page.getByTestId('admin-breadcrumb');
  await expect(mobileCrumb).toContainText('平台接入');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );
});

test('Admin list drill-down preserves search, filter, pagination and scroll on return', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 260 });

  const listUrl = `/workflows?dt_q=${encodeURIComponent('出库')}&dt_status=${encodeURIComponent(
    JSON.stringify(['published']),
  )}&dt_size=20`;
  await page.goto(listUrl);

  const searchInput = page.getByPlaceholder('搜索流程...');
  await expect(searchInput).toHaveValue('出库');
  await expect(page.locator('button:has-text("已发布")').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: '流程中心' })).toBeVisible();

  const scroller = page.getByTestId('admin-page-scroll');
  await expect.poll(() => scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await scroller.evaluate((el) => {
    el.scrollTop = Math.min(24, el.scrollHeight - el.clientHeight);
  });
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const scrollBefore = await scroller.evaluate((el) => el.scrollTop);

  const studioLink = page.locator('a[href^="/studio/"]').first();
  await expect(studioLink).toBeVisible();
  await studioLink.click();
  await expect(page).toHaveURL(/\/studio\//);
  await expect(page).toHaveURL(/[?&]dt_q=/);

  // 返回按钮走站内历史：恢复列表查询状态与滚动位置
  await page.getByTestId('admin-back-btn').click();
  await expect(page).toHaveURL(/\/workflows\?/);
  await expect(searchInput).toHaveValue('出库');
  await expect(page.locator('button:has-text("已发布")').first()).toBeVisible();
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeCloseTo(scrollBefore, 0);

  // 前进到详情，再点击面包屑上级路径：同样透传查询状态并恢复滚动位置
  await page.goForward();
  await expect(page).toHaveURL(/\/studio\//);
  await page.getByTestId('admin-breadcrumb').getByRole('link', { name: '流程中心' }).click();
  await expect(page).toHaveURL(/\/workflows\?/);
  await expect(searchInput).toHaveValue('出库');
  await expect(page.locator('button:has-text("已发布")').first()).toBeVisible();
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});
