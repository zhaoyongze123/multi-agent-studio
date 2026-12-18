import { expect, test } from '@playwright/test';

test('AgentsPage LLM creation + Studio in-place draft Test Console', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Create a dynamic LLM Agent in /agents
  await page.goto('/agents');
  await expect(page.getByRole('heading', { name: 'Agent 资源库' })).toBeVisible();
  await page.getByTestId('create-llm-agent-btn').click();
  await page.getByTestId('llm-agent-id-input').fill('e2e-deepseek-agent');
  await page.getByTestId('llm-agent-name-input').fill('E2E DeepSeek 助手');
  await page.getByTestId('submit-llm-agent-btn').click();
  await expect(page.getByTestId('agent-card-e2e-deepseek-agent')).toBeVisible({ timeout: 15_000 });

  // 2. Open preset workflow in Studio and run draft test directly inside StudioTestConsole
  await page.goto('/studio/wf_outbound_calc_maintenance');
  await expect(page.getByTestId('studio-test-btn')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('studio-test-btn').click();

  const consoleEl = page.getByTestId('studio-test-console');
  await expect(consoleEl).toBeVisible();
  await consoleEl.getByTestId('studio-test-input-batchId').fill('BATCH-2026-001');
  await consoleEl.getByTestId('studio-test-input-businessRule').fill('差异率 <= 2%');
  await consoleEl.getByTestId('studio-run-test-btn').click();

  await expect(
    consoleEl.getByTestId('studio-test-run-status').getByText('已完成', { exact: true }),
  ).toBeVisible({ timeout: 25_000 });
  await expect(consoleEl.getByTestId('business-result-card')).toBeVisible();
  await expect(consoleEl.getByTestId('subagent-trace-toggle')).toBeVisible();

  await page.request.delete('/api/agents/llm/e2e-deepseek-agent');
});
