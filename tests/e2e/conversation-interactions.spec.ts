import { expect, test, type Page } from '@playwright/test';
import { chatAddAttachmentBtn, chatInput, chatSendBtn } from './helpers/chat';

const APP_CHAT_URL = '/apps/app_outbound_calc/chat';

interface ConversationApiMessage {
  id: string;
  role: string;
  content: string;
  intent?: string;
  runId?: string | null;
  metadata?: {
    kind?: string;
    status?: string;
    sourceRunId?: string;
    parts?: Array<{
      kind: string;
      id?: string;
      refType?: string;
      label?: string;
      runId?: string;
      nodeId?: string;
      artifactId?: string;
      version?: number;
      locator?: Record<string, unknown>;
    }>;
  };
  references?: Array<{
    kind: string;
    sourceId: string;
    excerpt?: string;
  }>;
  suggestedFollowups?: Array<{
    id: string;
    label: string;
    prompt: string;
    intent: string;
    references?: unknown[];
  }>;
}

interface ConversationApiResponse {
  conversation: { id: string };
  messages: ConversationApiMessage[];
}

async function openFreshConversation(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(APP_CHAT_URL);
  await page.getByTestId('new-conversation-btn').click();
  // 预热创建：点击「新建对话」即预建（或复用）唯一空会话并进入，SSE 提前连接
  await expect(page).toHaveURL(new RegExp(`${APP_CHAT_URL}/conv_`), { timeout: 10_000 });
  await expect(page.getByTestId('chat-welcome-screen')).toBeVisible({ timeout: 15_000 });
}

async function sendPlainText(page: Page, text: string): Promise<void> {
  await chatInput(page).fill(text);
  await chatSendBtn(page).click();
  await expect(page).toHaveURL(new RegExp(`${APP_CHAT_URL}/conv_`), { timeout: 15_000 });
}

/** 等待助手回复完成（操作栏出现代表流式结束）并返回最新消息节点 */
async function waitForAssistantReply(page: Page, expectedCount: number) {
  const assistantMessages = page.locator('[data-testid="main-agent-msg"]');
  await expect(assistantMessages).toHaveCount(expectedCount, { timeout: 40_000 });
  const latest = assistantMessages.last();
  await expect(latest.getByTestId('msg-action-quote')).toBeVisible({ timeout: 40_000 });
  return latest;
}

/** 从指定助手消息的可选正文区域动态提取若干中文片段（避免依赖模型固定话术） */
async function pickSelectableSnippets(page: Page, messageIndex: number): Promise<string[]> {
  const snippets = await page.evaluate((index) => {
    const roots = document.querySelectorAll('[data-message-id]');
    const root = roots[index];
    if (!root) throw new Error(`消息根节点不存在: ${index}`);
    const result: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const textNode = node as Text;
      const marker = textNode.parentElement?.closest('[data-aui-quote-selectable]');
      if (!marker || marker.getAttribute('data-aui-quote-selectable') === 'false') continue;
      const matches = textNode.data.match(/[\u4e00-\u9fff]{4,12}/g) ?? [];
      for (const match of matches) {
        if (!result.includes(match)) result.push(match);
        if (result.length >= 6) return result;
      }
    }
    return result;
  }, messageIndex);
  expect(snippets.length, '助手回复中应存在可引用的正文片段').toBeGreaterThanOrEqual(2);
  return snippets;
}

/** 在指定消息 DOM 根内选中包含目标文本的单个文本节点，并触发 selectionchange */
async function selectTextInMessage(
  page: Page,
  messageIndex: number,
  text: string,
): Promise<void> {
  await page.evaluate(
    ({ messageIndex, text }) => {
      const roots = document.querySelectorAll('[data-message-id]');
      const root = roots[messageIndex];
      if (!root) throw new Error(`消息根节点不存在: ${messageIndex}`);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const value = node.textContent ?? '';
        const idx = value.indexOf(text);
        if (idx < 0) continue;
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + text.length);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
        return;
      }
      throw new Error(`未在消息中找到文本: ${text}`);
    },
    { messageIndex, text },
  );
}

/** 跨消息选区：从第一条消息文本起点选到最后一条消息文本终点 */
async function selectAcrossMessages(page: Page): Promise<void> {
  await page.evaluate(() => {
    const roots = Array.from(document.querySelectorAll('[data-message-id]'));
    if (roots.length < 2) throw new Error('至少需要两条消息');
    const first = roots[0]!;
    const last = roots[roots.length - 1]!;
    const findText = (root: Element, fromEnd: boolean): Text | null => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let result: Text | null = null;
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node as Text;
        if (!text.data.trim()) continue;
        result = text;
        if (!fromEnd) return result;
      }
      return result;
    };
    const startNode = findText(first, false);
    const endNode = findText(last, true);
    if (!startNode || !endNode) throw new Error('消息中未找到文本节点');
    const range = document.createRange();
    range.setStart(startNode, 0);
    range.setEnd(endNode, endNode.data.length);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
}

async function fetchConversation(page: Page, convId: string): Promise<ConversationApiResponse> {
  return page.evaluate(async (id) => {
    const res = await fetch(`/api/conversations/${id}`);
    if (!res.ok) throw new Error(`加载会话失败 HTTP ${res.status}`);
    return (await res.json()) as ConversationApiResponse;
  }, convId);
}

test('划选工具栏、引用草稿与引用追问：引用进入 Composer、已发送持久化并可定位原消息', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openFreshConversation(page);
  await sendPlainText(page, '你好');
  await waitForAssistantReply(page, 1);
  const [snippetA, snippetB] = await pickSelectableSnippets(page, 1);

  const convId = page.url().split('/chat/')[1]!;
  const toolbar = page.getByTestId('selection-toolbar');
  const quotePreview = page.getByTestId('composer-quote-preview');
  const input = chatInput(page);

  // 用户消息不可被引用（不能引用自己），不出现工具栏
  await selectTextInMessage(page, 0, '你好');
  await page.waitForTimeout(250);
  await expect(toolbar).toHaveCount(0);

  // 跨消息选区不触发工具栏
  await selectAcrossMessages(page);
  await page.waitForTimeout(250);
  await expect(toolbar).toHaveCount(0);

  // 选中历史回答正文出现浮动工具栏；Escape 可关闭
  await selectTextInMessage(page, 1, snippetA);
  await expect(toolbar).toBeVisible();
  const toolbarBox = await toolbar.boundingBox();
  expect(toolbarBox).not.toBeNull();
  expect(toolbarBox!.x).toBeGreaterThanOrEqual(0);
  expect(toolbarBox!.x + toolbarBox!.width).toBeLessThanOrEqual(1440);
  await page.keyboard.press('Escape');
  await expect(toolbar).toHaveCount(0);

  // 键盘操作：聚焦引用按钮后按 Enter 完成引用；引用不自动发送、不改输入文本
  await selectTextInMessage(page, 1, snippetA);
  await expect(toolbar).toBeVisible();
  await page.getByTestId('selection-action-quote').focus();
  await page.keyboard.press('Enter');
  await expect(quotePreview).toBeVisible();
  await expect(quotePreview).toContainText(snippetA);
  await expect(input).toHaveValue('');
  await expect(page.getByTestId('sent-quote-block')).toHaveCount(0);

  // 用户继续输入问题：引用与正文独立保存
  await input.fill('请结合这条说明你的能力边界');
  await expect(quotePreview).toContainText(snippetA);
  await expect(input).toHaveValue('请结合这条说明你的能力边界');

  // 新引用替换原引用：已输入文字不丢失
  await selectTextInMessage(page, 1, snippetB);
  await expect(toolbar).toBeVisible();
  await page.getByTestId('selection-action-quote').click();
  await expect(quotePreview).toContainText(snippetB);
  await expect(quotePreview).not.toContainText(snippetA);
  await expect(input).toHaveValue('请结合这条说明你的能力边界');

  // 删除引用保留已输入问题
  await page.getByTestId('composer-quote-dismiss').click();
  await expect(quotePreview).toHaveCount(0);
  await expect(input).toHaveValue('请结合这条说明你的能力边界');

  // 引用追问：发送带引用的消息
  await selectTextInMessage(page, 1, snippetA);
  await expect(toolbar).toBeVisible();
  await page.getByTestId('selection-action-quote').click();
  await expect(quotePreview).toBeVisible();
  await input.fill('你好，请简单说明你的能力');
  await chatSendBtn(page).click();

  await waitForAssistantReply(page, 2);
  const sentQuote = page.getByTestId('sent-quote-block').first();
  await expect(sentQuote).toBeVisible();
  await expect(sentQuote).toContainText(snippetA);
  await expect(quotePreview).toHaveCount(0);

  // 服务端保存来源 ID、引用内容与用户问题
  const persisted = await fetchConversation(page, convId);
  const assistantGreeting = persisted.messages.find((m) => m.role === 'assistant');
  expect(assistantGreeting).toBeTruthy();
  const quotedUserMessage = persisted.messages.find(
    (m) => m.role === 'user' && m.content === '你好，请简单说明你的能力',
  );
  expect(quotedUserMessage).toBeTruthy();
  expect(quotedUserMessage!.references?.length).toBe(1);
  expect(quotedUserMessage!.references![0]!.kind).toBe('message');
  expect(quotedUserMessage!.references![0]!.sourceId).toBe(assistantGreeting!.id);
  expect(quotedUserMessage!.references![0]!.excerpt).toBe(snippetA);
  await expect(sentQuote).toHaveAttribute('data-quote-source-id', assistantGreeting!.id);

  // 刷新页面：已发送引用依然存在
  await page.reload();
  const reloadedQuote = page.getByTestId('sent-quote-block').first();
  await expect(reloadedQuote).toBeVisible({ timeout: 30_000 });
  await expect(reloadedQuote).toContainText(snippetA);

  // 点击已发送引用：定位正确的历史消息
  await page.evaluate(() => {
    const store = window as unknown as {
      __scrollSpy?: Array<{ id: string | null; behavior?: string }>;
    };
    store.__scrollSpy = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (
      this: Element,
      arg?: boolean | ScrollIntoViewOptions,
    ) {
      store.__scrollSpy!.push({
        id: this.getAttribute('data-message-id'),
        behavior: typeof arg === 'object' && arg ? arg.behavior : undefined,
      });
      return original.call(this, arg as never);
    };
  });
  await reloadedQuote.click();
  const scrollSpy = await page.evaluate(
    () =>
      (window as unknown as { __scrollSpy?: Array<{ id: string | null; behavior?: string }> })
        .__scrollSpy ?? [],
  );
  expect(
    scrollSpy.some((item) => item.id === assistantGreeting!.id && item.behavior === 'smooth'),
  ).toBe(true);

  // 原消息不可定位时给出明确反馈
  await page.evaluate((id) => {
    document.querySelector(`[data-message-id="${id}"]`)?.remove();
  }, assistantGreeting!.id);
  await reloadedQuote.click();
  await expect(page.getByText('原消息不在当前会话或尚未加载，无法定位')).toBeVisible();
});

test('划选工具栏收敛为单「引用追问」入口：引用并输入追问不触发业务流程', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openFreshConversation(page);
  await sendPlainText(page, '你好');
  await waitForAssistantReply(page, 1);
  const [snippet] = await pickSelectableSnippets(page, 1);
  const convId = page.url().split('/chat/')[1]!;

  const firstAssistantInitial = page.locator('[data-testid="main-agent-msg"]').first();
  await firstAssistantInitial.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await selectTextInMessage(page, 1, snippet);
  const toolbarInitial = page.getByTestId('selection-toolbar');
  await expect(toolbarInitial).toBeVisible();
  await expect(page.getByTestId('selection-action-quote')).toBeVisible();
  await expect(page.getByTestId('selection-action-explain')).toHaveCount(0);
  await expect(page.getByTestId('selection-action-summarize')).toHaveCount(0);
  await expect(page.getByTestId('selection-action-translate')).toHaveCount(0);
  await expect(page.getByTestId('selection-action-rewrite')).toHaveCount(0);
  await expect(page.getByTestId('selection-action-expand')).toHaveCount(0);

  await page.getByTestId('selection-action-quote').click();
  await expect(page.getByTestId('composer-quote-preview')).toBeVisible();
  await chatInput(page).fill('请解释这段内容');
  await chatSendBtn(page).click();
  await waitForAssistantReply(page, 2);
  await expect(page.locator('[data-testid^="agent-report-"]')).toHaveCount(0);

  // 服务端保存了引用摘录，且未创建 Run
  const persisted = await fetchConversation(page, convId);
  const assistantGreeting = persisted.messages.find((m) => m.role === 'assistant');
  expect(assistantGreeting).toBeTruthy();
  expect(persisted.messages.some((m) => m.runId)).toBe(false);
  const userMessage = persisted.messages.find(
    (m) => m.role === 'user' && m.content === '请解释这段内容',
  );
  expect(userMessage).toBeTruthy();
  expect(userMessage!.references?.[0]?.kind).toBe('message');
  expect(userMessage!.references?.[0]?.sourceId).toBe(assistantGreeting!.id);
  expect(userMessage!.references?.[0]?.excerpt).toBe(snippet);

  // 窄屏 + 暗黑模式下工具栏与引用预览不溢出
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByTestId('user-account-menu-trigger').click();
  await page.getByRole('button', { name: /切换深色模式/ }).click();
  const firstAssistant = page.locator('[data-testid="main-agent-msg"]').first();
  await firstAssistant.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await selectTextInMessage(page, 1, snippet);
  const toolbar = page.getByTestId('selection-toolbar');
  await expect(toolbar).toBeVisible();
  const narrowBox = await toolbar.boundingBox();
  expect(narrowBox).not.toBeNull();
  expect(narrowBox!.x).toBeGreaterThanOrEqual(0);
  expect(narrowBox!.x + narrowBox!.width).toBeLessThanOrEqual(1024);
  await page.getByTestId('selection-action-quote').click();
  await expect(page.getByTestId('composer-quote-preview')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test('整条消息引用、引用草稿恢复与会话切换隔离', async ({ page }) => {
  test.setTimeout(180_000);
  await openFreshConversation(page);
  await sendPlainText(page, '你好');
  await waitForAssistantReply(page, 1);
  const [snippet] = await pickSelectableSnippets(page, 1);
  const convAId = page.url().split('/chat/')[1]!;

  const quotePreview = page.getByTestId('composer-quote-preview');
  const input = chatInput(page);

  // 整条消息引用：通过 composer.setQuote 写入，不自动发送、不改输入文本
  await page
    .locator('[data-testid="main-agent-msg"]')
    .last()
    .getByTestId('msg-action-quote')
    .click();
  await expect(quotePreview).toBeVisible();
  await expect(quotePreview).toContainText(snippet);
  await expect(input).toHaveValue('');
  await expect(page.getByTestId('sent-quote-block')).toHaveCount(0);

  // 用户继续输入问题：引用与正文独立保存
  await input.fill('草稿保留测试');

  // 页面重载：恢复引用与已输入问题
  await page.reload();
  await expect(page.getByTestId('composer-quote-preview')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('composer-quote-preview')).toContainText(snippet);
  await expect(chatInput(page)).toHaveValue('草稿保留测试');

  // 切换会话：不串入其他会话的引用
  await page.getByTestId('new-conversation-btn').click();
  await expect(page).not.toHaveURL(new RegExp(`${convAId}$`), { timeout: 15_000 });
  await expect(chatInput(page)).toHaveValue('');
  await expect(page.getByTestId('composer-quote-preview')).toHaveCount(0);

  // 切回原会话：恢复原会话的引用与草稿
  await page.locator('aside').getByRole('button', { name: /你好/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`${convAId}$`));
  await expect(chatInput(page)).toHaveValue('草稿保留测试');
  await expect(page.getByTestId('composer-quote-preview')).toBeVisible();
  await expect(page.getByTestId('composer-quote-preview')).toContainText(snippet);

  // 发送失败：恢复原引用、问题及附件草稿
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    chatAddAttachmentBtn(page).click(),
  ]);
  await fileChooser.setFiles([
    {
      name: 'restore-draft.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# 恢复草稿\n附件内容', 'utf8'),
    },
  ]);
  await expect(page.locator('[data-testid^="composer-attachment-"], .aui-attachment-root').first()).toBeVisible();

  let abortOnce = true;
  await page.route('**/api/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST' && abortOnce) {
      abortOnce = false;
      await route.abort('failed');
      return;
    }
    await route.continue();
  });

  await chatSendBtn(page).click();
  await expect(chatInput(page)).toHaveValue('草稿保留测试', { timeout: 15_000 });
  await expect(page.getByTestId('composer-quote-preview')).toBeVisible();
  await expect(page.getByTestId('composer-quote-preview')).toContainText(snippet);
  await expect(page.locator('[data-testid^="composer-attachment-"], .aui-attachment-root').first()).toBeVisible();
  await expect(page.getByTestId('sent-quote-block')).toHaveCount(0);

  // 再次发送成功：引用随消息持久化
  await chatSendBtn(page).click();
  await waitForAssistantReply(page, 2);
  const sentQuote = page.getByTestId('sent-quote-block').first();
  await expect(sentQuote).toBeVisible();
  await expect(sentQuote).toContainText(snippet);
  await expect(page.getByTestId('composer-quote-preview')).toHaveCount(0);

  const persisted = await fetchConversation(page, convAId);
  const assistantGreeting = persisted.messages.find((m) => m.role === 'assistant');
  expect(assistantGreeting).toBeTruthy();
  const quotedUserMessage = persisted.messages.find(
    (m) => m.role === 'user' && m.content === '草稿保留测试',
  );
  expect(quotedUserMessage).toBeTruthy();
  expect(quotedUserMessage!.references?.[0]?.sourceId).toBe(assistantGreeting!.id);
  expect(quotedUserMessage!.references?.[0]?.excerpt).toContain(snippet);
  await page.unroute('**/api/conversations/*/messages');
});

test('证据溯源：来源引用真实可定位、文件定位、历史来源不跳最新 Run、无效来源真实状态', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openFreshConversation(page);
  await sendPlainText(page, '请核算出库批次 BATCH-2026-001，businessRule=差异率<=2%，并完成维护检查');
  const convId = page.url().split('/chat/')[1]!;

  // 等待异步结果汇报（最终回答）完成
  const firstWakeup = page.getByTestId('wakeup-summary-msg').first();
  await expect(firstWakeup).toBeVisible({ timeout: 90_000 });
  await expect(firstWakeup.getByTestId('msg-action-quote')).toBeVisible({ timeout: 60_000 });

  // 等待服务端基于真实执行结果生成的来源引用与异步推荐追问持久化
  await expect
    .poll(
      async () => {
        const detail = await fetchConversation(page, convId);
        const summary = detail.messages.find(
          (m) => m.role === 'assistant' && m.metadata?.kind === 'wakeup_summary',
        );
        return (summary?.metadata?.parts ?? []).filter((p) => p.kind === 'citation').length;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
  await expect
    .poll(
      async () => {
        const detail = await fetchConversation(page, convId);
        const summary = detail.messages.find(
          (m) => m.role === 'assistant' && m.metadata?.kind === 'wakeup_summary',
        );
        return summary?.suggestedFollowups?.length ?? 0;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0);

  const detail = await fetchConversation(page, convId);
  const summary = detail.messages.find(
    (m) => m.role === 'assistant' && m.metadata?.kind === 'wakeup_summary',
  )!;
  const runId = summary.runId ?? summary.metadata?.sourceRunId ?? '';
  expect(runId).toBeTruthy();
  const citationParts = (summary.metadata?.parts ?? []).filter((p) => p.kind === 'citation');
  const executionCitation = citationParts.find((p) => p.refType === 'execution');
  const artifactCitation = citationParts.find((p) => p.refType === 'artifact');
  expect(executionCitation).toBeTruthy();
  expect(artifactCitation).toBeTruthy();
  expect(executionCitation?.runId).toBe(runId);
  expect(artifactCitation?.runId).toBe(runId);
  expect(artifactCitation?.version).toBeGreaterThanOrEqual(1);
  expect(artifactCitation?.locator).toBeTruthy();
  // 模型输出未写 [n] 时，服务端验证过的来源仍应汇总展示
  const executionIndex = citationParts.findIndex((p) => p.id === executionCitation!.id) + 1;
  const artifactIndex = citationParts.findIndex((p) => p.id === artifactCitation!.id) + 1;

  // 推荐追问最多三条，且已完成运行后不生成执行类追问
  expect((summary.suggestedFollowups ?? []).length).toBeLessThanOrEqual(3);
  await expect(firstWakeup.getByTestId('suggested-followups')).toBeVisible({ timeout: 15_000 });
  const followupButtons = firstWakeup.locator(
    '[data-testid="suggested-followups"] [data-testid^="suggested-followup-"]',
  );
  expect(await followupButtons.count()).toBeGreaterThan(0);
  expect(await followupButtons.count()).toBeLessThanOrEqual(3);
  await expect(followupButtons.first()).toBeVisible();
  await expect(
    firstWakeup.locator('[data-testid="suggested-followups"] [data-intent="execute"]'),
  ).toHaveCount(0);

  // 展开来源汇总并验证执行/产物引用真实存在
  const sourceToggle = firstWakeup.getByTestId('source-citations-toggle');
  await expect(sourceToggle).toBeVisible();
  await sourceToggle.click();
  const executionChip = firstWakeup
    .getByTestId(`citation-execution-${executionCitation!.nodeId}`)
    .first();
  const artifactChip = firstWakeup
    .getByTestId(`citation-artifact-${artifactCitation!.artifactId}`)
    .first();
  await expect(executionChip).toBeVisible();
  await expect(artifactChip).toBeVisible();

  // 点击执行来源：打开正确 Run 与节点的执行记录
  await executionChip.click();
  const executionPopover = page.getByTestId(`citation-popover-${executionIndex}`);
  await expect(executionPopover).toBeVisible();
  await page.getByTestId(`citation-jump-${executionIndex}`).click();
  const workspace = page.getByTestId('execution-side-panel');
  await expect(workspace).toBeVisible();
  await expect(
    page.locator(`[data-testid^="workspace-tab-node:${runId}:${executionCitation!.nodeId}:"]`).first(),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('agent-inspector')).toBeVisible({ timeout: 15_000 });

  // 点击产物来源：弹出定位信息并打开正确文件与定位条
  await artifactChip.click();
  const artifactPopover = page.getByTestId(`citation-popover-${artifactIndex}`);
  await expect(artifactPopover).toBeVisible();
  await expect(page.getByTestId(`citation-locator-${artifactIndex}`)).toContainText('定位：');
  await artifactPopover.getByRole('button', { name: '预览文件' }).click();
  await expect(page.getByTestId(`workspace-tab-artifact:${artifactCitation!.artifactId}`)).toBeVisible(
    { timeout: 15_000 },
  );
  await expect(page.getByTestId(`artifact-card-${artifactCitation!.artifactId}`)).toBeVisible({
    timeout: 15_000,
  });
  const locatorBar = page.getByTestId('file-locator-bar');
  await expect(locatorBar).toBeVisible();
  await expect(locatorBar).toContainText('定位：');
  await expect(locatorBar).toContainText(/标题|Sheet|页|JSON|行/);

  // 若存在执行类推荐追问，验证必须经过确认：直接点击不发送，取消不发送，确认才携带 intent=execute & confirmed=true
  const executeFollowupButton = firstWakeup
    .locator('[data-testid="suggested-followups"] [data-intent="execute"]')
    .first();
  if ((await executeFollowupButton.count()) > 0) {
    const messagesBeforeExecute = (await fetchConversation(page, convId)).messages.length;
    await executeFollowupButton.click();
    const executeDialog = page.getByTestId('execute-followup-dialog');
    await expect(executeDialog).toBeVisible();
    expect((await fetchConversation(page, convId)).messages.length).toBe(messagesBeforeExecute);
    await page.getByTestId('cancel-execute-followup-btn').click();
    await expect(executeDialog).toHaveCount(0);
    expect((await fetchConversation(page, convId)).messages.length).toBe(messagesBeforeExecute);

    let capturedExecuteBody: Record<string, unknown> | null = null;
    await page.route('**/api/conversations/*/messages', async (route) => {
      if (route.request().method() === 'POST') {
        capturedExecuteBody = route.request().postDataJSON() as Record<string, unknown>;
        await route.abort('failed');
        return;
      }
      await route.continue();
    });
    await executeFollowupButton.click();
    await page.getByTestId('confirm-execute-followup-btn').click();
    await expect.poll(() => capturedExecuteBody !== null).toBe(true);
    expect(capturedExecuteBody?.intent).toBe('execute');
    expect(capturedExecuteBody?.confirmed).toBe(true);
    await page.unroute('**/api/conversations/*/messages');
  }

  // 启动第二个 Run 后点击第一条历史来源：必须定位到原 Run，而不是最新 Run
  const secondRunId = await page.evaluate(async (id) => {
    const res = await fetch(`/api/conversations/${id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: '请核算出库批次 BATCH-2026-002',
        input: { batchId: 'BATCH-2026-002', businessRule: '差异率 <= 2%' },
      }),
    });
    if (!res.ok) throw new Error(`启动第二个 Run 失败 HTTP ${res.status}`);
    const body = (await res.json()) as { run?: { runId?: string } | null };
    return body.run?.runId ?? '';
  }, convId);
  expect(secondRunId).toBeTruthy();
  expect(secondRunId).not.toBe(runId);
  await expect(page.locator(`[data-testid="assistant-workflow-msg-${secondRunId}"]`)).toBeVisible({
    timeout: 20_000,
  });
  await executionChip.click();
  await expect(executionPopover).toBeVisible();
  await page.getByTestId(`citation-jump-${executionIndex}`).click();
  await expect(
    page.locator(`[data-testid^="workspace-tab-node:${runId}:${executionCitation!.nodeId}:"]`).first(),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(`[data-testid^="workspace-tab-node:${secondRunId}:"]`)).toHaveCount(0);
  await page.evaluate(async (targetRunId) => {
    await fetch(`/api/runs/${targetRunId}/cancel`, { method: 'POST' });
  }, secondRunId);

  // 无效/不可访问来源：刷新后拦截快照请求返回 404，点击来源展示真实错误状态
  await page.route('**/api/runs/*/snapshot', async (route) => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Run not found' }),
    });
  });
  await page.reload();
  const reloadedWakeup = page.getByTestId('wakeup-summary-msg').first();
  await expect(reloadedWakeup).toBeVisible({ timeout: 30_000 });
  await reloadedWakeup.getByTestId('source-citations-toggle').click();
  const reloadedArtifactChip = reloadedWakeup
    .getByTestId(`citation-artifact-${artifactCitation!.artifactId}`)
    .first();
  await expect(reloadedArtifactChip).toBeVisible();
  await reloadedArtifactChip.click();
  await page
    .getByTestId(`citation-popover-${artifactIndex}`)
    .getByRole('button', { name: '预览文件' })
    .click();
  await expect(
    page.getByTestId('artifact-load-error-state').or(page.getByTestId('artifact-missing-state')),
  ).toBeVisible({ timeout: 15_000 });
  await page.unroute('**/api/runs/*/snapshot');
});

test('推荐追问：不阻塞回答、仅最新回答展示、最多三条、刷新恢复、只读直接发送且不产生工作流', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openFreshConversation(page);
  await sendPlainText(page, '你好');
  const firstReply = await waitForAssistantReply(page, 1);
  const firstFollowups = firstReply.getByTestId('suggested-followups');
  await expect(firstFollowups).toBeVisible({ timeout: 20_000 });
  const firstButtons = firstFollowups.locator('[data-testid^="suggested-followup-"]');
  const firstCount = await firstButtons.count();
  expect(firstCount).toBeGreaterThan(0);
  expect(firstCount).toBeLessThanOrEqual(3);
  await expect(firstFollowups.locator('[data-intent="execute"]')).toHaveCount(0);
  const firstLabels = await firstButtons.allInnerTexts();
  expect(firstLabels.every((label) => label.trim().length > 0)).toBe(true);

  const convId = page.url().split('/chat/')[1]!;
  const persistedBefore = await fetchConversation(page, convId);
  expect(persistedBefore.messages.some((m) => m.runId)).toBe(false);
  const firstAssistant = persistedBefore.messages.find((m) => m.role === 'assistant')!;
  expect(firstAssistant.suggestedFollowups?.length ?? 0).toBeGreaterThan(0);
  expect(firstAssistant.suggestedFollowups!.length).toBeLessThanOrEqual(3);

  // 刷新后推荐问题仍然能够恢复，且不重复请求/不产生额外工作流
  await page.reload();
  const reloadedFirst = page.locator('[data-testid="main-agent-msg"]').first();
  await expect(reloadedFirst.getByTestId('suggested-followups')).toBeVisible({ timeout: 30_000 });
  const persistedAfterReload = await fetchConversation(page, convId);
  expect(persistedAfterReload.messages.length).toBe(persistedBefore.messages.length);
  expect(
    persistedAfterReload.messages.find((m) => m.role === 'assistant')?.suggestedFollowups,
  ).toEqual(firstAssistant.suggestedFollowups);

  // 第二条回答完成后，推荐追问仅显示在最新有效回答下
  await sendPlainText(page, '请介绍一下你能做什么');
  const secondReply = await waitForAssistantReply(page, 2);
  const secondFollowups = secondReply.getByTestId('suggested-followups');
  await expect(secondFollowups).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid="suggested-followups"]')).toHaveCount(1);
  await expect(
    page.locator('[data-testid="main-agent-msg"]').first().getByTestId('suggested-followups'),
  ).toHaveCount(0);
  const secondButtons = secondFollowups.locator('[data-testid^="suggested-followup-"]');
  expect(await secondButtons.count()).toBeLessThanOrEqual(3);

  const beforeClick = await fetchConversation(page, convId);
  const latestAssistantBefore = [...beforeClick.messages]
    .reverse()
    .find((m) => m.role === 'assistant')!;
  const clickedFollowup = latestAssistantBefore.suggestedFollowups![0]!;
  await expect(secondButtons.first()).toContainText(clickedFollowup.label);
  await secondButtons.first().click();
  await expect(chatInput(page)).toHaveValue(clickedFollowup.prompt);
  await chatSendBtn(page).click();
  await waitForAssistantReply(page, 3);

  const persistedAfterClick = await fetchConversation(page, convId);
  expect(persistedAfterClick.messages.some((m) => m.runId)).toBe(false);
  const clickedUser = [...persistedAfterClick.messages]
    .reverse()
    .find((m) => m.role === 'user' && m.content === clickedFollowup.prompt);
  expect(clickedUser).toBeTruthy();
  expect(clickedUser!.intent).toBe(clickedFollowup.intent);
});

test('执行类推荐追问必须经过确认：点击不直接发送、取消不发送、确认后携带 intent=execute 与 confirmed=true 发送', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openFreshConversation(page);
  await sendPlainText(page, '你好');
  await waitForAssistantReply(page, 1);
  const convId = page.url().split('/chat/')[1]!;

  // 通过拦截 GET /api/conversations/:id 确定性注入一条 execute 类推荐追问
  await page.route(`**/api/conversations/${convId}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const json = (await response.json()) as {
      conversation: Record<string, unknown>;
      messages: Array<Record<string, unknown>>;
      attachments: unknown[];
    };
    const lastIdx = json.messages.findLastIndex((m) => m.role === 'assistant');
    if (lastIdx >= 0) {
      json.messages[lastIdx] = {
        ...json.messages[lastIdx],
        suggestedFollowups: [
          {
            id: 'exec_confirm_test',
            label: '重试当前流程',
            prompt: '请重新执行批次 BATCH-2026-001 核验流程。',
            intent: 'execute',
          },
        ],
      };
    }
    await route.fulfill({ response, json });
  });

  await page.reload();
  const executeBtn = page
    .locator('[data-testid="suggested-followups"] [data-intent="execute"]')
    .first();
  await expect(executeBtn).toBeVisible({ timeout: 15_000 });

  const messagesBefore = (await fetchConversation(page, convId)).messages.length;
  await executeBtn.click();
  const dialog = page.getByTestId('execute-followup-dialog');
  await expect(dialog).toBeVisible();
  expect((await fetchConversation(page, convId)).messages.length).toBe(messagesBefore);

  await page.getByTestId('cancel-execute-followup-btn').click();
  await expect(dialog).toHaveCount(0);
  expect((await fetchConversation(page, convId)).messages.length).toBe(messagesBefore);

  let capturedBody: Record<string, unknown> | null = null;
  await page.route(`**/api/conversations/${convId}/messages`, async (route) => {
    if (route.request().method() === 'POST') {
      capturedBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.abort('failed');
      return;
    }
    await route.continue();
  });

  await executeBtn.click();
  await expect(dialog).toBeVisible();
  await page.getByTestId('confirm-execute-followup-btn').click();
  await expect.poll(() => capturedBody !== null).toBe(true);
  expect(capturedBody?.intent).toBe('execute');
  expect(capturedBody?.confirmed).toBe(true);
  await page.unroute(`**/api/conversations/${convId}/messages`);
  await page.unroute(`**/api/conversations/${convId}`);
});

test('新对话预热：复用唯一空会话、图片附件输入框预览、发送后立即显示消息不空白', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(APP_CHAT_URL);

  // 进入新会话态即预热创建唯一空会话
  await expect(page).toHaveURL(new RegExp(`${APP_CHAT_URL}/conv_`), { timeout: 15_000 });
  const prewarmedUrl = page.url();

  // 重复点击「新建对话」复用同一个空会话，不产生多个空对话
  await page.getByTestId('new-conversation-btn').click();
  await page.waitForTimeout(800);
  expect(page.url()).toBe(prewarmedUrl);

  // 图片附件按官方 Attachment.type='image' 契约渲染输入框预览
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64',
  );
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    chatAddAttachmentBtn(page).click(),
  ]);
  await fileChooser.setFiles([{ name: 'preview.png', mimeType: 'image/png', buffer: png }]);
  await expect(page.locator('.aui-composer-root img[src^="blob:"]').first()).toBeVisible({
    timeout: 5_000,
  });

  // 发送后立即展示用户消息与助手占位（乐观消息 + 预热 SSE），不出现空白等待
  await chatInput(page).fill('这张图片里有什么？');
  await chatSendBtn(page).click();
  await expect(page.locator('[data-message-id]')).toHaveCount(2, { timeout: 2_000 });
  await expect(page.locator('[data-message-id]').first()).toContainText('这张图片里有什么？');

  // 等待回合完成，最终为后端真实消息且不残留乐观消息
  await waitForAssistantReply(page, 1);
  const ids = await page
    .locator('[data-message-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-message-id') ?? ''));
  expect(ids.every((id) => id.startsWith('msg_'))).toBe(true);
});
