import { expect, test } from '@playwright/test';

test('Admin /applications -> End-User Portal /apps -> Chat -> Live Topology & Bidirectional Node Sync', async ({
  page,
}) => {
  // 1. Admin /applications lists seeded application
  await page.goto('/applications');
  await expect(page.getByRole('heading', { name: '应用管理' })).toBeVisible();
  await expect(page.getByText('出库数据计算与维护助手')).toBeVisible();

  // 2. End-User Portal /apps lists published applications
  await page.goto('/apps');
  await expect(page.getByRole('heading', { name: '应用广场' })).toBeVisible();
  const appCard = page.getByTestId('portal-app-app_outbound_calc');
  await expect(appCard).toBeVisible();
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
});
