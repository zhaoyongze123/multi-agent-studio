import { expect, test } from '@playwright/test';

test('Chat UX Audit: single workspace toggle, centered collapsed sidebar icons, restraint feedback & responsive layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/apps/app_outbound_calc/chat');
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, { timeout: 15_000 });

  // 1. 顶部栏仅有单一「工作区」开关，不存在重复的拓扑/产物双开关
  await expect(page.getByTestId('toggle-workspace-btn')).toBeVisible();
  await expect(page.getByTestId('toggle-files-btn')).toHaveCount(0);
  await expect(page.getByTestId('toggle-topology-btn')).toHaveCount(0);

  // 2. 发送真实任务，触发右侧工作区展开
  await page
    .getByTestId('chat-input')
    .fill('请核算出库批次 BATCH-2026-001，businessRule=差异率<=2%，并完成维护检查');
  await page.getByTestId('chat-send-btn').click();

  const reportCard = page.locator('[data-testid^="agent-report-"]').last();
  await expect(reportCard).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('execution-side-panel')).toBeVisible({ timeout: 15_000 });

  // 3. 左侧栏收起态图标几何居中校验（无右内边距挤压/裁切）+ 连续 3 次展开收起稳定性
  const trigger = page.getByTestId('sidebar-trigger').first();
  for (let i = 0; i < 3; i += 1) {
    await trigger.click();
    await page.waitForTimeout(150);
    await trigger.click();
    await page.waitForTimeout(150);
  }
  await trigger.click();
  await page.waitForTimeout(250);

  const iconMetrics = await page.evaluate(() => {
    const aside = document.querySelector('aside');
    if (!aside) return [];
    return Array.from(aside.querySelectorAll('a, button'))
      .slice(0, 5)
      .map((el) => {
        const btn = el.getBoundingClientRect();
        const svg = el.querySelector('svg')?.getBoundingClientRect();
        if (!svg) return null;
        return {
          btnWidth: Math.round(btn.width),
          svgWidth: Math.round(svg.width),
          centerOffset: Math.round((svg.left + svg.right) / 2 - (btn.left + btn.right) / 2),
        };
      })
      .filter(Boolean);
  });
  expect(iconMetrics.length).toBeGreaterThanOrEqual(4);
  for (const m of iconMetrics) {
    expect(m!.svgWidth).toBeGreaterThanOrEqual(14);
    expect(Math.abs(m!.centerOffset)).toBeLessThanOrEqual(3);
  }

  // 恢复左侧栏展开，继续测试双栏并开与窄视口
  await trigger.click();
  await page.waitForTimeout(250);

  // 4. 点击引用按钮：输入框上方展示引用条且不弹出冗余 Toast
  const quoteBtn = page.getByRole('button', { name: '引用' }).last();
  await quoteBtn.click();
  await expect(page.getByTestId('composer-quote-preview')).toBeVisible();
  const toastCount = await page.locator('[data-sonner-toast]').count();
  expect(toastCount).toBe(0);

  // 5. 1440x900 Light/Dark 与 1024x768 双栏并开均无横向溢出
  const overflow1440 = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(overflow1440).toBe(true);

  await page.evaluate(() => document.documentElement.classList.add('dark'));
  const overflowDark = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(overflowDark).toBe(true);
  await page.evaluate(() => document.documentElement.classList.remove('dark'));

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(250);
  const overflow1024 = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(overflow1024).toBe(true);
});
