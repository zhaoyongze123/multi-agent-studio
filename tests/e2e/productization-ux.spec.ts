import { expect, test } from '@playwright/test';

test('Productization UX: Composer draft isolation, clipboard copy of real result, Studio EdgeInspector & ELK non-overlap', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Portal Chat: Draft isolation across conversations + Shift+Enter multi-line + Copy real business result
  await page.goto('/apps/app_outbound_calc/chat');
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, { timeout: 15_000 });
  const conv1Url = page.url();

  const chatInput = page.getByTestId('chat-input');
  await expect(chatInput).toBeVisible({ timeout: 15_000 });
  await expect(async () => {
    await chatInput.click();
    await chatInput.fill('草稿 A 第一行');
    await expect(chatInput).toHaveValue('草稿 A 第一行');
  }).toPass({ timeout: 10_000 });
  await chatInput.press('Shift+Enter');
  await chatInput.pressSequentially('草稿 A 第二行');
  await expect(chatInput).toHaveValue('草稿 A 第一行\n草稿 A 第二行');

  // Create second conversation and verify draft is isolated (empty)
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).not.toHaveURL(conv1Url, { timeout: 15_000 });
  await expect(chatInput).toHaveValue('');

  // Send a real task in conv 2 and verify copied text is NOT the initial placeholder
  await chatInput.fill('请核算出库批次 BATCH-2026-001');
  await page.getByTestId('chat-send-btn').click();

  const reportCard = page.locator('[data-testid^="agent-report-"]').last();
  await expect(reportCard).toBeVisible({ timeout: 15_000 });
  await expect(reportCard.getByTestId('business-result-card')).toBeVisible({ timeout: 25_000 });

  const copyBtn = reportCard.getByTestId('msg-copy-btn');
  await copyBtn.click();
  const copiedText = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedText.trim().length).toBeGreaterThan(0);
  expect(copiedText).not.toContain('已收到您的任务');

  await page.screenshot({ path: 'tests/e2e/screenshots/productization-chat-1440-light.png' });

  // 2. Studio: ELK auto-layout non-overlapping nodes + EdgeInspector + Undo/Redo
  await page.goto('/studio/wf_outbound_calc_maintenance');
  await expect(page.getByTestId('auto-layout-btn')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('auto-layout-btn').click();
  await page.waitForTimeout(400);

  // Verify no two workflow nodes overlap in bounding box
  const boxes = await page.locator('[data-testid^="workflow-node-"]').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute('data-testid'), x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
      const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
      expect(overlapX && overlapY).toBe(false);
    }
  }

  // Click first edge to open EdgeInspector
  const firstEdge = page.locator('.react-flow__edge').first();
  await firstEdge.click({ force: true });
  await expect(page.getByTestId('edge-inspector')).toBeVisible({ timeout: 5_000 });
  await page.getByTestId('edge-label-input').fill('E2E 连线标签');
  await expect(page.getByText('E2E 连线标签')).toBeVisible();

  // Dark narrow 1024x768 visual baseline
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByTestId('user-account-menu-trigger').click();
  await page.getByRole('button', { name: /切换深色模式/ }).click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'tests/e2e/screenshots/productization-studio-1024-dark.png' });
});
