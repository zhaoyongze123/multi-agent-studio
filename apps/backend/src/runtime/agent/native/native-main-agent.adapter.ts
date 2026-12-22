import { Injectable } from '@nestjs/common';
import {
  assistant,
  Runner,
  user,
  type AgentInputItem,
  type Model,
} from '@openai/agents-core';
import {
  isReadOnlyMessageIntent,
  type ConversationToolDefinition,
  type MainAgentAdapter,
  type MainAgentStreamEvent,
  type MainAgentToolExecutor,
  type MainAgentTurnRequest,
  type MainAgentTurnResult,
} from '@studio/agent-protocol';
import { NativeAgentFactory, type WrappedToolCallRecord } from './agent-factory.js';
import { createDeterministicMainAgentModel } from './deterministic-main-model.js';
import {
  classifyRuntimeError,
  extractUsageMetrics,
  pumpMainAgentStreamEvents,
} from './event-adapter.js';
import { NativeModelAdapter } from './model-adapter.js';

const FOLLOWUPS_MARKER = '<!--FOLLOWUPS:';

function extractTrailingFollowups(rawText: string): {
  content: string;
  followups?: string[];
} {
  const idx = rawText.lastIndexOf(FOLLOWUPS_MARKER);
  if (idx < 0) return { content: rawText };
  const afterMarker = rawText.slice(idx + FOLLOWUPS_MARKER.length);
  const closeIdx = afterMarker.indexOf('-->');
  if (closeIdx < 0) {
    return { content: rawText.slice(0, idx).trimEnd() };
  }
  const jsonPart = afterMarker.slice(0, closeIdx).trim();
  const tailAfterClose = afterMarker.slice(closeIdx + 3).trim();
  const content = (rawText.slice(0, idx) + (tailAfterClose ? `\n${tailAfterClose}` : '')).trimEnd();
  try {
    const parsed = JSON.parse(jsonPart);
    if (Array.isArray(parsed)) {
      const followups = parsed
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
        .slice(0, 3);
      return { content, followups };
    }
  } catch {
    // Strip malformed marker without failing
  }
  return { content };
}

function buildMainAgentInstructions(req: MainAgentTurnRequest): string {
  const workflowToolNames = req.tools
    .filter((t) => t.kind === 'workflow_start')
    .map((t) => `${t.name}（${t.workflowName ?? t.workflowId}）`)
    .join('、');

  const digestBlock =
    req.runDigests.length > 0
      ? `\n\n【当前会话最近的工作流运行摘要（L1 Run Digest，勿编造未出现的字段）】\n${JSON.stringify(
          req.runDigests,
          null,
          2,
        )}`
      : '\n\n【当前会话尚未启动过工作流运行】';

  const attachments = req.attachments ?? [];
  const attachmentBlock =
    attachments.length > 0
      ? `\n\n【用户随本条消息上传的附件（仅资源引用，不含完整二进制内容）】\n${attachments
          .map((a) => `- ${a.name}（id=${a.id}，${a.mimeType}，${a.sizeBytes} 字节）`)
          .join('\n')}\n如需理解附件文本内容，请调用 read_attachment 工具。`
      : '';

  const references = req.references ?? [];
  const referenceBlock =
    references.length > 0
      ? `\n\n【用户本条消息引用的内容（已由服务端校验来源）】\n${references
          .map((ref, index) => {
            const meta = [
              `kind=${ref.kind}`,
              `sourceId=${ref.sourceId}`,
              ...(ref.runId ? [`runId=${ref.runId}`] : []),
              ...(ref.version !== undefined ? [`version=v${ref.version}`] : []),
            ].join(', ');
            const excerpt = ref.excerpt ? `\n  摘录：${ref.excerpt}` : '';
            return `${index + 1}. 「${ref.label ?? ref.sourceId}」（${meta}）${excerpt}`;
          })
          .join('\n')}`
      : '';

  const intentBlock = isReadOnlyMessageIntent(req.intent)
    ? '\n\n【当前操作意图：只读分析】仅基于用户引用的内容和既有执行记录进行解释/总结/翻译/改写，禁止调用任何会改变业务状态的工具。'
    : '';

  return [
    req.systemInstruction,
    workflowToolNames ? `当前可调用的工作流工具：${workflowToolNames}。` : '',
    '遵循以下对话与编排规则：',
    '1. 普通问候与概念解释直接自然回答，不启动工作流。',
    '2. 启动工作流前确认必填参数；若缺失则先向用户追问。',
    '3. 当需要执行业务流程时调用对应工具；异步返回 accepted 后简明告知用户。',
    '4. 当不调用工具并直接输出最终中文回复（包括普通问候、能力介绍与业务问答）时，必须在回复最末尾单独追加一行 `<!--FOLLOWUPS:["追问1","追问2"]-->`（提供 2–3 条简短具体的下一步建议；严禁在正文中提及该标记）。',
    digestBlock,
    attachmentBlock,
    referenceBlock,
    intentBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

function selectActiveTools(req: MainAgentTurnRequest): ConversationToolDefinition[] {
  if (req.trigger === 'workflow_wakeup') {
    return req.tools.filter((t) => t.kind === 'workflow_read');
  }
  if (isReadOnlyMessageIntent(req.intent)) {
    return req.tools.filter(
      (t) => t.kind === 'workflow_read' || t.kind === 'attachment_read',
    );
  }
  return req.tools;
}

export interface NativeMainAgentRunOptions {
  modelOverride?: Model;
  modelNameOverride?: string;
}

@Injectable()
export class NativeMainAgentAdapter implements MainAgentAdapter {
  readonly source = 'native' as const;

  constructor(
    private readonly modelAdapter: NativeModelAdapter,
    private readonly agentFactory: NativeAgentFactory,
  ) {}

  async runTurn(
    request: MainAgentTurnRequest,
    toolExecutor: MainAgentToolExecutor,
    onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
    signal?: AbortSignal,
    options?: NativeMainAgentRunOptions,
  ): Promise<MainAgentTurnResult> {
    const useDeterministicModel =
      !options?.modelOverride &&
      (process.env.DISABLE_LLM_BUSINESS_AGENTS === 'true' ||
        (!request.resolvedModel?.apiKey && !process.env.DEEPSEEK_API_KEY?.trim()));

    const resolved = options?.modelOverride
      ? {
          model: options.modelOverride,
          modelName: options.modelNameOverride ?? 'custom-model',
          modelSettings: {},
        }
      : useDeterministicModel
        ? {
            model: createDeterministicMainAgentModel(request),
            modelName: 'deterministic-main-model',
            modelSettings: {},
          }
        : this.modelAdapter.resolveModel(
            request.resolvedModel
              ? {
                  modelId: request.resolvedModel.modelId,
                  baseUrl: request.resolvedModel.baseUrl,
                  apiKey: request.resolvedModel.apiKey,
                  ...(request.modelOptions?.temperature !== undefined
                    ? { temperature: request.modelOptions.temperature }
                    : {}),
                  ...(request.modelOptions?.maxTokens !== undefined
                    ? { maxTokens: request.modelOptions.maxTokens }
                    : {}),
                }
              : undefined,
          );

    const triggeredRunIds: string[] = [];
    const toolCalls: WrappedToolCallRecord[] = [];
    const activeTools = selectActiveTools(request);

    const sdkTools = this.agentFactory.wrapConversationTools(activeTools, toolExecutor, {
      signal,
      onToolRequested: async (callId, toolName, args) => {
        await onEvent?.({ type: 'tool_call_requested', callId, toolName, args });
      },
      onToolResolved: async (record) => {
        toolCalls.push(record);
        if (record.runId) {
          triggeredRunIds.push(record.runId);
        }
        await onEvent?.({
          type: 'tool_call_resolved',
          callId: record.callId,
          toolName: record.toolName,
          result: record.result,
          ...(record.runId ? { runId: record.runId } : {}),
        });
      },
    });

    const agent = this.agentFactory.createAgent({
      name: request.agentRef || 'main-agent',
      instructions: buildMainAgentInstructions(request),
      model: resolved.model,
      modelSettings: resolved.modelSettings,
      tools: sdkTools,
    });

    const imageAttachments = (request.attachments ?? []).filter((a) => Boolean(a.imageDataUrl));
    const nonSystemHistory = request.history.filter((msg) => msg.role !== 'system');
    let lastUserIdx = -1;
    for (let i = nonSystemHistory.length - 1; i >= 0; i -= 1) {
      if (nonSystemHistory[i]?.role === 'user') {
        lastUserIdx = i;
        break;
      }
    }

    const historyItems: AgentInputItem[] = nonSystemHistory.map((msg, idx) => {
      if (msg.role === 'assistant') {
        return assistant(msg.content);
      }
      if (idx === lastUserIdx && imageAttachments.length > 0) {
        return user([
          { type: 'input_text', text: msg.content },
          ...imageAttachments.map((att) => ({
            type: 'input_image' as const,
            image: att.imageDataUrl!,
          })),
        ]);
      }
      return user(msg.content);
    });

    if (request.trigger === 'workflow_wakeup' && request.wakeupContext) {
      historyItems.push(
        user(
          `系统通知：工作流运行 ${request.wakeupContext.runId} 已触发事件 ${request.wakeupContext.eventType}，请向用户简明汇报最新结果。`,
        ),
      );
    }

    const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });

    try {
      const stream = await runner.run(agent, historyItems, {
        stream: true,
        maxTurns: 8,
        ...(signal ? { signal } : {}),
      });

      const { visibleText, protocolDiagnostics } = await pumpMainAgentStreamEvents(
        stream,
        onEvent,
      );
      await stream.completed;

      const rawText =
        visibleText.trim() ||
        (typeof stream.finalOutput === 'string' ? stream.finalOutput.trim() : '');
      const { content: strippedText, followups } = extractTrailingFollowups(rawText);
      const finalText = strippedText.trim() || '已为您处理完毕。';
      const usage = extractUsageMetrics(stream.rawResponses, resolved.modelName);

      return {
        ...(request.sessionCode ? { sessionCode: request.sessionCode } : {}),
        finalText,
        triggeredRunIds,
        toolCalls,
        ...(followups !== undefined ? { followups } : {}),
        ...(usage ? { usage } : {}),
        ...(protocolDiagnostics ? { protocolDiagnostics } : {}),
      };
    } catch (error) {
      throw classifyRuntimeError(error, signal, 120_000, request.agentRef || 'main-agent');
    }
  }
}
