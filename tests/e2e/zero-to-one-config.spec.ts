import { expect, test } from '@playwright/test';

test('Zero-to-one visual workflow node configuration and application tool config', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Create a blank-ish workflow with start + end via API
  const wfId = `wf_e2e_z2o_${Date.now().toString(36)}`;
  const createWfRes = await page.request.post('/api/workflows', {
    data: {
      workflowId: wfId,
      name: '零到一可视化配置 E2E',
      description: 'E2E 空白配置验证',
      dsl: {
        schemaVersion: '1.0',
        workflowId: wfId,
        meta: { name: '零到一可视化配置 E2E', description: 'E2E 空白配置验证' },
        inputs: [],
        flowStateSchema: [],
        nodes: [
          { id: 'nd_start', type: 'start', label: '开始', config: { trigger: 'chat', inputs: [] } },
          {
            id: 'nd_end',
            type: 'end',
            label: '结束',
            config: { outputs: [], deliverArtifacts: [] },
          },
        ],
        edges: [{ id: 'e_1', source: 'nd_start', target: 'nd_end' }],
      },
    },
  });
  expect(createWfRes.status()).toBe(201);

  try {
    // 2. Open Studio and configure Start node via VariableSchemaEditor
    await page.goto(`/studio/${wfId}`);
    await expect(page.getByTestId('workflow-node-nd_start')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('workflow-node-nd_start').click();
    await expect(page.getByTestId('start-node-editor')).toBeVisible();
    await page.getByTestId('start-inputs-schema-add').click();
    await page.getByTestId('start-inputs-schema-key-0').fill('orderNo');
    await page.getByTestId('start-inputs-schema-label-0').fill('订单编号');
    await page.getByTestId('start-inputs-schema-default-0').fill('ORD-001');

    // 3. Configure End node
    await page.getByTestId('workflow-node-nd_end').click();
    await expect(page.getByTestId('end-node-editor')).toBeVisible();

    // 4. Add & verify Agent, Condition, Human, Supervisor, Parallel, Loop node editors
    const addAndVerify = async (paletteType: string, editorTestId: string) => {
      await page.getByTestId(`palette-add-${paletteType}`).click();
      await expect(page.getByTestId(editorTestId)).toBeVisible({ timeout: 10_000 });
    };

    await addAndVerify('agent', 'agent-output-schema');
    await expect(page.getByTestId('execution-policy-editor')).toBeVisible();
    await page.getByTestId('execution-policy-toggle').click();
    await expect(page.getByTestId('execution-policy-timeout')).toBeVisible();

    await addAndVerify('condition', 'condition-editor');
    await page.getByTestId('condition-mode-toggle-0').click();
    await expect(page.getByTestId('condition-visual-op-0')).toBeVisible();

    await addAndVerify('human', 'human-node-editor');
    await expect(page.getByTestId('human-form-schema')).toBeVisible();

    await addAndVerify('supervisor', 'supervisor-node-editor');
    await expect(page.getByTestId('supervisor-max-turns')).toBeVisible();

    await addAndVerify('parallel', 'parallel-node-editor');
    await expect(page.getByTestId('parallel-join-policy')).toBeVisible();

    await addAndVerify('loop', 'loop-node-editor');
    await expect(page.getByTestId('loop-mode-select')).toBeVisible();

    await addAndVerify('subflow', 'subflow-node-editor');
    await expect(page.getByTestId('subflow-input-bindings')).toBeVisible();

    // 5. Save workflow
    await page.getByTestId('save-workflow-btn').click();
    await expect(page.getByText('草稿已保存').first()).toBeVisible({ timeout: 10_000 });

    // 6. ApplicationsPage: create draft app, configure tool alias/description, verify test-chat & runs links
    await page.goto('/applications');
    await expect(page.getByTestId('create-app-btn')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('create-app-btn').click();
    await page.getByTestId('app-name-input').fill('零到一测试应用');
    await page.getByTestId('app-tab-workflows').click();
    const toggleBtn = page.locator('[data-testid^="app-tool-cfg-toggle-"]').first();
    await toggleBtn.click();
    await page.locator('[data-testid^="app-tool-alias-"]').first().fill('start_z2o_flow');
    await page.locator('[data-testid^="app-tool-desc-"]').first().fill('用于零到一测试联调');
    await page.getByTestId('save-app-btn').click();

    await expect(page.getByTestId('app-test-chat-btn')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('app-runs-link')).toBeVisible();
  } finally {
    // Cleanup created workflow
    await page.request.delete(`/api/workflows/${wfId}`);
  }
});
