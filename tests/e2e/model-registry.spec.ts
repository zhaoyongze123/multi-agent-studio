import { expect, test } from '@playwright/test';

/**
 * 统一模型注册表真实浏览器验收：
 * 供应商 Accordion、配置 Sheet（密钥不回显）、真实连接测试、模型详情只读边界、
 * 默认模型 Tab 与临时供应商创建/删除均基于真实 /api/models 接口。
 */
test('Model registry provider accordion, config sheet, connectivity and default models use real API', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  const providersRes = await page.request.get('/api/models/providers');
  expect(providersRes.ok()).toBeTruthy();
  const { providers } = (await providersRes.json()) as {
    providers: Array<Record<string, unknown>>;
  };
  expect(providers.length).toBeGreaterThan(0);
  for (const provider of providers) {
    expect(provider).not.toHaveProperty('apiKey');
    expect(provider).not.toHaveProperty('encryptedApiKey');
  }
  const deepseek = providers.find((p) => p.id === 'prov_deepseek');
  expect(deepseek?.hasApiKey).toBe(true);

  await page.goto('/models');
  await expect(page.getByRole('heading', { name: '模型管理' })).toBeVisible();
  const deepseekCard = page.getByTestId('provider-card-prov_deepseek');
  await expect(deepseekCard).toBeVisible();
  await expect(deepseekCard).toContainText('凭证已配置');
  await expect(deepseekCard.locator('img[src="/logos/providers/deepseek.svg"]')).toBeVisible();

  // 展开供应商查看所属模型
  await deepseekCard.locator('button').first().click();
  await expect(page.getByTestId('model-row-model_deepseek_chat')).toBeVisible();
  await expect(page.getByTestId('model-row-model_test_deepseek_chat')).toBeVisible();

  // 系统内置模型只读
  await page.getByTestId('model-detail-btn-model_deepseek_chat').click();
  const detailSheet = page.getByTestId('model-detail-sheet');
  await expect(detailSheet).toBeVisible();
  await expect(detailSheet.getByText('系统内置', { exact: true })).toBeVisible();
  await expect(page.getByTestId('model-detail-name')).toBeDisabled();
  await expect(page.getByTestId('model-detail-save-btn')).toHaveCount(0);
  await expect(page.getByTestId('model-detail-delete-btn')).toHaveCount(0);
  await detailSheet.getByRole('button', { name: '关闭' }).first().click();

  // 供应商配置 Sheet：API Key 不回显，留空保持不变
  await page.getByTestId('provider-config-btn-prov_deepseek').click();
  const configSheet = page.getByTestId('provider-config-sheet');
  await expect(configSheet).toBeVisible();
  const apiKeyInput = page.getByTestId('provider-api-key-input');
  await expect(apiKeyInput).toHaveValue('');
  await expect(apiKeyInput).toHaveAttribute('placeholder', '已配置，留空保持不变');
  await configSheet.getByRole('button', { name: '取消' }).click();
  await expect(configSheet).toBeHidden();

  // 真实连接测试（命中 DeepSeek 接口）
  await deepseekCard.getByRole('button', { name: '更多操作：DeepSeek' }).click();
  const testResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes('/api/models/providers/prov_deepseek/test') &&
      res.request().method() === 'POST',
  );
  await page.getByTestId('test-provider-prov_deepseek').click();
  const testResponse = await testResponsePromise;
  expect(testResponse.ok()).toBeTruthy();
  const testBody = (await testResponse.json()) as { ok: boolean };
  expect(testBody.ok).toBe(true);
  await expect(deepseekCard).toContainText('已连通');

  // 默认模型 Tab 展示当前真实默认模型
  const modelsRes = await page.request.get('/api/models?includeDisabled=true');
  const { models } = (await modelsRes.json()) as { models: Array<{ id: string; isDefault: boolean }> };
  const defaultModel = models.find((m) => m.isDefault);
  expect(defaultModel).toBeTruthy();
  await page.getByTestId('models-tab-default').click();
  await expect(page.getByTestId(`default-model-row-${defaultModel!.id}`)).toBeVisible();
  await expect(page.getByText('当前默认模型')).toBeVisible();

  // 通过界面创建临时供应商，验证密钥不落前端响应，再通过界面删除
  await page.getByTestId('models-tab-list').click();
  const tempName = `E2E 临时供应商 ${Date.now()}`;
  await page.getByTestId('add-provider-btn').click();
  await expect(configSheet).toBeVisible();
  await page.getByTestId('provider-name-input').fill(tempName);
  await page.getByTestId('provider-base-url-input').fill('https://api.deepseek.com');
  await page.getByTestId('provider-api-key-input').fill('sk-e2e-not-real-secret');
  await page.getByTestId('provider-logo-preset-openai').click();
  const createResponsePromise = page.waitForResponse(
    (res) => res.url().endsWith('/api/models/providers') && res.request().method() === 'POST',
  );
  await page.getByTestId('provider-config-save-btn').click();
  const createResponse = await createResponsePromise;
  expect(createResponse.ok()).toBeTruthy();
  const createdText = await createResponse.text();
  expect(createdText).not.toContain('sk-e2e-not-real-secret');
  const created = (JSON.parse(createdText) as {
    provider: { id: string; hasApiKey: boolean; logo: string };
  }).provider;
  expect(created.hasApiKey).toBe(true);
  expect(created.logo).toBe('/logos/providers/openai.svg');
  const createdCard = page.getByTestId(`provider-card-${created.id}`);
  await expect(createdCard).toBeVisible();
  await expect(createdCard.locator('img[src="/logos/providers/openai.svg"]')).toBeVisible();

  await createdCard.getByRole('button', { name: `更多操作：${tempName}` }).click();
  await page.getByTestId(`delete-provider-${created.id}`).click();
  const deleteResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes(`/api/models/providers/${created.id}`) &&
      res.request().method() === 'DELETE',
  );
  await page.getByRole('dialog').getByRole('button', { name: '删除', exact: true }).click();
  const deleteResponse = await deleteResponsePromise;
  expect(deleteResponse.ok()).toBeTruthy();
  await expect(page.getByTestId(`provider-card-${created.id}`)).toBeHidden();

  await page.screenshot({ path: 'tests/e2e/screenshots/models-management.png' });
});
