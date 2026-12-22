import { expect, test } from '@playwright/test';
import { chatInput, chatSendBtn } from './helpers/chat';

test('Chat UX Audit: Run-scoped workspace, typography variants, conversation followups, Ghost Text Tab & responsive layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/apps/app_outbound_calc/chat');
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, { timeout: 10_000 });

  // 1. 顶部栏仅有单一纯图标「工作区」开关；普通闲聊不创建执行拓扑标签
  const toggleWorkspaceBtn = page.getByTestId('toggle-workspace-btn');
  await expect(toggleWorkspaceBtn).toBeVisible();
  expect((await toggleWorkspaceBtn.innerText()).trim()).toBe('');
  await expect(toggleWorkspaceBtn).toHaveAttribute('aria-label', /工作区/);
  await expect(page.getByTestId('toggle-files-btn')).toHaveCount(0);
  await expect(page.getByTestId('toggle-topology-btn')).toHaveCount(0);

  await chatInput(page).fill('你好');
  await expect(chatSendBtn(page)).toBeEnabled();
  await chatSendBtn(page).click();
  await expect(page).toHaveURL(/\/apps\/app_outbound_calc\/chat\/conv_/, { timeout: 15_000 });
  const convId = page.url().split('/chat/')[1]!;
  await expect(page.getByTestId('main-agent-msg').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid^="workspace-tab-topology:"]')).toHaveCount(0);
  const identityHeader = page.locator('[data-testid="assistant-identity-header"]').first();
  await expect(identityHeader.getByRole('button', { name: /拓扑/ })).toHaveCount(0);
  await expect(identityHeader).not.toHaveText(/\b\d{2}:\d{2}\b/);
  const copyBtns = page.locator('[data-testid="msg-copy-btn"]');
  if ((await copyBtns.count()) > 0) {
    expect((await copyBtns.first().innerText()).trim()).toBe('');
  }
  await expect(page.getByText('异步结果汇报')).toHaveCount(0);
  await expect(page.getByText(/Enter 发送/)).toHaveCount(0);

  // 2. 推荐追问紧跟最新有效助手消息下方（消息流内），输入框上方无固定推荐区；Ghost Text 支持 Esc/Tab
  const followupsInMsg = page.locator('[data-testid="main-agent-msg"] [data-testid="suggested-followups"]');
  await expect(followupsInMsg).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('conversation-followups-region')).toHaveCount(0);

  const ghost = page.getByTestId('composer-ghost-text');
  await expect(ghost).toBeVisible();
  const input = chatInput(page);
  await input.focus();
  await page.keyboard.press('Escape');
  await expect(ghost).toHaveCount(0);

  // 点击推荐追问仅填入输入框，不自动发送
  const firstFollowupBtn = followupsInMsg.locator('button').first();
  const firstFollowupTitle = (await firstFollowupBtn.getAttribute('title')) ?? '';
  await firstFollowupBtn.click();
  await expect(input).toHaveValue(firstFollowupTitle);
  expect(await page.getByTestId('main-agent-msg').count()).toBe(1);

  // 清空后刷新恢复，测试 Tab 接受 Ghost Text
  await input.fill('');
  await page.reload();
  await expect(followupsInMsg).toBeVisible({ timeout: 15_000 });
  await expect(ghost).toBeVisible();
  await input.focus();
  await page.keyboard.press('Tab');
  expect((await input.inputValue()).length).toBeGreaterThan(0);

  // 3. 启动第一个工作流 Run，验证 Run 级拓扑标签与 Markdown 排版模式
  await input.fill('请核算出库批次 BATCH-2026-001，businessRule=差异率<=2%，并完成维护检查');
  await chatSendBtn(page).click();
  // 发送后旧推荐追问立即隐藏
  await expect(followupsInMsg).toHaveCount(0);

  const reportCard1 = page.locator('[data-testid^="agent-report-"]').first();
  await expect(reportCard1).toBeVisible({ timeout: 20_000 });
  const workspace = page.getByTestId('execution-side-panel');
  if (await workspace.isHidden()) {
    await toggleWorkspaceBtn.click();
  }
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const firstTopoTab = workspace.locator('[data-testid^="workspace-tab-topology:"]').first();
  await expect(firstTopoTab).toBeVisible();
  const firstRunTabTestId = (await firstTopoTab.getAttribute('data-testid'))!;
  const firstRunId = firstRunTabTestId.replace('workspace-tab-topology:', '');

  // Chat 正文 Markdown 使用 chat 排版模式
  await expect(
    page.locator('[data-typography-variant="chat"]').first(),
  ).toBeVisible();

  // 4. 正在查看 Run 1 拓扑时启动第二个 Run：不得强行切走当前正在查看的历史 Run 拓扑
  const secondRunId = await page.evaluate(async (id) => {
    const res = await fetch(`/api/conversations/${id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: '请再次核算出库批次 BATCH-2026-002，businessRule=差异率<=2%',
        input: { batchId: 'BATCH-2026-002', businessRule: '差异率 <= 2%' },
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { run?: { runId?: string } | null };
    return body.run?.runId ?? '';
  }, convId);
  expect(secondRunId).toBeTruthy();
  expect(secondRunId).not.toBe(firstRunId);

  // Run 1 拓扑标签保持激活状态（未被新 Run 打断）
  await expect(
    workspace.getByTestId(`workspace-tab-topology:${firstRunId}`),
  ).toHaveAttribute('data-state', 'active');

  // 切换到「执行记录」可看到两次 Run，并可打开第二个 Run 的独立拓扑标签
  await page.getByTestId('workspace-tab-runs').click();
  await expect(page.getByTestId(`run-history-open-topology-${secondRunId}`)).toBeVisible({
    timeout: 15_000,
  });
  await page.getByTestId(`run-history-open-topology-${secondRunId}`).click();
  await expect(
    workspace.getByTestId(`workspace-tab-topology:${secondRunId}`),
  ).toHaveAttribute('data-state', 'active');

  // 5. 左侧栏收起态图标几何居中校验 + 连续 3 次展开收起稳定性
  const trigger = page.getByTestId('sidebar-trigger').first();
  for (let i = 0; i < 3; i += 1) {
    await trigger.click();
    await page.waitForTimeout(120);
    await trigger.click();
    await page.waitForTimeout(120);
  }
  await trigger.click();
  await page.waitForTimeout(200);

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
          svgWidth: Math.round(svg.width),
          centerOffset: Math.round((svg.left + svg.right) / 2 - (btn.left + btn.right) / 2),
        };
      })
      .filter(Boolean);
  });
  expect(iconMetrics.length).toBeGreaterThanOrEqual(3);
  for (const m of iconMetrics) {
    expect(m!.svgWidth).toBeGreaterThanOrEqual(14);
    expect(Math.abs(m!.centerOffset)).toBeLessThanOrEqual(3);
  }

  await trigger.click();
  await page.waitForTimeout(200);

  // 6. 点击引用按钮：输入框上方展示引用条且不弹出冗余 Toast
  const quoteBtn = page.getByRole('button', { name: '引用' }).last();
  await quoteBtn.click();
  await expect(page.getByTestId('composer-quote-preview')).toBeVisible();
  expect(await page.locator('[data-sonner-toast]').count()).toBe(0);

  // 7. 1440x900 Light/Dark 与 1024x768 双栏并开均无横向溢出
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(200);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
});
