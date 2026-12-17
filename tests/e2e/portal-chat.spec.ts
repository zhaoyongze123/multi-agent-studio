import { expect, test } from '@playwright/test';

test('Admin /applications -> End-User Portal /apps -> Attachment Upload -> Tabbed Side Workspace & Visual Check', async ({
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

  // 3. Create fresh conversation, upload real attachment in PromptInput, and send task message
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat/);
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, {
    timeout: 15_000,
  });
  await page.getByTestId('chat-file-input').setInputFiles({
    name: 'batch-notes.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# 出库核对说明\n请重点核验 SKU-01 数量。', 'utf8'),
  });
  await expect(page.locator('[data-testid^="composer-attachment-"]').first()).toBeVisible();
  await page.getByTestId('chat-input').fill('请核算出库批次 BATCH-2026-001 的数据并完成维护检查');
  await page.getByTestId('chat-send-btn').click();

  // 4. Real AgentReportCard renders natural-language summary & TabbedSideWorkspace opens with vertical React Flow topology
  const reportCard = page.locator('[data-testid^="agent-report-"]').last();
  await expect(reportCard).toBeVisible({ timeout: 15_000 });
  const workspace = page.getByTestId('execution-side-panel');
  await expect(workspace).toBeVisible();
  await expect(workspace.locator('.react-flow')).toBeVisible({ timeout: 15_000 });

  // Wait for completion and verify SubagentTrace excludes unexecuted idle human branch
  const traceToggle = reportCard.getByTestId('subagent-trace-toggle');
  await expect(traceToggle).toContainText('已完成 3 个智能体协作步骤', { timeout: 15_000 });
  await traceToggle.click();
  await expect(reportCard.getByTestId('report-node-nd_calc')).toBeVisible();
  await expect(reportCard.getByTestId('report-node-nd_human')).toBeHidden();

  // 5. Clicking attachment chip in Chat opens dynamic attachment preview tab
  const msgAttachmentChip = page.locator('[data-testid^="msg-attachment-"]').last();
  await expect(msgAttachmentChip).toBeVisible();
  await msgAttachmentChip.click();
  await expect(workspace.getByText('出库核对说明')).toBeVisible({ timeout: 15_000 });

  // 6. Bidirectional link: clicking a Subagent node chip opens run-scoped dynamic node tab & ExecutionInspector
  await reportCard.getByTestId('report-node-nd_calc').click();
  await expect(page.getByTestId('agent-inspector')).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: 'tests/e2e/screenshots/portal-chat-desktop.png' });

  // 7. Switch fixed tab, close dynamic tab, maximize & restore workspace, collapse & reopen
  await page.getByTestId('workspace-tab-files').click();
  await expect(workspace.getByText('batch-notes.md').first()).toBeVisible();
  await page.locator('[data-testid^="close-tab-node:"]').first().click();
  await page.getByTestId('workspace-maximize-btn').click();
  await page.getByTestId('workspace-maximize-btn').click();
  await page.getByTestId('workspace-close-btn').click();
  await expect(workspace).toBeHidden();
  await page.getByTestId('toggle-topology-btn').click();
  await expect(workspace.locator('.react-flow')).toBeVisible();

  // 8. Visual Gate: narrow 1024x768 dark mode without horizontal overflow
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByTestId('user-account-menu-trigger').click();
  await page.getByRole('button', { name: /切换深色模式/ }).click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'tests/e2e/screenshots/portal-chat-narrow-dark.png' });
});
