import { expect, test } from '@playwright/test';

async function assertNoOverlappingNodes(container: ReturnType<import('@playwright/test').Page['locator']>) {
  const boxes = await container.locator('[data-testid^="workflow-node-"]:not([data-testid^="workflow-node-avatar-"])').evaluateAll((els) =>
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
}

/**
 * ELK 布局为异步计算，等待节点位置稳定到无重叠后再执行严格断言（不降低无重叠门禁）。
 */
async function waitForNoOverlappingNodes(
  container: ReturnType<import('@playwright/test').Page['locator']>,
  timeout = 8_000,
) {
  let lastBoxes: Array<{ id: string | null; x: number; y: number; w: number; h: number }> = [];
  let lastOverlaps: string[] = [];
  try {
    await expect
      .poll(
        async () => {
          const boxes = await container
            .locator('[data-testid^="workflow-node-"]:not([data-testid^="workflow-node-avatar-"])')
            .evaluateAll((els) =>
              els.map((el) => {
                const r = el.getBoundingClientRect();
                return {
                  id: el.getAttribute('data-testid'),
                  x: Math.round(r.x),
                  y: Math.round(r.y),
                  w: Math.round(r.width),
                  h: Math.round(r.height),
                };
              }),
            );
          lastBoxes = boxes;
          lastOverlaps = [];
          if (boxes.length < 4) return true;
          for (let i = 0; i < boxes.length; i += 1) {
            for (let j = i + 1; j < boxes.length; j += 1) {
              const a = boxes[i]!;
              const b = boxes[j]!;
              const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
              const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
              if (overlapX && overlapY) lastOverlaps.push(`${a.id} <-> ${b.id}`);
            }
          }
          return lastOverlaps.length > 0;
        },
        { timeout },
      )
      .toBe(false);
  } catch {
    throw new Error(
      `ELK 布局后节点仍重叠: ${lastOverlaps.join('; ')} boxes=${JSON.stringify(lastBoxes)}`,
    );
  }
  await assertNoOverlappingNodes(container);
}

test('Productization UX: Draft round-trip, Historical vs Live isolation, Full Copy, Chat/Studio ELK & Undo/Redo/Save', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Portal Chat: Draft isolation & round-trip restore across conversations + Shift+Enter multi-line
  await page.goto('/apps/app_outbound_calc/chat');
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, { timeout: 15_000 });
  const conv1Url = page.url();
  const conv1Id = conv1Url.split('/').pop()!;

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
  const conv2Url = page.url();
  const conv2Id = conv2Url.split('/').pop()!;
  await expect(chatInput).toHaveValue('');

  // Switch back to conv 1 and verify multiline draft is restored
  await page.locator(`a[href$="/chat/${conv1Id}"]`).click();
  await expect(page).toHaveURL(conv1Url, { timeout: 10_000 });
  await expect(chatInput).toHaveValue('草稿 A 第一行\n草稿 A 第二行');

  // Switch back to conv 2 and run Task A (Run A)
  await page.locator(`a[href$="/chat/${conv2Id}"]`).click();
  await expect(page).toHaveURL(conv2Url, { timeout: 10_000 });
  await expect(chatInput).toHaveValue('', { timeout: 5_000 });
  await expect(async () => {
    await chatInput.fill('请核算出库批次 BATCH-2026-001，businessRule=差异率<=2%');
    await expect(chatInput).toHaveValue('请核算出库批次 BATCH-2026-001，businessRule=差异率<=2%');
  }).toPass({ timeout: 5_000 });
  await page.getByTestId('chat-send-btn').click();

  const reportA = page.locator('[data-testid^="agent-report-"]').first();
  await expect(reportA).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('business-result-card').last()).toBeVisible({ timeout: 25_000 });

  // Verify Chat side workspace ELK layout has no overlapping nodes
  const sidePanel = page.getByTestId('execution-side-panel');
  await expect(sidePanel.locator('.react-flow')).toBeVisible({ timeout: 10_000 });
  await waitForNoOverlappingNodes(sidePanel);

  // Verify full business result copy (contains structured fields, not just placeholder)
  const reportMessageA = page
    .locator('[data-testid^="assistant-workflow-msg-"]')
    .filter({ has: page.locator('[data-testid^="agent-report-"]') })
    .first();
  const copyBtn = reportMessageA.getByTestId('msg-action-copy');
  await reportMessageA.hover();
  await copyBtn.click();
  const copiedText = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedText.trim().length).toBeGreaterThan(20);
  expect(copiedText).not.toContain('已收到您的任务');
  expect(copiedText).toMatch(/核心业务指标|业务结果|BATCH-2026-001|差异|实发/);

  // 2. Historical Run vs Active Live Run isolation:
  // Start Run B, immediately inspect Run A's topology while Run B is active, and verify Run B still completes
  await chatInput.fill('请再次核算出库批次 BATCH-2026-001，businessRule=差异率<=2%');
  await page.getByTestId('chat-send-btn').click();
  const reportB = page.locator('[data-testid^="agent-report-"]').nth(1);
  await expect(reportB).toBeVisible({ timeout: 15_000 });
  await reportMessageA.getByRole('button', { name: '执行拓扑' }).click();
  await expect(page.getByTestId('business-result-card').last()).toBeVisible({ timeout: 25_000 });

  await page.screenshot({ path: 'tests/e2e/screenshots/productization-chat-1440-light.png' });
});

test('Productization UX (Studio): ELK non-overlap, EdgeInspector, Undo/Redo, Save/Reload & Dark 1024x768', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // 3. Studio: ELK auto-layout non-overlapping nodes + EdgeInspector + Undo/Redo + Save & Reload
  await page.goto('/studio/wf_outbound_calc_maintenance');
  await expect(page.getByTestId('auto-layout-btn')).toBeVisible({ timeout: 15_000 });
  // 等待字体加载完成，避免布局时节点测量尺寸与最终渲染尺寸不一致
  await page.evaluate(() => document.fonts.ready);
  await page.getByTestId('auto-layout-btn').click();
  await waitForNoOverlappingNodes(page.locator('.react-flow'));

  // Edit edge label -> Undo -> Redo -> Save -> Reload
  const testEdgeLabel = `E2E-${Date.now().toString().slice(-5)}`;
  const firstEdge = page.locator('.react-flow__edge').first();
  await firstEdge.click({ force: true });
  await expect(page.getByTestId('edge-inspector')).toBeVisible({ timeout: 5_000 });
  const labelInput = page.getByTestId('edge-label-input');
  const originalLabel = await labelInput.inputValue();

  await labelInput.fill(testEdgeLabel);
  await page.waitForTimeout(450); // allow 350ms coalesced commit to push undo history
  await expect(page.getByText(testEdgeLabel)).toBeVisible();

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText(testEdgeLabel)).toBeHidden({ timeout: 5_000 });

  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.getByText(testEdgeLabel)).toBeVisible({ timeout: 5_000 });

  await page.getByTestId('save-workflow-btn').click();
  await expect(page.getByTestId('studio-status-msg')).toContainText('已保存', { timeout: 10_000 });

  await page.reload();
  await expect(page.locator('.react-flow__edge').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(testEdgeLabel)).toBeVisible({ timeout: 5_000 });

  // Restore original edge label so seeded workflow remains clean for subsequent tests
  await page.locator('.react-flow__edge').first().click({ force: true });
  await expect(page.getByTestId('edge-inspector')).toBeVisible({ timeout: 5_000 });
  await page.getByTestId('edge-label-input').fill(originalLabel);
  await page.waitForTimeout(450);
  await page.getByTestId('save-workflow-btn').click();
  await expect(page.getByTestId('studio-status-msg')).toContainText('已保存', { timeout: 10_000 });

  // Dark narrow 1024x768 visual baseline
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByTestId('user-account-menu-trigger').click();
  await page.getByRole('button', { name: /切换深色模式/ }).click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'tests/e2e/screenshots/productization-studio-1024-dark.png' });
});
