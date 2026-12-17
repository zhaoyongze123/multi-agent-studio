import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { DashboardSnapshot } from '../../packages/contracts/dist/index.js';

const screenshotDir = path.resolve(import.meta.dirname, 'screenshots');
const stamp = '2026-12-17T03:00:00.000Z';
const fixture: DashboardSnapshot = {
  asOf: stamp,
  counts: { pendingTasks: 58, activeRuns: 7, failedStartedLast24h: 2, publishedWorkflows: 1 },
  pendingTasks: [{ taskId: 'fixture-task', runId: 'fixture-waiting', workflowName: '供应链核验', nodeLabel: '人工核对差异', createdAt: stamp }],
  publishedWorkflows: [{ workflowId: 'fixture-flow', name: '供应链核验', description: '取数、计算、核验与发起审批', versionNumber: 3 }],
  recentRuns: [
    { runId: 'fixture-failed', workflowName: '供应链核验', versionNumber: 3, status: 'failed', startedAt: stamp, finishedAt: stamp },
    { runId: 'fixture-completed', workflowName: '采购复核', versionNumber: 2, status: 'completed', startedAt: stamp, finishedAt: stamp },
  ],
};
const empty: DashboardSnapshot = {
  asOf: stamp,
  counts: { pendingTasks: 0, activeRuns: 0, failedStartedLast24h: 0, publishedWorkflows: 0 },
  pendingTasks: [], publishedWorkflows: [], recentRuns: [],
};

test.beforeAll(() => fs.mkdirSync(screenshotDir, { recursive: true }));

test('Dashboard real API and published workflow entry', async ({ page }) => {
  const response = await page.request.get('/api/dashboard');
  expect(response.ok()).toBeTruthy();
  const data = (await response.json()) as DashboardSnapshot;
  expect(data.counts.publishedWorkflows).toBeGreaterThan(0);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '概览首页' })).toBeVisible();
  await expect(page.getByTestId('dashboard-count-pending')).toHaveText(String(data.counts.pendingTasks));
  const workflow = data.publishedWorkflows.find((wf) => wf.name === '出库数据计算与维护审批流程') ?? data.publishedWorkflows[0]!;
  const launch = page.getByRole('link', { name: `发起任务：${workflow.name}`, exact: true });
  await expect(launch).toHaveAttribute('href', `/workspace?workflowId=${encodeURIComponent(workflow.workflowId)}`);
  await page.screenshot({ path: path.join(screenshotDir, 'dashboard-real-api.png') });
  await launch.click();
  await expect(page).toHaveURL(new RegExp('/workspace\\?workflowId='));
  await expect(page.getByTestId('workspace-workflow-select')).toBeVisible();
});

test('Dashboard attention ordering, business labels, keyboard and narrow dark layout', async ({ page }) => {
  await page.route('**/api/dashboard', (route) => route.fulfill({ json: fixture }));
  await page.goto('/');
  await expect(page.getByTestId('dashboard-count-pending')).toHaveText('58');
  await expect(page.getByTestId('dashboard-count-active')).toHaveText('7');
  await expect(page.getByTestId('dashboard-count-failed')).toHaveText('2');
  await expect(page.getByTestId('dashboard-pending-list')).toContainText('人工核对差异');
  await expect(page.getByTestId('dashboard-runs-list')).toContainText('执行完成');
  await expect(page.getByTestId('dashboard-runs-list')).not.toContainText('fixture-failed');
  await expect(page.getByTestId('dashboard-pending-list').getByRole('link')).toHaveAttribute('href', '/executions/fixture-waiting');
  await expect(page.getByTestId('dashboard-workflows-list').getByRole('link')).toHaveAttribute('href', '/workspace?workflowId=fixture-flow');
  const refresh = page.getByRole('button', { name: '刷新', exact: true });
  await refresh.focus();
  await expect(refresh).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '发起任务', exact: true })).toBeFocused();
  await page.screenshot({ path: path.join(screenshotDir, 'dashboard-populated.png') });

  await page.setViewportSize({ width: 900, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('user-account-menu-trigger').click();
  await page.getByRole('button', { name: '切换深色模式' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const content = page.getByRole('heading', { name: '概览首页' });
  await expect(content).toBeVisible();
  const overflow = await page.evaluate(() => {
    const el = document.querySelector('h1')?.closest('.overflow-auto');
    return el ? el.scrollWidth > el.clientWidth + 1 : true;
  });
  expect(overflow).toBe(false);
  await page.screenshot({ path: path.join(screenshotDir, 'dashboard-dark-compact.png') });
});

test('Dashboard refresh failure keeps last successful data, then recovers to real empty state', async ({ page }) => {
  let response: DashboardSnapshot | null = fixture;
  await page.route('**/api/dashboard', (route) => response
    ? route.fulfill({ json: response })
    : route.fulfill({ status: 503, body: 'private server detail' }));
  await page.goto('/');
  await expect(page.getByTestId('dashboard-count-pending')).toHaveText('58');
  response = null;
  await page.getByRole('button', { name: '刷新', exact: true }).click();
  await expect(page.getByText('首页更新失败，以下为上次成功获取的数据')).toBeVisible();
  await expect(page.getByTestId('dashboard-count-pending')).toHaveText('58');
  await expect(page.getByText('private server detail')).toHaveCount(0);
  await page.screenshot({ path: path.join(screenshotDir, 'dashboard-stale-error.png') });

  response = empty;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByTestId('dashboard-count-pending')).toHaveText('0');
  await expect(page.getByText('暂无可发起的业务流程')).toBeVisible();
  await expect(page.getByText('暂无待人工处理的任务')).toBeVisible();
  await expect(page.getByText('还没有执行记录')).toBeVisible();
  await page.screenshot({ path: path.join(screenshotDir, 'dashboard-empty.png') });
});

test('Dashboard initial error is not an empty state', async ({ page }) => {
  await page.route('**/api/dashboard', (route) => route.fulfill({ status: 503, body: 'private server detail' }));
  await page.goto('/');
  await expect(page.getByText('无法加载首页')).toBeVisible();
  await expect(page.getByTestId('dashboard-count-pending')).toHaveCount(0);
  await expect(page.getByText('暂无待人工处理的任务')).toHaveCount(0);
  await expect(page.getByText('private server detail')).toHaveCount(0);
});
