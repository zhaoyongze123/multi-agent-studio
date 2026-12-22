import { expect, test } from '@playwright/test';
import { chatInput, chatSendBtn } from './helpers/chat';

const VIEWPORT_MATRIX = [
  { name: 'small-android', width: 360, height: 800, category: 'mobile' },
  { name: 'iphone', width: 390, height: 844, category: 'mobile' },
  { name: 'large-phone', width: 430, height: 932, category: 'mobile' },
  { name: 'tablet-portrait', width: 768, height: 1024, category: 'tablet' },
  { name: 'tablet-landscape', width: 1024, height: 768, category: 'desktop' },
  { name: 'desktop', width: 1440, height: 900, category: 'desktop' },
] as const;

test.describe('Responsive 6-Viewport Acceptance Matrix', () => {
  for (const vp of VIEWPORT_MATRIX) {
    test(`Chat viewport [${vp.name} ${vp.width}x${vp.height}] has zero horizontal overflow in Light & Dark`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/apps/app_outbound_calc/chat');
      await expect(chatInput(page)).toBeVisible({ timeout: 15_000 });

      const hasOverflowLight = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflowLight, `${vp.name} light overflow`).toBe(false);
      if (vp.name === 'iphone' || vp.name === 'tablet-portrait') {
        await page.screenshot({ path: `tests/e2e/screenshots/chat-${vp.name}-light.png` });
      }

      await page.evaluate(() => document.documentElement.classList.add('dark'));
      await page.waitForTimeout(100);
      const hasOverflowDark = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflowDark, `${vp.name} dark overflow`).toBe(false);
      if (vp.name === 'iphone' || vp.name === 'tablet-portrait') {
        await page.screenshot({ path: `tests/e2e/screenshots/chat-${vp.name}-dark.png` });
      }
      await page.evaluate(() => document.documentElement.classList.remove('dark'));

      expect(consoleErrors).toEqual([]);
    });
  }

  test('P0 Mobile Chat: Sheet sidebar, compact Trace, full-screen topology + Back, touch action Drawer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/apps/app_outbound_calc/chat');
    await expect(chatInput(page)).toBeVisible({ timeout: 15_000 });

    // 1. Sidebar opens as Sheet drawer on mobile
    await page.getByTestId('sidebar-trigger').first().click();
    await expect(page.getByTestId('new-conversation-btn')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('new-conversation-btn').click();
    await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, { timeout: 10_000 });

    // 2. Composer font size >= 16px on mobile to prevent iOS auto-zoom
    const inputFontSize = await chatInput(page).evaluate((el) => {
      return Number.parseFloat(window.getComputedStyle(el).fontSize);
    });
    expect(inputFontSize).toBeGreaterThanOrEqual(16);

    // 3. Send a message (lazy-creates conversation) and verify message action Drawer opens on tap
    await chatInput(page).fill('请核算出库批次 BATCH-2026-001，businessRule=差异率<=2%');
    await chatSendBtn(page).click();
    await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, { timeout: 15_000 });
    await expect(
      page.locator('[data-testid="main-agent-msg"], [data-testid^="assistant-workflow-msg-"]').first(),
    ).toBeVisible({ timeout: 20_000 });

    // Mobile should NOT auto-hijack the conversation with fullscreen workspace
    await expect(page.getByTestId('execution-side-panel')).toBeHidden();
    await page.screenshot({ path: 'tests/e2e/screenshots/chat-iphone-active-light.png' });

    // Tap more actions -> official Vaul Drawer opens
    const moreBtn = page.getByTestId('msg-action-more').first();
    await expect(moreBtn).toBeVisible();
    await moreBtn.click();
    await expect(page.getByTestId('msg-action-drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('msg-action-drawer')).toBeHidden();

    // 4. Open workspace manually -> full-screen overlay with mobile Back button
    await page.getByTestId('toggle-workspace-btn').click();
    await expect(page.getByTestId('execution-side-panel')).toBeVisible();
    await expect(page.getByTestId('mobile-workspace-back-btn')).toBeVisible();
    await page.getByTestId('mobile-workspace-back-btn').click();
    await expect(page.getByTestId('execution-side-panel')).toBeHidden();
  });

  test('P2 Admin DataTable renders mobile priority cards at 360px and full table at 1440px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/users');
    await expect(page.getByTestId('data-table-mobile-cards')).toBeVisible({ timeout: 15_000 });
    const overflow360 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow360).toBe(false);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByTestId('data-table-mobile-cards')).toBeHidden();
    await expect(page.locator('table').first()).toBeVisible();
  });

  test('P3 Studio enters read-only inspection mode on narrow viewports with zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/workflows');
    const firstStudioLink = page.locator('a[href^="/studio/"]').first();
    if ((await firstStudioLink.count()) > 0) {
      await firstStudioLink.click();
      await expect(page.getByTestId('studio-mobile-readonly-banner')).toBeVisible({
        timeout: 15_000,
      });
      const overflowStudio = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflowStudio).toBe(false);
    }
  });
});
