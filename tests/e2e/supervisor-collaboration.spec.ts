import { expect, test } from '@playwright/test';
import { chatInput, chatSendBtn } from './helpers/chat';

let createdWorkflowId: string | null = null;

test.afterEach(async ({ page }) => {
  if (!createdWorkflowId) return;
  // 流程存在 Portal run 时无法删除，归档即可从已发布列表与 Dashboard 中移除，避免污染后续测试。
  await page.request.post(`/api/workflows/${createdWorkflowId}/archive`).catch(() => undefined);
  createdWorkflowId = null;
});

test('Portal supervisor group keeps planned member order and exact invocation inspector across reload', async ({
  page,
}) => {
  const wf = `wf_parallel_browser_${Date.now()}`;
  createdWorkflowId = wf;
  const app = `app_parallel_browser_${Date.now()}`;
  const dsl = {
    schemaVersion: '1.0',
    workflowId: wf,
    meta: { name: '协作浏览器验收' },
    inputs: [],
    nodes: [
      { id: 'start', type: 'start', label: '开始', config: { inputs: [] } },
      {
        id: 'sup',
        type: 'supervisor',
        label: '任务主管',
        config: {
          supervisorAgentRef: { workbenchAgentId: 'collaboration-supervisor' },
          memberAgents: [
            {
              agentRef: { workbenchAgentId: 'collaboration-worker' },
              roleDesc: '核验成员',
              maxCalls: 2,
            },
          ],
          goalTemplate: { kind: 'literal', value: '进行并行验证' },
          maxTurns: 2,
          outputSchema: [{ key: 'summary', type: 'string', required: true }],
        },
      },
      {
        id: 'end',
        type: 'end',
        label: '结束',
        config: {
          outputs: [
            {
              key: 'summary',
              value: { kind: 'ref', scope: 'node', sourceId: 'sup', path: ['output', 'summary'] },
            },
          ],
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'sup' },
      { id: 'e2', source: 'sup', target: 'end' },
    ],
  };
  await page.goto('/applications');
  const create = await page.request.post('/api/workflows', { data: { dsl } });
  expect(create.status(), await create.text()).toBe(201);
  const publish = await page.request.post(`/api/workflows/${wf}/publish`, { data: {} });
  expect(publish.status(), await publish.text()).toBe(201);
  const createApp = await page.request.post('/api/applications', {
    data: { id: app, name: '并行协作验收', workflowId: wf },
  });
  expect(createApp.status(), await createApp.text()).toBe(201);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/apps/${app}/chat`);
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).toHaveURL(new RegExp('/apps/' + app + '/chat/conv_'), { timeout: 10_000 });
  await chatInput(page).fill(
    '请对订单核验模块执行两个专业成员的并行核验：核验订单创建接口的幂等性以及异常退款状态流转是否合规，信息已完整无需再确认请直接启动协作流程。',
  );
  await expect(chatSendBtn(page)).toBeEnabled();
  await chatSendBtn(page).click();
  await expect(page).toHaveURL(new RegExp('/apps/' + app + '/chat/conv_'), { timeout: 15_000 });
  const report = page.locator('[data-testid^="agent-report-"]').last();
  const liveMembers = report.getByTestId('collaboration-group').getByTestId('report-node-sup');
  await expect(liveMembers).toHaveCount(2, { timeout: 15_000 });
  const liveIds = await liveMembers.evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-invocation-id')),
  );
  await expect(liveMembers.nth(1)).toHaveAttribute('data-status', 'succeeded');
  await expect(liveMembers.nth(0)).toHaveAttribute('data-status', 'running');
  await page.screenshot({
    path: 'tests/e2e/screenshots/supervisor-parallel-live.png',
    animations: 'disabled',
  });
  await expect(page.getByTestId('business-result-card').last()).toBeVisible({ timeout: 25_000 });
  const trace = report.getByTestId('subagent-trace-toggle');
  if ((await trace.getAttribute('aria-expanded')) !== 'true') await trace.click();
  const group = report.getByTestId('collaboration-group');
  const toggle = group.getByRole('button', { name: /并行协作/ });
  await expect(toggle).toContainText('2/2 已完成');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(group.getByTestId('report-node-sup')).toHaveCount(2);
  const ids = await group
    .getByTestId('report-node-sup')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-invocation-id')));
  expect(new Set(ids).size).toBe(2);
  expect(ids).toEqual(liveIds);
  await expect(group.getByText('成员 A 已完成核验').first()).toBeVisible();
  await expect(group.getByText('成员 B 已完成核验').first()).toBeVisible();
  await expect(group.getByText('执行业务操作').first()).toBeVisible();
  await group.getByTestId('inspect-node-sup-1').nth(1).click();
  await expect(page.getByTestId('agent-inspector')).toContainText('成员 B 已完成核验');
  await expect(page.getByTestId('agent-inspector')).not.toContainText('成员 A 已完成核验');
  await page.screenshot({ path: 'tests/e2e/screenshots/supervisor-parallel-light.png' });
  await page.reload();
  await expect(page.getByTestId('business-result-card').last()).toBeVisible();
  if ((await trace.getAttribute('aria-expanded')) !== 'true') await trace.click();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  expect(
    await group
      .getByTestId('report-node-sup')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-invocation-id'))),
  ).toEqual(ids);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByTestId('user-account-menu-trigger').click();
  const dark = page.getByRole('button', { name: /切换深色模式/ });
  await expect(dark).toBeVisible();
  await dark.click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({
    path: 'tests/e2e/screenshots/supervisor-parallel-dark.png',
    animations: 'disabled',
  });
});
