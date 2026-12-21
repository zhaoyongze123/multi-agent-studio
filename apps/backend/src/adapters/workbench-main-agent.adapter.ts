import { Injectable } from '@nestjs/common';
import type {
  MainAgentAdapter,
  MainAgentStreamEvent,
  MainAgentToolExecutor,
  MainAgentTurnRequest,
  MainAgentTurnResult,
} from '@studio/agent-protocol';
import {
  isUuidV4,
  parseWorkbenchUsage,
  toDeterministicUuidV4,
  WorkbenchPlatformClient,
} from './workbench-platform.client.js';

const MAX_MESSAGE_LENGTH = 10000;

/**
 * Workbench 平台主 Agent 官方适配器（ADR 0007）。
 *
 * 依据 2026-12-21 Workbench 平台契约核查：
 * - 外部调用走入口 A (`/basilcraw/api/application/v1/agents/:agentCode/chat`)，历史由平台按 `conversationId` 托管；
 * - 外部 Workflow 工具通过静态 OpenAPI Action 契约发布 + 网关回调触发；
 * - 不支持异步 202 回调唤醒原 Run，因此按 Studio `conversationId` 串行排队，等待前一轮 Run 终态后再以新 `requestId` 发起汇总消息。
 */
@Injectable()
export class WorkbenchMainAgentAdapter implements MainAgentAdapter {
  readonly source = 'workbench' as const;
  private readonly conversationQueue = new Map<string, Promise<unknown>>();

  constructor(private readonly platformClient: WorkbenchPlatformClient) {}

  async runTurn(
    request: MainAgentTurnRequest,
    _toolExecutor: MainAgentToolExecutor,
    onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
    signal?: AbortSignal,
  ): Promise<MainAgentTurnResult> {
    const queueKey = request.conversationId;
    const previous = this.conversationQueue.get(queueKey) ?? Promise.resolve();

    const task = previous
      .catch(() => undefined)
      .then(() => this.executeSerializedTurn(request, onEvent, signal));

    this.conversationQueue.set(queueKey, task);
    try {
      return await task;
    } finally {
      if (this.conversationQueue.get(queueKey) === task) {
        this.conversationQueue.delete(queueKey);
      }
    }
  }

  private async executeSerializedTurn(
    request: MainAgentTurnRequest,
    onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
    signal?: AbortSignal,
  ): Promise<MainAgentTurnResult> {
    if (signal?.aborted) {
      throw new Error('Workbench Main Agent turn aborted');
    }

    const message = this.buildTurnMessage(request);
    const requestId = toDeterministicUuidV4(
      `studio:main:${request.conversationId}:${request.idempotencyKey}`,
    );
    const existingConversationId = isUuidV4(request.sessionCode)
      ? request.sessionCode.trim()
      : undefined;

    const accepted = await this.platformClient.chat(
      request.agentRef,
      {
        message,
        requestId,
        ...(existingConversationId ? { conversationId: existingConversationId } : {}),
      },
      signal,
    );

    await onEvent?.({
      type: 'session',
      sessionCode: accepted.conversationId,
    });

    const { result, interactionRequired } = await this.platformClient.streamAndCalibrate({
      accepted,
      signal,
      onDelta: async (delta) => {
        await onEvent?.({ type: 'text_delta', text: delta });
      },
    });

    if (result.status === 'failed' || result.status === 'cancelled') {
      const msg =
        result.status === 'cancelled'
          ? 'Workbench 主 Agent 本轮执行已取消'
          : `Workbench 主 Agent 执行失败（runId=${result.runId}）`;
      await onEvent?.({ type: 'error', message: msg });
      throw new Error(msg);
    }

    const usage = parseWorkbenchUsage(result.runUsage, result.modelName);

    if (result.status === 'waiting_human' || (interactionRequired && result.status !== 'completed')) {
      const notice =
        result.answer?.trim() ||
        `当前任务需要人工确认（runId=${result.runId}），请在 Workbench 平台内完成交互或补充指令。`;
      await onEvent?.({ type: 'done', finalText: notice });
      return {
        sessionCode: result.conversationId,
        finalText: notice,
        triggeredRunIds: [],
        toolCalls: [],
        interactionRequired: true,
        ...(usage ? { usage } : {}),
      };
    }

    if (result.status !== 'completed') {
      const msg = `Workbench 主 Agent 结束于非预期状态 "${result.status}"`;
      await onEvent?.({ type: 'error', message: msg });
      throw new Error(msg);
    }

    const finalText = result.answer?.trim() || '已为您处理完毕。';
    await onEvent?.({ type: 'done', finalText });

    return {
      sessionCode: result.conversationId,
      finalText,
      triggeredRunIds: [],
      toolCalls: [],
      ...(usage ? { usage } : {}),
    };
  }

  private buildTurnMessage(request: MainAgentTurnRequest): string {
    if (request.trigger === 'workflow_wakeup' && request.wakeupContext) {
      const digest = request.runDigests.find(
        (d) => d.runId === request.wakeupContext?.runId,
      );
      const parts: string[] = [
        `[后台工作流状态回告]`,
        `runId: ${request.wakeupContext.runId}`,
        `event: ${request.wakeupContext.eventType}`,
      ];
      if (digest) {
        parts.push(`工作流: ${digest.workflowName}（状态: ${digest.status}）`);
        if (digest.summaryText) {
          parts.push(`摘要: ${digest.summaryText}`);
        }
        if (digest.keyOutputs && Object.keys(digest.keyOutputs).length > 0) {
          parts.push(`关键输出: ${JSON.stringify(digest.keyOutputs)}`);
        }
        if (digest.artifactNames.length > 0) {
          parts.push(`交付产物: ${digest.artifactNames.join(', ')}`);
        }
        if (digest.pendingHumanTasks.length > 0) {
          parts.push(`待处理人工任务: ${JSON.stringify(digest.pendingHumanTasks)}`);
        }
      }
      parts.push('请结合上述后台工作流最新进展，向用户生成清晰、简洁的中文汇总说明。');
      return this.truncateMessage(parts.join('\n'));
    }

    const latestUser = [...request.history]
      .reverse()
      .find((m) => m.role === 'user' && m.content.trim().length > 0);
    const baseText = latestUser?.content.trim() || '请继续处理当前会话任务。';
    // 附件仅传资源引用（名称/MIME/大小/ID），不把完整 Base64 塞进模型上下文
    const attachments = request.attachments ?? [];
    const attachmentBlock =
      attachments.length > 0
        ? `\n\n[用户上传附件] ${attachments
            .map((a) => `${a.name}（id=${a.id}，${a.mimeType}，${a.sizeBytes} 字节）`)
            .join('；')}`
        : '';

    // 引用上下文以文本块注入 Workbench 主 Agent 输入（平台入口只接受 message 字符串）
    const references = request.references ?? [];
    const referenceBlock =
      references.length > 0
        ? `\n\n[用户本条消息引用的内容]\n${references
            .map((ref, index) => {
              const meta = [
                `kind=${ref.kind}`,
                `sourceId=${ref.sourceId}`,
                ...(ref.runId ? [`runId=${ref.runId}`] : []),
                ...(ref.version !== undefined ? [`version=v${ref.version}`] : []),
                ...(ref.locator ? [`locator=${JSON.stringify(ref.locator)}`] : []),
              ].join(', ');
              const excerpt = ref.excerpt ? `\n摘录：${ref.excerpt}` : '';
              return `${index + 1}. 「${ref.label ?? ref.sourceId}」（${meta}）${excerpt}`;
            })
            .join('\n')}`
        : '';
    const intentBlock =
      request.intent === 'execute' ? '\n\n[用户操作意图] execute（明确要求重新执行）' : '';

    const activeDigests = request.runDigests.filter(
      (d) =>
        d.status === 'running' ||
        d.status === 'pending' ||
        d.status === 'waiting_human' ||
        d.pendingHumanTasks.length > 0,
    );

    if (activeDigests.length === 0) {
      return this.truncateMessage(`${baseText}${attachmentBlock}${referenceBlock}${intentBlock}`);
    }

    const briefContext = activeDigests
      .slice(0, 3)
      .map((d) => `${d.workflowName}(${d.runId}): ${d.status}`)
      .join('；');

    return this.truncateMessage(
      `${baseText}${attachmentBlock}${referenceBlock}${intentBlock}\n\n[当前关联工作流] ${briefContext}`,
    );
  }

  private truncateMessage(text: string): string {
    if (text.length <= MAX_MESSAGE_LENGTH) return text;
    const suffix = '\n...(内容过长已截断)';
    return `${text.slice(0, MAX_MESSAGE_LENGTH - suffix.length)}${suffix}`;
  }
}
