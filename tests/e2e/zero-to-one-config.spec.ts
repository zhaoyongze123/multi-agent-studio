import { expect, test } from '@playwright/test';

test('Zero-to-one productized workflow creation, visual config, quick-add & app tool config', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Create a workflow via starter template in WorkflowsPage
  await page.goto('/workflows');
  await expect(page.getByTestId('create-workflow-btn')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('create-workflow-btn').click();
  await page.getByTestId('wf-template-blank').click();
  await page.getByTestId('new-workflow-name-input').fill('产品化零到一验收流程');
  await page.getByTestId('confirm-create-workflow-btn').click();

  await expect(page).toHaveURL(/\/studio\/wf_/, { timeout: 15_000 });
  const wfId = page.url().split('/studio/')[1]!;

  try {
    // 2. Start node: verify progressive disclosure (main inputs visible, advanced collapsed)
    await expect(page.getByTestId('workflow-node-nd_start')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('workflow-node-nd_start').click();
    await expect(page.getByTestId('start-node-editor')).toBeVisible();
    await expect(page.getByTestId('flow-state-schema')).toHaveCount(0);
    await page.getByTestId('start-inputs-schema-label-0').fill('订单编号');
    await page.getByTestId('start-inputs-schema-default-0').fill('ORD-001');

    // 3. Canvas quick-add '+' from Start -> Agent
    await page.getByTestId('node-quick-add-nd_start').click();
    await page.getByTestId('node-quick-add-nd_start-agent').click();
    await expect(page.getByTestId('agent-output-schema')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('execution-policy-editor')).toHaveCount(0);
    await page.getByTestId('agent-advanced-toggle').click();
    await expect(page.getByTestId('execution-policy-editor')).toBeVisible();

    // 4. Condition node: default visual natural-language mode
    await page.getByTestId('palette-add-condition').click();
    await expect(page.getByTestId('condition-visual-op-0')).toBeVisible({ timeout: 10_000 });

    // 5. Human & End nodes
    await page.getByTestId('palette-add-human').click();
    await expect(page.getByTestId('human-node-editor')).toBeVisible({ timeout: 10_000 });

    await page.getByTestId('workflow-node-nd_end').click();
    await expect(page.getByTestId('end-node-editor')).toBeVisible();

    // 6. Advanced palette group (Supervisor, Parallel, Loop, Subflow)
    await page.getByTestId('palette-advanced-toggle').click();
    await page.getByTestId('palette-add-supervisor').click();
    await expect(page.getByTestId('supervisor-node-editor')).toBeVisible({ timeout: 10_000 });

    await page.getByTestId('palette-add-parallel').click();
    await expect(page.getByTestId('parallel-node-editor')).toBeVisible({ timeout: 10_000 });

    await page.getByTestId('palette-add-loop').click();
    await expect(page.getByTestId('loop-node-editor')).toBeVisible({ timeout: 10_000 });

    await page.getByTestId('palette-add-subflow').click();
    await expect(page.getByTestId('subflow-node-editor')).toBeVisible({ timeout: 10_000 });

    // 7. Save workflow
    await page.getByTestId('save-workflow-btn').click();
    await expect(page.getByText('草稿已保存').first()).toBeVisible({ timeout: 10_000 });

    // 8. ApplicationsPage: create draft app, configure tool alias/description, verify test-chat & runs links
    await page.goto('/applications');
    await expect(page.getByTestId('create-app-btn')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('create-app-btn').click();
    await page.getByTestId('app-name-input').fill('零到一测试应用');
    await page.getByTestId('app-tab-workflows').click();
    await page.locator('[data-testid^="app-tool-cfg-toggle-"]').first().click();
    await page.locator('[data-testid^="app-tool-alias-"]').first().fill('start_z2o_flow');
    await page.locator('[data-testid^="app-tool-desc-"]').first().fill('用于零到一测试联调');
    await page.getByTestId('save-app-btn').click();

    await expect(page.getByTestId('app-test-chat-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('app-runs-link')).toBeVisible();
  } finally {
    await page.request.delete(`/api/workflows/${wfId}`);
  }
});
