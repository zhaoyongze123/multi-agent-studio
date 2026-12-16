import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(import.meta.dirname, 'screenshots');

test.describe('Multi-Agent Studio Customer Outbound Demo E2E', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('full browser verification: Studio edit/save -> Agents -> Live rework & approval -> Inspector -> Replay -> Max-loop HITL', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Studio Editor: verify preset workflow loaded, select nd_calc, save, reload
    await expect(page.getByTestId('workflow-node-nd_calc')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('workflow-node-nd_calc').click();
    await expect(page.getByTestId('agent-inspector')).toBeVisible();
    await expect(page.getByTestId('agent-inspector')).toContainText('data-calculation-agent');

    await page.getByTestId('save-workflow-btn').click();
    await expect(page.getByTestId('status-msg')).toContainText('草稿已保存');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-studio-editor.png') });

    await page.reload();
    await expect(page.getByTestId('workflow-node-nd_calc')).toBeVisible();

    // 2. Agent Registry: verify 3 customer A2A agents
    await page.getByTestId('tab-agents').click();
    await expect(page.getByTestId('agent-card-data-calculation-agent')).toBeVisible();
    await expect(page.getByTestId('agent-card-maintenance-agent')).toBeVisible();
    await expect(page.getByTestId('agent-card-approval-agent')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-agents-registry.png') });

    // 3. Live Execution: BATCH-2026-001 (rework v1 -> v2 -> approval)
    await page.getByTestId('tab-studio').click();
    await page.getByTestId('batch-select').selectOption('BATCH-2026-001');
    await page.getByTestId('start-run-btn').click();

    await expect(page.getByTestId('run-status')).toHaveText('completed', { timeout: 25_000 });
    await expect(page.getByTestId('run-summary-bar')).toContainText('返工次数: 1');
    await expect(page.getByTestId('run-summary-bar')).toContainText('APR-');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-live-execution-completed.png') });

    // 4. Inspector: inspect 2 rounds of nd_calc (inputs, outputs, session, artifacts)
    await page.getByTestId('workflow-node-nd_calc').click();
    await expect(page.getByTestId('attempt-card-1')).toBeVisible();
    await expect(page.getByTestId('attempt-card-2')).toBeVisible();
    await expect(page.getByTestId('attempt-card-1')).toContainText('"dataRevision": 1');
    await expect(page.getByTestId('attempt-card-2')).toContainText('"dataRevision": 2');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-inspector-rework-rounds.png') });

    // 5. Replay Timeline: open run in Replay mode and scrub slider
    await page.getByTestId('tab-replay').click();
    const firstRunItem = page.locator('[data-testid^="run-item-"]').first();
    await firstRunItem.click();
    await expect(page.getByTestId('replay-slider')).toBeVisible();
    const maxVal = Number(await page.getByTestId('replay-slider').getAttribute('max'));
    expect(maxVal).toBeGreaterThan(5);
    await page.getByTestId('replay-slider').fill(String(Math.floor(maxVal / 2)));
    await page.getByTestId('replay-slider').dispatchEvent('change');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-replay-timeline.png') });

    // 6. Max-Loop Human Escalation: BATCH-MAX-LOOP -> waiting_human -> resolve -> completed
    await page.getByTestId('batch-select').selectOption('BATCH-MAX-LOOP');
    await page.getByTestId('start-run-btn').click();

    await expect(page.getByTestId('run-status')).toHaveText('waiting_human', { timeout: 25_000 });
    await page.getByTestId('workflow-node-nd_human_escalate').click();
    await expect(page.getByTestId('human-task-panel')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-max-loop-human-escalation.png'),
    });

    await page.getByTestId('resolve-human-task-btn').click();
    await expect(page.getByTestId('run-status')).toHaveText('completed', { timeout: 20_000 });
  });
});
