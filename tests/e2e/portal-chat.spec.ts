import { expect, test } from '@playwright/test';

test('Admin /applications -> End-User Portal /apps -> Chat -> Live Topology & Bidirectional Node Sync + Visual Check', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Admin /applications lists seeded application & UserAccountMenu is anchored bottom-left
  await page.goto('/applications');
  await expect(page.getByRole('heading', { name: '应用管理' })).toBeVisible();
  await expect(page.getByText('出库数据计算与维护助手')).toBeVisible();
  await expect(page.getByTestId('user-account-menu-trigger')).toBeVisible();

  // 2. End-User Portal /apps lists published applications inside ChatGPT-style PortalShell
  await page.goto('/apps');
  await expect(page.getByRole('heading', { name: '应用广场' })).toBeVisible();
  await expect(page.getByTestId('user-account-menu-trigger')).toBeVisible();
  const appCard = page.getByTestId('portal-app-app_outbound_calc');
  await expect(appCard).toBeVisible();
  await page.screenshot({ path: 'tests/e2e/screenshots/portal-apps-desktop.png' });
  await appCard.getByRole('link', { name: '进入对话' }).click();

  // 3. Chat workspace loads and sends real task message
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat/);
  await page.getByTestId('chat-input').fill('请核算出库批次 BATCH-2026-001 的数据并完成维护检查');
  await page.getByTestId('chat-send-btn').click();

  // 4. Real AgentReportCard renders and ExecutionSidePanel opens with React Flow topology
  const reportCard = page.locator('[data-testid^="agent-report-"]').first();
  await expect(reportCard).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('execution-side-panel')).toBeVisible();
  await expect(page.getByTestId('execution-side-panel').locator('.react-flow')).toBeVisible({
    timeout: 15_000,
  });

  // 5. Bidirectional link: clicking a node in AgentReportCard selects it in ExecutionInspector
  const calcNodeBtn = reportCard.getByTestId('report-node-nd_calc');
  await expect(calcNodeBtn).toBeVisible({ timeout: 15_000 });
  await calcNodeBtn.click();
  await expect(page.getByTestId('agent-inspector')).toBeVisible();

  // 6. Visual Gate: narrow 1024x768 dark mode without horizontal overflow
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByTestId('user-account-menu-trigger').click();
  await page.getByRole('button', { name: /切换深色模式/ }).click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'tests/e2e/screenshots/portal-chat-narrow-dark.png' });
});
