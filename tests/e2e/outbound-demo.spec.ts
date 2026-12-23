import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(import.meta.dirname, 'screenshots');

test.describe('Multi-Agent Studio Productized E2E', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('1. generic product capability: create workflow from scratch -> Studio node/agent/var/publish -> in-place draft test', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-dashboard.png') });

    const wfName = `通用智能体协作测试流程-${Date.now()}`;
    // Navigate to Workflows Center and verify semantic <table> + create a brand-new blank workflow
    await page.getByTestId('nav-workflows').click();
    await expect(page.getByRole('heading', { name: '流程中心' })).toBeVisible();
    await expect(page.locator('table')).toBeVisible();
    await page.getByTestId('create-workflow-btn').click();
    await page.getByTestId('wf-template-blank').click();
    await page.getByTestId('new-workflow-name-input').fill(wfName);
    await page.getByTestId('confirm-create-workflow-btn').click();

    // Now in Studio: wait for agents catalog to load, then add an Agent node from left Node Library
    await expect(page.getByTestId('palette-add-agent')).toBeVisible();
    await page.waitForResponse((res) => res.url().includes('/api/agents') && res.ok(), {
      timeout: 10_000,
    }).catch(() => undefined);
    await page.getByTestId('palette-add-agent').click();
    await expect(page.getByTestId('agent-inspector')).toBeVisible();
    await page.getByTestId('inspector-node-label').fill('通用核算节点');
    await page.locator('.react-flow__controls-fitview').click();
    await page.waitForTimeout(250);

    // Connect nd_start -> new agent node via handle drag, and new agent node -> nd_end via Inspector
    const startSource = page.locator('[data-testid="workflow-node-nd_start"] .react-flow__handle-right');
    const newAgentNode = page.locator('[data-testid^="workflow-node-nd_agent_"]').first();
    const newAgentTarget = newAgentNode.locator('.react-flow__handle-left');

    const connectHandles = async (
      src: ReturnType<typeof page.locator>,
      dst: ReturnType<typeof page.locator>,
    ) => {
      const sBox = await src.boundingBox();
      const dBox = await dst.boundingBox();
      if (!sBox || !dBox) throw new Error('Handle boundingBox not found');
      await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(dBox.x + dBox.width / 2, dBox.y + dBox.height / 2, { steps: 12 });
      await page.mouse.up();
    };

    await connectHandles(startSource, newAgentTarget);
    await newAgentNode.click();
    await page.getByTestId('inspector-connect-target').click();
    await page.getByRole('option', { name: /结果交付/ }).click();

    await page.getByTestId('auto-layout-btn').click();
    await expect(page.getByTestId('publish-workflow-btn')).toBeEnabled({ timeout: 5000 });
    await page.getByTestId('publish-workflow-btn').click();
    await expect(page.getByTestId('studio-status-msg')).toContainText('已发布版本', {
      timeout: 15_000,
    });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-generic-studio.png') });

    // 流程测试已内聚到流程设计器：在同一画布内通过 StudioTestConsole 启动真实草稿测试
    await page.getByTestId('studio-test-btn').click();
    const consoleEl = page.getByTestId('studio-test-console');
    await expect(consoleEl).toBeVisible();
    await consoleEl.getByRole('textbox', { name: '业务任务描述' }).fill('验证通用流程端到端草稿测试执行');
    const testRunResponse = page.waitForResponse(
      (res) => res.url().includes('/test-runs') && res.request().method() === 'POST',
    );
    await consoleEl.getByTestId('studio-run-test-btn').click();
    const started = await testRunResponse;
    expect(started.ok(), await started.text()).toBeTruthy();
    const { runId } = (await started.json()) as { runId: string };

    await expect(
      consoleEl.getByTestId('studio-test-run-status').getByText('已完成', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-generic-studio-test.png') });

    // 草稿测试记录可追溯：可在实时执行监控中查看（不进入正式统计与全局待办）
    await page.goto(`/executions/${runId}`);
    await expect(page.getByTestId('run-status')).toHaveText('已完成', { timeout: 15_000 });

    // Clean up temporary E2E workflow
    const wfListRes = await page.request.get('/api/workflows');
    if (wfListRes.ok()) {
      const wfListBody = (await wfListRes.json()) as {
        workflows: Array<{ id: string; name: string }>;
      };
      const created = wfListBody.workflows.find((w) => w.name === wfName);
      if (created) {
        await page.request.post(`/api/workflows/${created.id}/archive`);
        await page.request.delete(`/api/workflows/${created.id}`);
      }
    }
  });

  test('2. customer outbound calc & maintenance scenario: in-place draft test -> Live -> Inspector -> Replay -> Settings', async ({
    page,
  }) => {
    await page.goto('/studio/wf_outbound_calc_maintenance');
    await expect(page.getByTestId('studio-test-btn')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('studio-test-btn').click();

    const consoleEl = page.getByTestId('studio-test-console');
    await expect(consoleEl).toBeVisible();
    await consoleEl.getByTestId('studio-test-input-batchId').fill('BATCH-2026-001');
    await consoleEl.getByTestId('studio-test-input-businessRule').fill('差异率 <= 2% 且无未核销异常行');
    const runResponse = page.waitForResponse(
      (res) => res.url().includes('/test-runs') && res.request().method() === 'POST',
    );
    await consoleEl.getByTestId('studio-run-test-btn').click();
    const started = await runResponse;
    expect(started.ok(), await started.text()).toBeTruthy();
    const { runId } = (await started.json()) as { runId: string };

    await expect(
      consoleEl.getByTestId('studio-test-run-status').getByText('已完成', { exact: true }),
    ).toBeVisible({ timeout: 25_000 });
    await expect(consoleEl.getByTestId('business-result-card')).toBeVisible();
    await expect(consoleEl.getByTestId('subagent-trace-toggle')).toBeVisible();

    // Open Live Execution page (uses immutable executed version DSL)
    await page.goto(`/executions/${runId}`);
    await expect(page.getByTestId('run-status')).toHaveText('已完成', { timeout: 15_000 });
    await expect(page.getByTestId('run-summary-bar')).toContainText('返工次数: 1');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-live-execution.png') });

    // Inspect nd_calc multi-round attempts
    await page.getByTestId('workflow-node-nd_calc').click();
    await expect(page.getByTestId('attempt-card-1')).toContainText('"dataRevision": 1');
    await expect(page.getByTestId('attempt-card-2')).toContainText('"dataRevision": 2');

    // Open Replay page and step via Radix Slider / button
    await page.goto(`/replay/${runId}`);
    await expect(page.getByTestId('replay-slider')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: '上一步' }).click();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-replay-timeline.png') });

    // Draft test hitting human-in-the-loop shows waiting_human in console (studio_test 记录不污染正式待办)
    await page.goto('/studio/wf_outbound_calc_maintenance');
    await page.getByTestId('studio-test-btn').click();
    const console2 = page.getByTestId('studio-test-console');
    await console2.getByTestId('studio-test-input-batchId').fill('BATCH-MAX-LOOP');
    await console2.getByTestId('studio-test-input-businessRule').fill('差异率 <= 2% 且无未核销异常行');
    const waitingResponse = page.waitForResponse(
      (res) => res.url().includes('/test-runs') && res.request().method() === 'POST',
    );
    await console2.getByTestId('studio-run-test-btn').click();
    const waitingStarted = await waitingResponse;
    const { runId: waitingRunId } = (await waitingStarted.json()) as { runId: string };
    await expect(
      console2.getByTestId('studio-test-run-status').getByText('待人工', { exact: true }),
    ).toBeVisible({ timeout: 25_000 });
    await page.request.post(`/api/runs/${waitingRunId}/cancel`);

    // Verify Executions semantic <table> and Settings real system status
    await page.getByTestId('nav-executions').click();
    await expect(page.locator('table')).toBeVisible();

    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('status-database')).toHaveText('已连接');
    await expect(page.getByTestId('status-engine')).toHaveText('已连接');
    await expect(page.getByTestId('status-a2a')).toHaveText('已连接');
    await expect(page.getByTestId('status-workbench')).toHaveText('未配置');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-settings-status.png') });
  });
});
