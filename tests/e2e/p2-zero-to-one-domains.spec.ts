import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { chatInput, chatSendBtn } from './helpers/chat';

/**
 * P2 三领域零到一独立验收：
 * - 必须在独立空白环境运行（E2E_SKIP_DEMO_SEED=1，数据库无工作流/应用）；
 * - 所有 Agent、工作流、应用均通过正式前端配置入口创建，不导入业务预设、不直接写 DSL/数据库；
 * - 每个领域执行：配置 → 草稿调试 → 发布 → 应用绑定 → 用户端任务触发 → 多 Agent 执行 → 结果交付 → 历史回放；
 * - 每个领域包含独立业务结果断言（工具调用副作用、结构化输出、回放返工次数等）。
 */

const SKIP = process.env.E2E_SKIP_DEMO_SEED !== '1';
const API_BASE = process.env.P2_API_URL || `http://127.0.0.1:${process.env.PORT || 3100}`;
const SANDBOX_BASE =
  process.env.P2_SANDBOX_URL || `http://127.0.0.1:${process.env.A2A_TEST_SERVICE_PORT || 4100}`;
const ADMIN_HEADERS = { 'x-dev-role': 'admin' };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function apiGet<T = Record<string, unknown>>(
  request: APIRequestContext,
  path: string,
): Promise<T> {
  const res = await request.get(`${API_BASE}${path}`, { headers: ADMIN_HEADERS });
  expect(res.ok(), `GET ${path} 返回 ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

interface AgentSpec {
  id: string;
  name: string;
  prompt: string;
  tools?: string[];
}

/** 通过统一 Agent 管理入口创建并发布 Native Agent（模型、提示词、Connector 工具授权均经 UI 配置）。 */
async function createAndPublishAgentViaUi(page: Page, spec: AgentSpec): Promise<void> {
  await page.goto('/agents');
  await expect(page.getByRole('heading', { name: 'Agent 管理' })).toBeVisible();
  await page.getByTestId('sandbox-create-agent-btn').click();
  await page.getByTestId('sandbox-agent-name-input').fill(spec.name);
  await page.getByTestId('sandbox-agent-id-input').fill(spec.id);

  if (spec.tools && spec.tools.length > 0) {
    await page.getByTestId('agent-tab-tools').click();
    await page.getByTestId('sandbox-agent-connector-conn_outbound_business').click();
    for (const tool of spec.tools) {
      await page.getByTestId(`sandbox-agent-tool-${tool}`).click();
    }
  }

  await page.getByTestId('agent-tab-model').click();
  await page.getByTestId('sandbox-agent-model-select').click();
  await page.getByRole('option', { name: /DeepSeek Chat/ }).click();

  await page.getByTestId('agent-tab-prompt').click();
  await page.getByTestId('sandbox-agent-prompt-input').fill(spec.prompt);

  await page.getByTestId('sandbox-save-agent-btn').click();
  await page.locator('[data-sonner-toast]').filter({ hasText: '已创建草稿 Agent' }).waitFor();

  await page.getByTestId('agent-tab-versions').click();
  await page.getByTestId('publish-agent-btn').click();

  // 发布成功后 Native Agent 会同步到统一 Agent 管理发现列表，Studio 与用户端才能发现该 Agent
  await expect
    .poll(
      async () => {
        const data = await apiGet<{ agents: Array<{ agentId: string }> }>(page.request, '/api/agents');
        return data.agents.some((a) => a.agentId === spec.id);
      },
      { timeout: 15_000, message: `Agent ${spec.id} 发布后应出现在统一 Agent 管理发现列表` },
    )
    .toBe(true);

  await page.getByRole('button', { name: '关闭', exact: true }).first().click();
}

async function openBlankWorkflowViaUi(page: Page, name: string): Promise<string> {
  await page.goto('/workflows');
  await page.getByTestId('create-workflow-btn').click();
  await page.getByTestId('wf-template-blank').click();
  await page.getByTestId('new-workflow-name-input').fill(name);
  await page.getByTestId('confirm-create-workflow-btn').click();
  await page.waitForURL(/\/studio\//);
  await page.getByTestId('workflow-node-nd_start').waitFor();
  const url = page.url();
  const workflowId = url.split('/studio/')[1]!.split(/[?#]/)[0]!;
  return workflowId;
}

async function selectRadixOption(page: Page, triggerTestId: string, optionName: string) {
  await page.getByTestId(triggerTestId).click();
  await page.getByRole('option', { name: optionName, exact: true }).click();
}

async function selectAgentInPicker(page: Page, triggerTestId: string, agentName: string) {
  await page.getByTestId(triggerTestId).click();
  await page.getByPlaceholder('搜索 Agent 名称、分类或能力...').fill(agentName);
  await page
    .locator('[data-radix-popper-content-wrapper]')
    .last()
    .getByRole('button', { name: new RegExp(escapeRegExp(agentName)) })
    .click();
}

async function currentInspectorNodeId(page: Page): Promise<string> {
  const text = await page.locator('[data-testid="agent-inspector"] .font-mono').first().innerText();
  return text.trim();
}

interface FieldSpec {
  label: string;
  type?: 'string' | 'number' | 'boolean' | 'object' | 'array';
  example?: string;
  required?: boolean;
}

const TYPE_LABELS: Record<NonNullable<FieldSpec['type']>, string> = {
  string: '文本',
  number: '数字',
  boolean: '是 / 否',
  object: '结构化对象',
  array: '列表',
};

async function setSchemaFieldsViaUi(
  page: Page,
  prefix: string,
  fields: FieldSpec[],
  options: { supportExample?: boolean } = {},
): Promise<void> {
  const rows = page.locator(`[data-testid^="${prefix}-row-"]`);
  while ((await rows.count()) > 0) {
    await page.getByTestId(`${prefix}-del-0`).click();
    await page.waitForTimeout(30);
  }
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i]!;
    await page.getByTestId(`${prefix}-add`).click();
    await page.getByTestId(`${prefix}-label-${i}`).fill(field.label);
    const type = field.type ?? 'string';
    if (type !== 'string') {
      await selectRadixOption(page, `${prefix}-type-${i}`, TYPE_LABELS[type]);
    }
    if (options.supportExample && field.example !== undefined) {
      await page.getByTestId(`${prefix}-example-${i}`).fill(field.example);
    }
    if (field.required) {
      await page.getByTestId(`${prefix}-required-${i}`).click();
    }
  }
}

async function addNodeViaPalette(
  page: Page,
  type: 'agent' | 'condition' | 'parallel' | 'end',
  label: string,
): Promise<string> {
  if (type === 'parallel') {
    const toggle = page.getByTestId('palette-advanced-toggle');
    if ((await toggle.count()) > 0) await toggle.click();
  }
  await page.getByTestId(`palette-add-${type}`).click();
  await page.getByTestId('agent-inspector').waitFor();
  const id = await currentInspectorNodeId(page);
  await page.getByTestId('inspector-node-label').fill(label);
  return id;
}

async function selectNode(page: Page, nodeId: string) {
  const node = page.getByTestId(`workflow-node-${nodeId}`);
  await node.waitFor({ state: 'attached' });
  // 画布节点可能位于缩放后的可视区边缘或被侧栏遮挡，直接派发点击事件触发 React Flow 的节点选中
  await node.dispatchEvent('click');
  await expect(page.locator('[data-testid="agent-inspector"] .font-mono').first()).toHaveText(
    nodeId,
  );
}

/** 使用 Studio 自带的 ELK 自动布局展开节点，避免新增节点默认坐标重叠导致后续无法点选。 */
async function autoLayoutCanvas(page: Page): Promise<void> {
  await page.getByTestId('auto-layout-btn').click();
  await page.waitForTimeout(900);
}

async function configureAgentNodeViaUi(
  page: Page,
  nodeId: string,
  spec: {
    agentName: string;
    instruction: string;
    outputs: FieldSpec[];
  },
): Promise<void> {
  await selectNode(page, nodeId);
  await selectAgentInPicker(page, 'inspector-agent-select', spec.agentName);

  const cm = page.locator('[data-testid="agent-inspector"] .cm-content');
  await cm.waitFor({ state: 'visible' });
  await cm.click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.keyboard.insertText(spec.instruction);

  await setSchemaFieldsViaUi(page, 'agent-output-schema', spec.outputs);
}

async function connectNodesViaUi(
  page: Page,
  sourceId: string,
  targetLabel: string,
  sourcePortLabel?: string,
): Promise<void> {
  await selectNode(page, sourceId);
  if (sourcePortLabel) {
    await selectRadixOption(page, 'inspector-source-port-select', sourcePortLabel);
  }
  await selectRadixOption(page, 'inspector-connect-target', targetLabel);
}

async function configureConditionViaUi(
  page: Page,
  nodeId: string,
  spec: { variableToken: string; value: string },
): Promise<void> {
  await selectNode(page, nodeId);
  await page.getByTestId('condition-visual-var-0').fill(spec.variableToken);
  await page.getByTestId('condition-visual-val-0').fill(spec.value);
}

async function configureEndOutputsViaUi(
  page: Page,
  rows: Array<{ key: string; token: string }>,
): Promise<void> {
  await selectNode(page, 'nd_end');
  const editor = page.getByTestId('end-outputs-editor');
  for (let i = 0; i < rows.length; i += 1) {
    await editor.getByRole('button', { name: /新增绑定/ }).click();
    await editor
      .locator('input[placeholder="输出键名 (如 summary / passed)"]')
      .nth(i)
      .fill(rows[i]!.key);
    await editor
      .locator('input[placeholder="变量路径，如 start.batchId"]')
      .nth(i)
      .fill(rows[i]!.token);
  }
}

async function saveWorkflowViaUi(page: Page): Promise<void> {
  await page.getByTestId('save-workflow-btn').click();
  await expect(page.getByTestId('studio-status-msg')).toContainText('草稿已保存');
}

async function publishWorkflowViaUi(page: Page): Promise<void> {
  await page.getByTestId('publish-workflow-btn').click();
  await expect(page.getByTestId('studio-status-msg')).toContainText(/已发布版本 v\d+/);
}

async function runStudioDraftTestViaUi(
  page: Page,
  input: Record<string, string>,
): Promise<{ runId: string; run: Record<string, unknown> }> {
  await page.getByTestId('studio-test-btn').click();
  await page.getByTestId('studio-test-console').waitFor();
  for (const [key, value] of Object.entries(input)) {
    await page.getByTestId(`studio-test-input-${key}`).fill(value);
  }
  await page.getByTestId('studio-run-test-btn').click();
  const status = page.locator('[data-testid="studio-test-run-status"]');
  await expect(status).toContainText(/已完成|失败/, { timeout: 180_000 });

  const workflowId = page.url().split('/studio/')[1]!.split(/[?#]/)[0]!;
  const runs = await apiGet<{ runs: Array<Record<string, unknown>> }>(
    page.request,
    '/api/runs?includeTest=true&includePayload=true',
  );
  const run = runs.runs.find(
    (r) => r.workflowId === workflowId && r.triggerSource === 'studio_test',
  );
  expect(run, '草稿测试应产生 studio_test 运行记录').toBeTruthy();
  return { runId: String(run!.id), run: run! };
}

interface AppSpec {
  name: string;
  mainAgentName: string;
  mainAgentPrompt: string;
  workflowId: string;
  workflowName: string;
  toolAlias: string;
  toolDescription: string;
}

async function createAndPublishAppViaUi(page: Page, spec: AppSpec): Promise<Record<string, unknown>> {
  await page.goto('/applications');
  await page.getByTestId('create-app-btn').click();
  await page.getByTestId('app-name-input').fill(spec.name);

  await page.getByTestId('app-tab-agent').click();
  await selectAgentInPicker(page, 'app-main-agent-select', spec.mainAgentName);
  await page.locator('#app-main-agent-prompt').fill(spec.mainAgentPrompt);

  await page.getByTestId('app-tab-workflows').click();
  await selectRadixOption(page, 'app-primary-workflow-select', spec.workflowName);
  await page.getByTestId(`app-tool-cfg-toggle-${spec.workflowId}`).click();
  await page.getByTestId(`app-tool-alias-${spec.workflowId}`).fill(spec.toolAlias);
  await page.getByTestId(`app-tool-desc-${spec.workflowId}`).fill(spec.toolDescription);

  await page.getByTestId('save-app-btn').click();
  await page.locator('[data-sonner-toast]').filter({ hasText: '已创建草稿应用' }).waitFor();

  await page.getByTestId('app-tab-versions').click();
  await page.getByTestId('publish-app-btn').click();
  await expect
    .poll(
      async () => {
        const data = await apiGet<{ applications: Array<Record<string, unknown>> }>(
          page.request,
          '/api/applications',
        );
        const app = data.applications.find((a) => a.name === spec.name);
        return Number(app?.publishedAppVersion ?? 0);
      },
      { timeout: 15_000, message: `应用 ${spec.name} 应发布成功` },
    )
    .toBeGreaterThan(0);

  const data = await apiGet<{ applications: Array<Record<string, unknown>> }>(
    page.request,
    '/api/applications',
  );
  const app = data.applications.find((a) => a.name === spec.name);
  expect(app).toBeTruthy();
  return app!;
}

async function triggerAppViaPortalAndWaitRun(
  page: Page,
  appId: string,
  message: string,
): Promise<Record<string, unknown>> {
  await page.goto('/apps');
  const card = page.getByTestId(`portal-app-${appId}`);
  await card.waitFor();
  await card.getByRole('link', { name: /进入对话/ }).click();
  await page.waitForURL(/\/chat/);
  await chatInput(page).waitFor();
  await chatInput(page).fill(message);
  await chatSendBtn(page).click();

  let run: Record<string, unknown> | undefined;
  await expect
    .poll(
      async () => {
        const data = await apiGet<{ runs: Array<Record<string, unknown>> }>(
          page.request,
          '/api/runs?includePayload=true',
        );
        run = data.runs.find((r) => r.applicationId === appId);
        if (!run) return 'no_run';
        return run.status;
      },
      { timeout: 240_000, intervals: [2000], message: '用户端对话应触发工作流并执行完成' },
    )
    .toMatch(/completed|failed/);
  expect(run!.status, `运行失败：${String(run!.error ?? '')}`).toBe('completed');

  // 等待对话端异步结果汇报与业务结果卡片呈现
  await page
    .locator('[data-testid^="agent-report-"]')
    .first()
    .waitFor({ state: 'visible', timeout: 90_000 });
  return run!;
}

async function assertReplayPage(
  page: Page,
  runId: string,
  options: { expectReworkAtLeast?: number; expectedTexts?: string[] } = {},
): Promise<void> {
  await page.goto(`/replay/${runId}`);
  await page.getByTestId('run-summary-bar').waitFor();
  await expect(page.getByTestId('run-status')).toContainText('已完成');
  await expect(page.getByTestId('replay-slider')).toBeVisible();
  if (options.expectReworkAtLeast !== undefined) {
    const summary = await page.getByTestId('run-summary-bar').innerText();
    const match = /返工次数:\s*(\d+)/.exec(summary);
    expect(match, `回放摘要应包含返工次数，实际：${summary}`).toBeTruthy();
    expect(Number(match![1])).toBeGreaterThanOrEqual(options.expectReworkAtLeast);
  }
  if (options.expectedTexts) {
    const bodyText = await page.locator('body').innerText();
    for (const text of options.expectedTexts) {
      expect(bodyText).toContain(text);
    }
  }
}

test.describe('P2 三领域零到一独立验收（空白环境）', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(SKIP, '仅在独立空白环境（E2E_SKIP_DEMO_SEED=1）运行');

  test.beforeEach(async ({ page }) => {
    page.setDefaultTimeout(25_000);
  });

  test.beforeAll(async ({ request }) => {
    const [workflowsData, appsData] = await Promise.all([
      apiGet<{ workflows: unknown[] }>(request, '/api/workflows'),
      apiGet<{ applications: unknown[] }>(request, '/api/applications'),
    ]);
    expect(
      workflowsData.workflows.length,
      'P2 零到一验收必须从空白环境出发：当前已存在工作流',
    ).toBe(0);
    expect(
      appsData.applications.length,
      'P2 零到一验收必须从空白环境出发：当前已存在应用',
    ).toBe(0);
  });

  test('领域一：出库数据计算与维护审批（工具调用 + 条件返工 + 审批副作用）', async ({
    page,
  }) => {
    test.setTimeout(420_000);
    const prefix = 'p2d1';
    const batchId = 'BATCH-2026-001';

    const mainAgentName = `${prefix} 出库主控助手`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-main`,
      name: mainAgentName,
      prompt:
        '你是出库核算与维护审批应用的主助手。当用户提供出库批次号并要求核算、差异处理或审批时，必须调用可用的工作流工具发起流程，禁止自行编造业务数据或假装流程已完成。',
    });
    const calcAgentName = `${prefix} 出库核算 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-calc`,
      name: calcAgentName,
      tools: ['query_outbound_batch', 'calculate_discrepancy'],
      prompt:
        '你是出库核算专家。必须调用 calculate_discrepancy 工具获取指定批次的真实台账数据，禁止编造任何数量或差异率。\n' +
        '拿到工具结果后，只输出一个 JSON 对象，字段：passed（布尔，差异率<=2% 且无异常明细时为 true）、' +
        'summary（中文结论，必须包含实发总量、开票总量、差异率百分比与异常 SKU 名称）、discrepancyRate（数字百分比，如 6.25）。',
    });
    const reviewAgentName = `${prefix} 风控复核 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-review`,
      name: reviewAgentName,
      tools: ['check_outbound_policy', 'sync_outbound_batch'],
      prompt:
        '你是出库风控复核专家。输入中包含批次号 batchId 与核算结论 passed。\n' +
        '1. 先调用 check_outbound_policy 工具核验风险。\n' +
        '2. 如果输入 passed 为 false：必须调用 sync_outbound_batch 工具同步修正台账，然后只输出 JSON：' +
        '{"passed": false, "reworked": true, "riskLevel": "high", "summary": "已触发台账同步修正并打回重新核算"}。\n' +
        '3. 如果输入 passed 为 true：不要调用 sync_outbound_batch，只输出 JSON：' +
        '{"passed": true, "reworked": false, "riskLevel": "low", "summary": "复核通过，可提交审批"}。',
    });
    const approvalAgentName = `${prefix} 审批提交 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-approval`,
      name: approvalAgentName,
      tools: ['submit_approval_order'],
      prompt:
        '你是审批提交专员。收到复核通过的批次结论后，必须调用 submit_approval_order 工具提交正式审批单（batchId 使用输入批次号，summary 填写复核摘要）。\n' +
        '然后只输出 JSON：{"approvalId": "工具返回的 approvalId 原值", "approved": true, "summary": "审批单已提交，编号 <approvalId>"}。',
    });

    const workflowName = `${prefix} 出库核算与维护审批流程`;
    const workflowId = await openBlankWorkflowViaUi(page, workflowName);

    await selectNode(page, 'nd_start');
    await setSchemaFieldsViaUi(
      page,
      'start-inputs-schema',
      [{ label: 'batchId', example: batchId, required: true }],
      { supportExample: true },
    );

    const calcNodeId = await addNodeViaPalette(page, 'agent', '出库核算 Agent');
    const reviewNodeId = await addNodeViaPalette(page, 'agent', '风控复核 Agent');
    const conditionNodeId = await addNodeViaPalette(page, 'condition', '是否复核通过');
    const approvalNodeId = await addNodeViaPalette(page, 'agent', '审批提交 Agent');
    await autoLayoutCanvas(page);

    await configureAgentNodeViaUi(page, calcNodeId, {
      agentName: calcAgentName,
      instruction: `请调用工具 calculate_discrepancy 核算批次 {{start.batchId}} 的出库差异，只输出约定的 JSON。`,
      outputs: [
        { label: 'passed', type: 'boolean' },
        { label: 'summary', type: 'string' },
        { label: 'discrepancyRate', type: 'number' },
      ],
    });
    await configureAgentNodeViaUi(page, reviewNodeId, {
      agentName: reviewAgentName,
      instruction: `批次：{{start.batchId}}\n核算结论 passed={{${calcNodeId}.output.passed}}，核算摘要：{{${calcNodeId}.output.summary}}`,
      outputs: [
        { label: 'passed', type: 'boolean' },
        { label: 'reworked', type: 'boolean' },
        { label: 'riskLevel', type: 'string' },
        { label: 'summary', type: 'string' },
      ],
    });
    await configureAgentNodeViaUi(page, approvalNodeId, {
      agentName: approvalAgentName,
      instruction: `批次：{{start.batchId}}\n复核摘要：{{${reviewNodeId}.output.summary}}`,
      outputs: [
        { label: 'approvalId', type: 'string' },
        { label: 'approved', type: 'boolean' },
        { label: 'summary', type: 'string' },
      ],
    });

    await configureConditionViaUi(page, conditionNodeId, {
      variableToken: `${reviewNodeId}.output.passed`,
      value: 'true',
    });

    await connectNodesViaUi(page, 'nd_start', '出库核算 Agent');
    await connectNodesViaUi(page, calcNodeId, '风控复核 Agent');
    await connectNodesViaUi(page, reviewNodeId, '是否复核通过');
    await connectNodesViaUi(page, conditionNodeId, '审批提交 Agent', '条件成立');
    await connectNodesViaUi(page, approvalNodeId, '结果交付');
    await connectNodesViaUi(page, conditionNodeId, '出库核算 Agent', '默认兜底分支');

    // 将「兜底」分支连线标记为返工边，形成核算-复核-返工的受控循环
    await saveWorkflowViaUi(page);
    const wfData = await apiGet<{ workflow: { draftDsl: { edges: Array<Record<string, unknown>> } } }>(
      page.request,
      `/api/workflows/${workflowId}`,
    );
    const reworkEdge = wfData.workflow.draftDsl.edges.find(
      (e) => e.source === conditionNodeId && e.target === calcNodeId,
    );
    expect(reworkEdge, '应存在条件兜底到核算节点的连线').toBeTruthy();
    await page.getByTestId(`rf__edge-${String(reworkEdge!.id)}`).dispatchEvent('click');
    await page.getByTestId('edge-inspector').waitFor();
    await page.getByTestId('edge-rework-checkbox').click();
    await page.locator('#edge-max-rework-input').fill('2');
    await page.getByRole('button', { name: '关闭连线属性' }).click();

    await configureEndOutputsViaUi(page, [
      { key: 'approved', token: `${approvalNodeId}.output.approved` },
      { key: 'approvalId', token: `${approvalNodeId}.output.approvalId` },
      { key: 'summary', token: `${approvalNodeId}.output.summary` },
      { key: 'finalPassed', token: `${reviewNodeId}.output.passed` },
    ]);

    await saveWorkflowViaUi(page);

    // 草稿调试：第一轮未通过 → 复核同步台账并返工 → 第二轮通过 → 提交审批
    const draftTest = await runStudioDraftTestViaUi(page, { batchId });
    expect(draftTest.run.status).toBe('completed');
    const draftOutput = draftTest.run.outputJson as Record<string, unknown>;
    expect(draftOutput.finalPassed).toBe(true);
    expect(draftOutput.approved).toBe(true);
    expect(String(draftOutput.approvalId)).toMatch(/^APR-[A-F0-9]{8}$/);

    // 返工与工具副作用断言：台账数据版本被同步为 2，审批单落在隔离模拟系统
    const historyRes = await page.request.get(`${API_BASE}/api/runs/${draftTest.runId}/events/history`, {
      headers: ADMIN_HEADERS,
    });
    expect(historyRes.ok()).toBeTruthy();
    const history = (await historyRes.json()) as {
      events: Array<{ type?: string; payload?: Record<string, unknown> }>;
    };
    const reworkTraversed = history.events.some(
      (ev) => ev.type === 'edge.traversed' && ev.payload?.edgeId === reworkEdge!.id,
    );
    expect(reworkTraversed, '返工边应至少被实际经过一次').toBe(true);

    const approvalsRes = await page.request.get(`${SANDBOX_BASE}/mock-systems/approvals`);
    expect(approvalsRes.ok()).toBeTruthy();
    const approvals = (await approvalsRes.json()) as {
      approvals: Array<Record<string, unknown>>;
    };
    const approval = approvals.approvals.find(
      (a) => a.batchId === batchId && a.runId === draftTest.runId,
    );
    expect(approval, '应通过 submit_approval_order 生成审批单').toBeTruthy();
    expect(approval!.status).toBe('SUBMITTED');
    expect(Number(approval!.dataRevision)).toBe(2);

    const batchRes = await page.request.get(
      `${SANDBOX_BASE}/mock-systems/outbound/batches/${batchId}?runId=${encodeURIComponent(draftTest.runId)}`,
    );
    expect(batchRes.ok()).toBeTruthy();
    const batch = (await batchRes.json()) as {
      dataRevision: number;
      items: Array<{ shippedQty: number; billedQty: number }>;
    };
    expect(batch.dataRevision).toBe(2);
    for (const item of batch.items) {
      expect(item.billedQty).toBe(item.shippedQty);
    }

    await publishWorkflowViaUi(page);

    const app = await createAndPublishAppViaUi(page, {
      name: `${prefix} 出库核算审批应用`,
      mainAgentName,
      mainAgentPrompt:
        '当用户提出出库批次核算或维护审批请求时，必须调用工作流工具 start_outbound_flow，并传入 batchId 参数；不要自行计算或编造结果。',
      workflowId,
      workflowName,
      toolAlias: 'start_outbound_flow',
      toolDescription:
        '发起出库批次差异核算与维护审批流程，必填参数 batchId（出库批次号，如 BATCH-2026-001）',
    });

    const run = await triggerAppViaPortalAndWaitRun(
      page,
      String(app.id),
      `请核算出库批次 ${batchId} 的差异并提交维护审批`,
    );
    const output = run.outputJson as Record<string, unknown>;
    expect(output.finalPassed).toBe(true);
    expect(output.approved).toBe(true);
    expect(String(output.approvalId)).toMatch(/^APR-[A-F0-9]{8}$/);

    // 用户端结果交付可见审批编号与业务结论
    const chatText = await page.locator('body').innerText();
    expect(chatText).toContain(String(output.approvalId));

    await assertReplayPage(page, String(run.id), {
      expectReworkAtLeast: 1,
      expectedTexts: ['出库核算 Agent'],
    });
  });

  test('领域二：研发需求评审与架构设计（并行分析 + 约束一致性评审）', async ({ page }) => {
    test.setTimeout(420_000);
    const prefix = 'p2d2';

    const mainAgentName = `${prefix} 研发评审主控助手`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-main`,
      name: mainAgentName,
      prompt:
        '你是研发需求评审与架构设计应用的主助手。当用户提出研发需求评审请求时，必须调用可用的工作流工具发起流程，并完整传递 requirement 与 constraints 参数，不要自行编造评审结论。',
    });
    const analystAgentName = `${prefix} 需求分析 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-analyst`,
      name: analystAgentName,
      prompt:
        '你是资深需求分析师。根据输入的需求与约束，只输出一个 JSON 对象：' +
        '{"analysis": "中文需求分析，必须包含核心目标与可验收标准", "risks": "至少两条需求风险，用分号分隔"}。',
    });
    const riskAgentName = `${prefix} 合规风险 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-risk`,
      name: riskAgentName,
      prompt:
        '你是安全与合规风险专家。根据输入的需求与约束，只输出一个 JSON 对象：' +
        '{"complianceRisk": "中文合规与安全风险分析", "suggestions": "可落地的控制措施建议"}。',
    });
    const architectAgentName = `${prefix} 架构设计 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-architect`,
      name: architectAgentName,
      prompt:
        '你是首席架构师。根据需求、约束、需求分析与合规风险分析，只输出一个 JSON 对象：' +
        '{"designDoc": "中文架构设计文档，必须原样包含约束中的关键技术要求（如事件驱动、等保三级、多租户隔离）", ' +
        '"architectureSummary": "架构方案摘要", "techStack": "关键技术栈，用逗号分隔"}。',
    });
    const reviewerAgentName = `${prefix} 架构评审 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-reviewer`,
      name: reviewerAgentName,
      prompt:
        '你是架构评审专家。根据约束、需求分析与设计文档，只输出一个 JSON 对象：' +
        '{"passed": 布尔, "riskLevel": "low" 或 "medium" 或 "high", "comments": "中文评审意见"}。\n' +
        '判定规则：只有当 designDoc 原样包含约束中的关键技术要求（例如事件驱动、等保三级、多租户隔离）且 analysis 非空时，passed 才能为 true 且 riskLevel 为 "low"；否则 passed 为 false 且 riskLevel 为 "high"。',
    });

    const workflowName = `${prefix} 研发需求评审与架构设计流程`;
    const workflowId = await openBlankWorkflowViaUi(page, workflowName);

    await selectNode(page, 'nd_start');
    await setSchemaFieldsViaUi(
      page,
      'start-inputs-schema',
      [
        {
          label: 'requirement',
          example: '构建支持多租户的实时订单事件处理平台，提供幂等接入与监控告警能力',
          required: true,
        },
        {
          label: 'constraints',
          example: '必须采用事件驱动架构；满足等保三级；支持多租户隔离',
          required: true,
        },
      ],
      { supportExample: true },
    );

    const parallelNodeId = await addNodeViaPalette(page, 'parallel', '并行需求与风险分析');
    const analystNodeId = await addNodeViaPalette(page, 'agent', '需求分析 Agent');
    const riskNodeId = await addNodeViaPalette(page, 'agent', '合规风险 Agent');
    const architectNodeId = await addNodeViaPalette(page, 'agent', '架构设计 Agent');
    const reviewerNodeId = await addNodeViaPalette(page, 'agent', '架构评审 Agent');
    const conditionNodeId = await addNodeViaPalette(page, 'condition', '评审是否通过');
    await autoLayoutCanvas(page);

    await configureAgentNodeViaUi(page, analystNodeId, {
      agentName: analystAgentName,
      instruction: `需求：{{start.requirement}}\n约束：{{start.constraints}}\n请输出约定的 JSON。`,
      outputs: [
        { label: 'analysis', type: 'string' },
        { label: 'risks', type: 'string' },
      ],
    });
    await configureAgentNodeViaUi(page, riskNodeId, {
      agentName: riskAgentName,
      instruction: `需求：{{start.requirement}}\n约束：{{start.constraints}}\n请输出约定的 JSON。`,
      outputs: [
        { label: 'complianceRisk', type: 'string' },
        { label: 'suggestions', type: 'string' },
      ],
    });
    await configureAgentNodeViaUi(page, architectNodeId, {
      agentName: architectAgentName,
      instruction:
        `需求：{{start.requirement}}\n约束：{{start.constraints}}\n` +
        `需求分析：{{${analystNodeId}.output.analysis}}\n合规风险分析：{{${riskNodeId}.output.complianceRisk}}\n请输出约定的 JSON。`,
      outputs: [
        { label: 'designDoc', type: 'string' },
        { label: 'architectureSummary', type: 'string' },
        { label: 'techStack', type: 'string' },
      ],
    });
    await configureAgentNodeViaUi(page, reviewerNodeId, {
      agentName: reviewerAgentName,
      instruction:
        `约束：{{start.constraints}}\n需求分析：{{${analystNodeId}.output.analysis}}\n` +
        `设计文档：{{${architectNodeId}.output.designDoc}}\n请输出约定的 JSON。`,
      outputs: [
        { label: 'passed', type: 'boolean' },
        { label: 'riskLevel', type: 'string' },
        { label: 'comments', type: 'string' },
      ],
    });
    await configureConditionViaUi(page, conditionNodeId, {
      variableToken: `${reviewerNodeId}.output.passed`,
      value: 'true',
    });

    await connectNodesViaUi(page, 'nd_start', '并行需求与风险分析');
    await connectNodesViaUi(page, parallelNodeId, '需求分析 Agent', 'branch_a');
    await connectNodesViaUi(page, parallelNodeId, '合规风险 Agent', 'branch_b');
    await connectNodesViaUi(page, analystNodeId, '架构设计 Agent');
    await connectNodesViaUi(page, riskNodeId, '架构设计 Agent');
    await connectNodesViaUi(page, architectNodeId, '架构评审 Agent');
    await connectNodesViaUi(page, reviewerNodeId, '评审是否通过');
    await connectNodesViaUi(page, conditionNodeId, '结果交付', '条件成立');
    await connectNodesViaUi(page, conditionNodeId, '架构设计 Agent', '默认兜底分支');

    await saveWorkflowViaUi(page);
    const wfData = await apiGet<{ workflow: { draftDsl: { edges: Array<Record<string, unknown>> } } }>(
      page.request,
      `/api/workflows/${workflowId}`,
    );
    const reworkEdge = wfData.workflow.draftDsl.edges.find(
      (e) => e.source === conditionNodeId && e.target === architectNodeId,
    );
    expect(reworkEdge).toBeTruthy();
    await page.getByTestId(`rf__edge-${String(reworkEdge!.id)}`).dispatchEvent('click');
    await page.getByTestId('edge-inspector').waitFor();
    await page.getByTestId('edge-rework-checkbox').click();
    await page.locator('#edge-max-rework-input').fill('2');
    await page.getByRole('button', { name: '关闭连线属性' }).click();

    await configureEndOutputsViaUi(page, [
      { key: 'passed', token: `${reviewerNodeId}.output.passed` },
      { key: 'riskLevel', token: `${reviewerNodeId}.output.riskLevel` },
      { key: 'designDoc', token: `${architectNodeId}.output.designDoc` },
      { key: 'analysis', token: `${analystNodeId}.output.analysis` },
      { key: 'complianceRisk', token: `${riskNodeId}.output.complianceRisk` },
      { key: 'comments', token: `${reviewerNodeId}.output.comments` },
    ]);

    await saveWorkflowViaUi(page);

    const requirement = '构建支持多租户的实时订单事件处理平台，提供幂等接入与监控告警能力';
    const constraints = '必须采用事件驱动架构；满足等保三级；支持多租户隔离';
    const draftTest = await runStudioDraftTestViaUi(page, { requirement, constraints });
    expect(draftTest.run.status).toBe('completed');
    const draftOutput = draftTest.run.outputJson as Record<string, unknown>;
    expect(draftOutput.passed).toBe(true);
    expect(draftOutput.riskLevel).toBe('low');
    expect(String(draftOutput.designDoc)).toContain('事件驱动');
    expect(String(draftOutput.designDoc)).toContain('等保三级');
    expect(String(draftOutput.analysis).length).toBeGreaterThan(10);
    expect(String(draftOutput.complianceRisk).length).toBeGreaterThan(5);

    // 并行分支两路 Agent 均实际执行
    const snapshotRes = await page.request.get(`${API_BASE}/api/runs/${draftTest.runId}/snapshot`, {
      headers: ADMIN_HEADERS,
    });
    const snapshotBody = (await snapshotRes.json()) as {
      nodeExecutions: Array<{ nodeId: string }>;
    };
    const executedNodeIds = new Set(snapshotBody.nodeExecutions.map((e) => e.nodeId));
    expect(executedNodeIds.has(analystNodeId)).toBe(true);
    expect(executedNodeIds.has(riskNodeId)).toBe(true);
    expect(executedNodeIds.has(architectNodeId)).toBe(true);
    expect(executedNodeIds.has(reviewerNodeId)).toBe(true);

    await publishWorkflowViaUi(page);

    const app = await createAndPublishAppViaUi(page, {
      name: `${prefix} 研发需求评审应用`,
      mainAgentName,
      mainAgentPrompt:
        '当用户提出研发需求评审请求时，必须调用工作流工具 start_requirement_review。调用时 requirement 传入用户消息中“需求：”之后的原文，constraints 传入“约束：”之后的原文；不要自行编造评审结论。',
      workflowId,
      workflowName,
      toolAlias: 'start_requirement_review',
      toolDescription:
        '发起研发需求评审与架构设计流程，必填参数 requirement（需求原文）与 constraints（技术约束原文）',
    });

    const run = await triggerAppViaPortalAndWaitRun(
      page,
      String(app.id),
      `请评审研发需求并输出架构设计。需求：${requirement}。约束：${constraints}。`,
    );
    const output = run.outputJson as Record<string, unknown>;
    expect(output.passed).toBe(true);
    expect(output.riskLevel).toBe('low');
    expect(String(output.designDoc)).toContain('事件驱动');
    expect(String(output.designDoc)).toContain('等保三级');
    expect(String(output.analysis).length).toBeGreaterThan(10);

    const chatText = await page.locator('body').innerText();
    expect(chatText).toContain('事件驱动');

    await assertReplayPage(page, String(run.id), {
      expectedTexts: ['架构设计 Agent'],
    });
  });

  test('领域三：经营数据分析与决策简报（结构化计算 + 决策建议）', async ({ page }) => {
    test.setTimeout(420_000);
    const prefix = 'p2d3';

    const mainAgentName = `${prefix} 经营分析主控助手`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-main`,
      name: mainAgentName,
      prompt:
        '你是经营数据分析与决策简报应用的主助手。当用户提供经营数据并要求分析或生成决策简报时，必须调用可用的工作流工具发起流程，并传入 period、revenue、cost、target 四个参数，不要自行计算。',
    });
    const analystAgentName = `${prefix} 经营分析 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-analyst`,
      name: analystAgentName,
      prompt:
        '你是经营数据分析师。根据输入的 period、revenue（营业收入，数字）、cost（成本，数字）、target（目标收入，数字）进行精确计算。\n' +
        '计算规则：profit = revenue - cost；profitMargin = profit / revenue * 100（百分比数值，保留两位小数）；achievedTarget = revenue >= target。\n' +
        '只输出一个 JSON 对象：{"profit": 数字, "profitMargin": 数字, "achievedTarget": 布尔, "summary": "中文分析摘要"}。不要编造任何数字。',
    });
    const briefingAgentName = `${prefix} 决策简报 Agent`;
    await createAndPublishAgentViaUi(page, {
      id: `${prefix}-briefing`,
      name: briefingAgentName,
      prompt:
        '你是经营决策简报专家。根据输入的分析结果，只输出一个 JSON 对象：' +
        '{"briefing": "中文经营决策简报，必须包含利润数字、利润率百分比与目标达成结论", "decision": "expand 或 maintain 或 adjust", "highlights": "关键经营亮点，用分号分隔"}。\n' +
        '决策规则：achievedTarget 为 true 且 profitMargin >= 30 时 decision="expand"；achievedTarget 为 false 时 decision="adjust"；其余为 "maintain"。',
    });

    const workflowName = `${prefix} 经营数据分析与决策简报流程`;
    const workflowId = await openBlankWorkflowViaUi(page, workflowName);

    await selectNode(page, 'nd_start');
    await setSchemaFieldsViaUi(
      page,
      'start-inputs-schema',
      [
        { label: 'period', example: '2026年Q4', required: true },
        { label: 'revenue', type: 'number', example: '1000000', required: true },
        { label: 'cost', type: 'number', example: '650000', required: true },
        { label: 'target', type: 'number', example: '900000', required: true },
      ],
      { supportExample: true },
    );

    const analystNodeId = await addNodeViaPalette(page, 'agent', '经营分析 Agent');
    const briefingNodeId = await addNodeViaPalette(page, 'agent', '决策简报 Agent');
    await autoLayoutCanvas(page);

    await configureAgentNodeViaUi(page, analystNodeId, {
      agentName: analystAgentName,
      instruction:
        '期间：{{start.period}}\n营业收入：{{start.revenue}}\n成本：{{start.cost}}\n目标收入：{{start.target}}\n请按规则计算并输出约定的 JSON。',
      outputs: [
        { label: 'profit', type: 'number' },
        { label: 'profitMargin', type: 'number' },
        { label: 'achievedTarget', type: 'boolean' },
        { label: 'summary', type: 'string' },
      ],
    });
    await configureAgentNodeViaUi(page, briefingNodeId, {
      agentName: briefingAgentName,
      instruction:
        `期间：{{start.period}}\n` +
        `分析结果：profit={{${analystNodeId}.output.profit}}，` +
        `profitMargin={{${analystNodeId}.output.profitMargin}}，` +
        `achievedTarget={{${analystNodeId}.output.achievedTarget}}，` +
        `摘要：{{${analystNodeId}.output.summary}}\n请输出约定的 JSON。`,
      outputs: [
        { label: 'briefing', type: 'string' },
        { label: 'decision', type: 'string' },
        { label: 'highlights', type: 'string' },
      ],
    });

    await connectNodesViaUi(page, 'nd_start', '经营分析 Agent');
    await connectNodesViaUi(page, analystNodeId, '决策简报 Agent');
    await connectNodesViaUi(page, briefingNodeId, '结果交付');

    await configureEndOutputsViaUi(page, [
      { key: 'profit', token: `${analystNodeId}.output.profit` },
      { key: 'profitMargin', token: `${analystNodeId}.output.profitMargin` },
      { key: 'achievedTarget', token: `${analystNodeId}.output.achievedTarget` },
      { key: 'decision', token: `${briefingNodeId}.output.decision` },
      { key: 'briefing', token: `${briefingNodeId}.output.briefing` },
      { key: 'highlights', token: `${briefingNodeId}.output.highlights` },
    ]);

    await saveWorkflowViaUi(page);

    const draftTest = await runStudioDraftTestViaUi(page, {
      period: '2026年Q4',
      revenue: '1000000',
      cost: '650000',
      target: '900000',
    });
    expect(draftTest.run.status).toBe('completed');
    const draftOutput = draftTest.run.outputJson as Record<string, unknown>;
    expect(Number(draftOutput.profit)).toBe(350000);
    expect(Number(draftOutput.profitMargin)).toBeCloseTo(35, 1);
    expect(draftOutput.achievedTarget).toBe(true);
    expect(draftOutput.decision).toBe('expand');
    expect(String(draftOutput.briefing)).toMatch(/350,?000/);
    expect(String(draftOutput.briefing)).toMatch(/35(\.0+)?\s*%/);
    expect(String(draftOutput.highlights).length).toBeGreaterThan(3);

    await publishWorkflowViaUi(page);

    const app = await createAndPublishAppViaUi(page, {
      name: `${prefix} 经营决策简报应用`,
      mainAgentName,
      mainAgentPrompt:
        '当用户提供经营数据并要求分析或生成决策简报时，必须调用工作流工具 start_business_brief，并传入 period、revenue、cost、target 四个参数（revenue/cost/target 为数字）；不要自行计算。',
      workflowId,
      workflowName,
      toolAlias: 'start_business_brief',
      toolDescription:
        '发起经营数据分析与决策简报流程，必填参数 period（周期，如 2026年Q4）、revenue（营业收入数字）、cost（成本数字）、target（目标收入数字）',
    });

    const run = await triggerAppViaPortalAndWaitRun(
      page,
      String(app.id),
      '请分析 2026年Q4 经营数据并生成决策简报：营业收入 1000000 元，成本 650000 元，目标收入 900000 元。',
    );
    const output = run.outputJson as Record<string, unknown>;
    expect(Number(output.profit)).toBe(350000);
    expect(Number(output.profitMargin)).toBeCloseTo(35, 1);
    expect(output.achievedTarget).toBe(true);
    expect(output.decision).toBe('expand');
    expect(String(output.briefing)).toMatch(/350,?000/);

    const chatText = await page.locator('body').innerText();
    expect(chatText).toMatch(/350,?000/);

    await assertReplayPage(page, String(run.id), {
      expectedTexts: ['经营分析 Agent', '决策简报 Agent'],
    });
  });
});
