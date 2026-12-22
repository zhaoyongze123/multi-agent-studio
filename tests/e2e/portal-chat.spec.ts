import { expect, test } from '@playwright/test';
import { chatAddAttachmentBtn, chatInput, chatSendBtn } from './helpers/chat';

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

  // 3. Enter fresh draft state, upload real attachment in Composer, and send task message (lazy-creates conversation)
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat/);
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat$/, { timeout: 10_000 });
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    chatAddAttachmentBtn(page).click(),
  ]);
  await fileChooser.setFiles([
    {
      name: 'batch-notes.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from(
        '# 出库核对说明\n请重点核验 SKU-01 数量。\n\n| 项目 | 数量 |\n| --- | --- |\n| SKU-01 | 320 |\n',
        'utf8',
      ),
    },
    {
      name: 'metrics.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('SKU,实发,开票\nSKU-01,320,320\n', 'utf8'),
    },
  ]);
  await expect(page.locator('[data-testid^="composer-attachment-"], .aui-attachment-root').first()).toBeVisible();
  await chatInput(page).fill('请核算出库批次 BATCH-2026-001，businessRule=差异率<=2%，并完成维护检查');
  await chatSendBtn(page).click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, {
    timeout: 15_000,
  });

  // 4. Real AgentReportCard renders natural-language summary & clicking topology opens TabbedSideWorkspace
  const reportCard = page.locator('[data-testid^="agent-report-"]').last();
  await expect(reportCard).toBeVisible({ timeout: 15_000 });
  const workspace = page.getByTestId('execution-side-panel');
  await expect(workspace).toBeHidden();
  await page.getByTestId('toggle-workspace-btn').click();
  await expect(workspace).toBeVisible();
  await expect(workspace.locator('.react-flow')).toBeVisible({ timeout: 15_000 });
  await expect(workspace.getByTestId('workflow-node-nd_calc')).toHaveAttribute(
    'data-layout-direction',
    'TB',
  );

  // Wait for completion and verify BusinessResultCard & RunActivityTimeline (including round 1 & round 2 rework)
  const traceToggle = reportCard.getByTestId('subagent-trace-toggle');
  await expect(traceToggle).toContainText(/3 个 Agent/, { timeout: 15_000 });
  await expect(traceToggle).toContainText('2 轮执行');
  await expect(traceToggle).toContainText('1 次返工');
  await expect(page.getByTestId('business-result-card').last()).toBeVisible();
  if ((await traceToggle.getAttribute('aria-expanded')) !== 'true') {
    await traceToggle.click();
  }
  await expect(reportCard.getByTestId('report-node-nd_calc')).toHaveCount(2);
  await expect(reportCard.getByTestId('report-node-nd_human')).toBeHidden();
  // 统一执行展示模型：结构化结果块可见、业务徽标与执行状态分离，且不把原始 JSON 作为聊天正文重复展示
  const activityResults = page.locator('[data-testid^="subagent-step-"]');
  await expect(activityResults.first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid^="business-badge-"]').first()).toBeVisible();
  const firstActivityText = await activityResults.first().innerText();
  expect(firstActivityText.trim().startsWith('{')).toBe(false);

  // 5. Clicking attachment chips in Chat opens dynamic attachment preview tab (Markdown & CSV Table + Source toggle)
  const msgAttachmentChips = page.locator('[data-testid^="msg-attachment-"]');
  await expect(msgAttachmentChips).toHaveCount(2);
  await page.getByRole('button', { name: 'batch-notes.md' }).click();
  await expect(workspace.getByText('出库核对说明')).toBeVisible({ timeout: 15_000 });
  // Streamdown 原生表格操作栏（复制/下载/全屏）必须获得完整 Tailwind 样式，且不覆盖原生布局
  const markdownTable = workspace.locator('[data-streamdown="table-wrapper"]').first();
  await expect(markdownTable).toBeVisible();
  await expect(markdownTable.locator('button[title="Copy table"]')).toBeVisible();
  await expect(markdownTable.locator('button[title="Download table"]')).toBeVisible();
  await expect(markdownTable.locator('button[title="View fullscreen"]')).toBeVisible();
  const nativeStyles = await markdownTable.evaluate((el) => {
    const thead = el.querySelector('thead');
    const cell = el.querySelector('td');
    return {
      wrapperBg: getComputedStyle(el).backgroundColor,
      theadBg: thead ? getComputedStyle(thead).backgroundColor : '',
      cellBorderTop: cell ? getComputedStyle(cell).borderTopWidth : '',
    };
  });
  expect(nativeStyles.wrapperBg).not.toBe('rgba(0, 0, 0, 0)');
  expect(nativeStyles.theadBg).not.toBe('rgba(0, 0, 0, 0)');
  expect(nativeStyles.cellBorderTop).toBe('0px');

  await markdownTable.locator('button[title="Copy table"]').click();
  const copyMenu = markdownTable.locator('div.absolute').first();
  await expect(copyMenu.getByRole('button', { name: 'CSV' })).toBeVisible();
  const menuStyle = await copyMenu.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      position: cs.position,
      bg: cs.backgroundColor,
      radius: cs.borderRadius,
      shadow: cs.boxShadow,
    };
  });
  expect(menuStyle.position).toBe('absolute');
  expect(menuStyle.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(menuStyle.radius).not.toBe('0px');
  await workspace.getByText('出库核对说明').click();

  await markdownTable.locator('button[title="Download table"]').click();
  await expect(
    markdownTable.locator('div.absolute').getByRole('button', { name: 'CSV' }),
  ).toBeVisible();
  const [tableDownload] = await Promise.all([
    page.waitForEvent('download'),
    markdownTable.locator('div.absolute').getByRole('button', { name: 'CSV' }).click(),
  ]);
  expect(tableDownload.suggestedFilename()).toBe('table.csv');
  let tableCsv = '';
  const csvStream = await tableDownload.createReadStream();
  for await (const chunk of csvStream) tableCsv += chunk.toString('utf8');
  expect(tableCsv).toContain('SKU-01,320');

  await markdownTable.locator('button[title="View fullscreen"]').click();
  const fullscreenDialog = page.locator('[data-streamdown="table-fullscreen"]');
  await expect(fullscreenDialog).toBeVisible();
  const fullscreenStyle = await fullscreenDialog.evaluate((el) => ({
    position: getComputedStyle(el).position,
    bg: getComputedStyle(el).backgroundColor,
  }));
  expect(fullscreenStyle.position).toBe('fixed');
  expect(fullscreenStyle.bg).not.toBe('rgba(0, 0, 0, 0)');
  await page.keyboard.press('Escape');
  await expect(fullscreenDialog).toHaveCount(0);

  await page.getByRole('button', { name: 'metrics.csv' }).click();
  await expect(workspace.getByText('请重点核验 SKU-01 数量。')).toHaveCount(0);
  await expect(workspace.locator('table')).toBeVisible({ timeout: 15_000 });
  await expect(workspace.getByText('SKU-01')).toBeVisible();
  await workspace.getByTestId('file-source-mode-btn').click();
  await expect(workspace.getByText('SKU,实发,开票')).toBeVisible();
  await workspace.getByTestId('file-preview-mode-btn').click();

  // 6. Bidirectional Chat <-> Graph focus + Business View ExecutionInspector
  const calcNodeChip = reportCard.getByTestId('report-node-nd_calc').first();
  if (!(await calcNodeChip.isVisible())) {
    await reportCard.getByTestId('subagent-trace-toggle').click();
  }
  // 6a. Clicking Agent activity in Chat focuses node on Graph
  await calcNodeChip.click();
  await expect(workspace.getByTestId('workflow-node-nd_calc')).toHaveAttribute(
    'data-focused',
    'true',
  );
  // 6b. A graph node focuses its latest occurrence; clicking an earlier Chat activity focuses that exact invocation.
  await workspace.getByTestId('workflow-node-nd_maintain').click();
  await expect(reportCard.getByTestId('report-node-nd_maintain').last()).toHaveAttribute(
    'data-activity-focused',
    'true',
  );
  const maintenance = reportCard.getByTestId('report-node-nd_maintain');
  if ((await maintenance.count()) > 1) {
    await maintenance.first().click();
    await expect(maintenance.first()).toHaveAttribute('data-activity-focused', 'true');
    await expect(maintenance.last()).toHaveAttribute('data-activity-focused', 'false');
  }
  // 6c. Clicking "查看详情" opens Business View ExecutionInspector
  await reportCard.getByTestId('inspect-node-nd_calc-1').click();
  const inspector = page.getByTestId('agent-inspector');
  await expect(inspector).toBeVisible({ timeout: 15_000 });
  await expect(inspector).toHaveAttribute('data-view-mode', 'business');
  await expect(inspector).not.toContainText('Session:');
  await page.screenshot({ path: 'tests/e2e/screenshots/portal-chat-desktop.png' });

  // 6d. Reload restores RunActivityTimeline from GET /api/runs/:runId/events/history
  await page.reload();
  const reloadedReport = page.locator('[data-testid^="agent-report-"]').last();
  const reloadedToggle = reloadedReport.getByTestId('subagent-trace-toggle');
  await expect(reloadedToggle).toContainText(/3 个 Agent/, { timeout: 15_000 });
  await expect(reloadedToggle).toContainText('2 轮执行');
  await expect(reloadedToggle).toContainText('1 次返工');
  if ((await reloadedToggle.getAttribute('aria-expanded')) !== 'true') {
    await reloadedToggle.click();
  }
  await expect(reloadedReport.getByTestId('report-node-nd_calc')).toHaveCount(2);
  await reloadedReport.getByRole('button', { name: /拓扑/ }).click();
  await expect(workspace.locator('.react-flow')).toBeVisible({ timeout: 15_000 });

  // 7. Switch fixed tab, maximize & restore workspace, collapse & reopen
  await page.getByTestId('workspace-tab-files').click();
  await expect(workspace.getByText('batch-notes.md').first()).toBeVisible();
  await page.getByTestId('workspace-maximize-btn').click();
  await page.getByTestId('workspace-maximize-btn').click();
  await page.getByTestId('workspace-close-btn').click();
  await expect(workspace).toBeHidden();
  await page.getByTestId('toggle-workspace-btn').click();
  await workspace.locator('[data-testid^="workspace-tab-topology:"]').first().click();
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
