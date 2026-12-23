import { expect, test } from '@playwright/test';
import type { DashboardSnapshot } from '../../packages/contracts/dist/index.js';

const visualEnabled = process.env.E2E_VISUAL === '1';
const stamp = '2026-12-17T03:00:00.000Z';

const dashboardFixture: DashboardSnapshot = {
  asOf: stamp,
  counts: { pendingTasks: 1, activeRuns: 2, failedStartedLast24h: 0, publishedWorkflows: 1 },
  metrics: {
    rangeDays: 30,
    totalExecutions: 2350,
    successRate: 96.8,
    availableAgents: 12,
    avgDurationSeconds: 18.4,
  },
  trend: [
    { date: '2026-12-12', total: 12, completed: 11, failed: 1 },
    { date: '2026-12-13', total: 18, completed: 18, failed: 0 },
    { date: '2026-12-14', total: 14, completed: 13, failed: 1 },
    { date: '2026-12-15', total: 21, completed: 20, failed: 1 },
    { date: '2026-12-16', total: 18, completed: 18, failed: 0 },
    { date: '2026-12-17', total: 9, completed: 8, failed: 1 },
  ],
  statusBreakdown: [
    { status: 'completed', count: 48 },
    { status: 'failed', count: 2 },
  ],
  workflowBreakdown: [
    { name: '供应链核验', count: 30 },
    { name: '采购复核', count: 18 },
  ],
  pendingTasks: [
    {
      taskId: 'fixture-task',
      runId: 'fixture-waiting',
      workflowName: '供应链核验',
      nodeLabel: '人工核对差异',
      createdAt: stamp,
    },
  ],
  publishedWorkflows: [
    {
      workflowId: 'fixture-flow',
      name: '供应链核验',
      description: '取数、计算、核验与发起审批',
      versionNumber: 3,
    },
  ],
  recentRuns: [
    {
      runId: 'fixture-completed',
      workflowName: '供应链核验',
      versionNumber: 3,
      status: 'completed',
      startedAt: stamp,
      finishedAt: stamp,
    },
  ],
};

const providersFixture = {
  mode: 'sandbox',
  providers: [
    {
      id: 'prov_visual_deepseek',
      name: 'DeepSeek',
      protocol: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      logo: '/logos/providers/deepseek.svg',
      apiKeyEnvRef: 'DEEPSEEK_API_KEY',
      hasApiKey: true,
      enabled: true,
      status: 'connected',
      lastTestedAt: stamp,
      lastError: null,
      assetKind: 'system',
    },
    {
      id: 'prov_visual_qwen',
      name: 'Qwen',
      protocol: 'openai-compatible',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      logo: '/logos/providers/qwen.svg',
      apiKeyEnvRef: '',
      hasApiKey: false,
      enabled: true,
      status: 'untested',
      lastTestedAt: null,
      lastError: null,
      assetKind: 'user',
    },
  ],
};

const modelsFixture = {
  mode: 'sandbox',
  models: [
    {
      id: 'model_visual_deepseek_chat',
      providerId: 'prov_visual_deepseek',
      providerName: 'DeepSeek',
      modelId: 'deepseek-chat',
      brand: 'deepseek',
      name: 'DeepSeek Chat',
      contextWindow: 64000,
      capabilities: { tools: true, vision: false, reasoning: false, structuredOutput: true },
      defaultParams: { temperature: 0.7, maxTokens: 4096 },
      source: 'sandbox',
      configured: true,
      enabled: true,
      isDefault: true,
      discovered: false,
      assetKind: 'system',
    },
    {
      id: 'model_visual_qwen_max',
      providerId: 'prov_visual_qwen',
      providerName: 'Qwen',
      modelId: 'qwen-max',
      brand: 'qwen',
      name: 'Qwen Max',
      contextWindow: 32000,
      capabilities: { tools: true, vision: false, reasoning: false, structuredOutput: true },
      defaultParams: { temperature: 0.7, maxTokens: 4096 },
      source: 'sandbox',
      configured: false,
      enabled: true,
      isDefault: false,
      discovered: true,
      assetKind: 'user',
    },
  ],
};

test.describe('Official UI visual baseline', () => {
  test.skip(!visualEnabled, 'Set E2E_VISUAL=1 to run official UI visual regression baselines.');

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('Dashboard overview official baseline', async ({ page }) => {
    await page.route('**/api/dashboard', (route) => route.fulfill({ json: dashboardFixture }));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(page.getByTestId('dashboard-metric-total')).toHaveText('2350');
    await expect(page.getByTestId('dashboard-trend-chart')).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(page).toHaveScreenshot('dashboard-overview.png', {
      animations: 'disabled',
      maxDiffPixelRatio: 0.05,
    });
  });

  test('Models provider accordion official baseline', async ({ page }) => {
    await page.route('**/api/models/providers', (route) =>
      route.fulfill({ json: providersFixture }),
    );
    await page.route('**/api/models?includeDisabled=true', (route) =>
      route.fulfill({ json: modelsFixture }),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/models');
    await expect(page.getByRole('heading', { name: '模型管理' })).toBeVisible();
    await expect(page.getByTestId('provider-card-prov_visual_deepseek')).toBeVisible();
    await expect(
      page.locator('img[src="/logos/providers/deepseek.svg"]').first(),
    ).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page).toHaveScreenshot('models-provider-accordion.png', {
      animations: 'disabled',
      maxDiffPixelRatio: 0.05,
    });
  });
});
