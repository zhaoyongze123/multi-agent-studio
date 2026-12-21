import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(import.meta.dirname, 'screenshots');

test.describe('Multi-Agent Studio Productized E2E', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('1. generic product capability: create workflow from scratch -> Studio node/agent/var/publish -> Workspace dynamic run', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '概览首页' })).toBeVisible();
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
    await expect(page.getByRole('link', { name: '去运行' })).toBeVisible({
      timeout: 15_000,
    });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-generic-studio.png') });

    // Run newly created workflow from Workspace dynamic form
    await page.getByTestId('nav-workspace').click();
    await page.getByTestId('workspace-workflow-select').click();
    await page.getByRole('option', { name: wfName }).click();
    await page.getByTestId('workspace-input-task').fill('验证通用流程动态表单与端到端执行');
    await page.getByTestId('workspace-submit-btn').click();

    await expect(page.getByTestId('workspace-run-status')).toHaveText('已完成', {
      timeout: 20_000,
    });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-generic-workspace.png') });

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

  test('2. customer outbound calc & maintenance scenario: Workspace -> Live -> Inspector -> Replay -> Max-loop Inbox', async ({
    page,
  }) => {
    await page.goto('/workspace');

    // Select customer preset workflow via generic Workspace
    await page.getByTestId('workspace-workflow-select').click();
    await page.getByRole('option', { name: '出库数据计算与维护审批流程' }).click();

    await page.getByTestId('workspace-input-batchId').fill('BATCH-2026-001');
    await page.getByTestId('workspace-input-businessRule').fill('差异率 <= 2% 且无未核销异常行');
    await page.getByTestId('workspace-input-applicant').fill('财务核算专员');
    await page.getByTestId('workspace-submit-btn').click();

    await expect(page.getByTestId('workspace-run-status')).toHaveText('已完成', {
      timeout: 25_000,
    });

    // Open Live Execution page (uses immutable executed version DSL)
    await page.getByText('打开实时监控详情').click();
    await expect(page.getByTestId('run-status')).toHaveText('已完成');
    await expect(page.getByTestId('run-summary-bar')).toContainText('返工次数: 1');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-live-execution.png') });

    // Inspect nd_calc multi-round attempts
    await page.getByTestId('workflow-node-nd_calc').click();
    await expect(page.getByTestId('attempt-card-1')).toContainText('"dataRevision": 1');
    await expect(page.getByTestId('attempt-card-2')).toContainText('"dataRevision": 2');

    // Open Replay page and step via Radix Slider / button
    await page.getByText('打开历史回放').click();
    await expect(page.getByTestId('replay-slider')).toBeVisible();
    await page.getByRole('button', { name: '上一步' }).click();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-replay-timeline.png') });

    // Trigger BATCH-MAX-LOOP -> waiting_human -> resolve from Inbox
    await page.getByTestId('nav-workspace').click();
    await page.getByTestId('workspace-workflow-select').click();
    await page.getByRole('option', { name: '出库数据计算与维护审批流程' }).click();
    await page.getByTestId('workspace-input-batchId').fill('BATCH-MAX-LOOP');
    await page.getByTestId('workspace-input-businessRule').fill('差异率 <= 2% 且无未核销异常行');
    await page.getByTestId('workspace-submit-btn').click();

    await expect(page.getByTestId('workspace-run-status')).toHaveText('待人工', {
      timeout: 25_000,
    });

    await page.getByTestId('nav-inbox').click();
    const resolveBtn = page.locator('[data-testid^="inbox-resolve-"]').first();
    await expect(resolveBtn).toBeVisible();
    const resolveTestId = await resolveBtn.getAttribute('data-testid');
    const taskId = resolveTestId!.replace('inbox-resolve-', '');
    await page.getByTestId(`inbox-input-${taskId}-decision`).fill('人工核对差异后确认放行');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-inbox-human-task.png') });
    await resolveBtn.click();
    await expect(page.getByTestId(resolveTestId!)).toBeHidden({ timeout: 15_000 });

    // Verify Executions semantic <table> and Settings real system status
    await page.getByTestId('nav-executions').click();
    await expect(page.locator('table')).toBeVisible();

    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('status-database')).toHaveText('已连接');
    await expect(page.getByTestId('status-engine')).toHaveText('已连接');
    await expect(page.getByTestId('status-a2a')).toHaveText('已连接');
    await expect(page.getByTestId('status-workbench')).toHaveText('待平台开放');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-settings-status.png') });
  });
});
