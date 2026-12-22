import { Injectable, Optional } from '@nestjs/common';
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
import {
  NativeAgentRuntimeService,
  type NativeAgentRunStream,
} from './native-agent-runtime.service.js';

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

function buildMainAgentInstructions(
  req: MainAgentTurnRequest,
  systemInstruction = req.systemInstruction,
): string {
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
          .join('\n')}\n如需理解附件文本内容，请调用 read_attachment 工具；附件原始文件已同步写入工作区 inputs/ 目录，可使用文件系统与文档解析工具读取。`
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
    systemInstruction,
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
    @Optional() private readonly runtime?: NativeAgentRuntimeService,
  ) {}

  async runTurn(
    request: MainAgentTurnRequest,
    toolExecutor: MainAgentToolExecutor,
    onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
    signal?: AbortSignal,
    options?: NativeMainAgentRunOptions,
  ): Promise<MainAgentTurnResult> {
    const runtime = this.runtime;
    // 统一从注册表加载主 Agent 配置（与工作流节点 / Playground 同一份定义）
    const agentDef = runtime ? await runtime.resolveAgent(request.agentRef) : null;
    // 只读意图与流程唤醒不挂载 MCP 工具，避免绕过只读策略产生业务写入
    const allowMcpTools =
      Boolean(agentDef?.hasToolAccess) &&
      request.trigger === 'user_message' &&
      !isReadOnlyMessageIntent(request.intent);
    const effectiveAgent = agentDef
      ? allowMcpTools
        ? agentDef
        : { ...agentDef, connectorIds: [], allowedToolNames: [], hasToolAccess: false }
      : null;
    const workspaceDir =
      runtime && effectiveAgent
        ? runtime.resolveWorkspace('conversations', request.idempotencyKey)
        : undefined;

    const useDeterministicModel =
      !options?.modelOverride &&
      (process.env.DISABLE_LLM_BUSINESS_AGENTS === 'true' ||
        (!request.resolvedModel?.apiKey && !process.env.DEEPSEEK_API_KEY?.trim()));

    let resolved: Awaited<ReturnType<NativeModelAdapter['resolveModel']>>;
    if (options?.modelOverride) {
      resolved = {
        model: options.modelOverride,
        modelName: options.modelNameOverride ?? 'custom-model',
        baseUrl: '',
        modelSettings: {},
      };
    } else if (useDeterministicModel) {
      resolved = {
        model: createDeterministicMainAgentModel(request),
        modelName: 'deterministic-main-model',
        baseUrl: '',
        modelSettings: {},
      };
    } else if (request.resolvedModel) {
      // 对话入口始终以用户当前选择的模型为准
      resolved = this.modelAdapter.resolveModel({
        modelId: request.resolvedModel.modelId,
        baseUrl: request.resolvedModel.baseUrl,
        apiKey: request.resolvedModel.apiKey,
        ...(request.modelOptions?.temperature !== undefined
          ? { temperature: request.modelOptions.temperature }
          : {}),
        ...(request.modelOptions?.maxTokens !== undefined
          ? { maxTokens: request.modelOptions.maxTokens }
          : {}),
      });
    } else if (runtime && agentDef?.modelConfigId) {
      // 未显式传入对话模型（如流程唤醒汇总）时回退到 Agent 绑定的模型配置
      resolved = await runtime.resolveModel(agentDef.modelConfigId);
    } else {
      resolved = this.modelAdapter.resolveModel();
    }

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

    const baseInstructions =
      runtime && effectiveAgent && workspaceDir
        ? runtime.composeInstructions(effectiveAgent, {
            workspaceDir,
            extraInstructions: [request.systemInstruction],
          })
        : request.systemInstruction;
    const instructions = buildMainAgentInstructions(request, baseInstructions);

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

    try {
      let rawText = '';
      let usage: ReturnType<typeof extractUsageMetrics>;
      let protocolDiagnostics:
        | Awaited<ReturnType<typeof pumpMainAgentStreamEvents>>['protocolDiagnostics']
        | undefined;

      const finalizeRun = (
        runStream: NativeAgentRunStream,
        pumped: Awaited<ReturnType<typeof pumpMainAgentStreamEvents>>,
      ) => {
        rawText =
          pumped.visibleText.trim() ||
          (typeof runStream.finalOutput === 'string' ? runStream.finalOutput.trim() : '');
        usage = extractUsageMetrics(runStream.rawResponses, resolved.modelName);
        protocolDiagnostics = pumped.protocolDiagnostics;
      };

      if (runtime && effectiveAgent && workspaceDir) {
        await runtime.materializeWorkspaceInputs(
          workspaceDir,
          request.nativeContext?.workspaceInputs ?? [],
        );
        const result = await runtime.runAgent({
          agent: effectiveAgent,
          model: resolved,
          instructions,
          workspaceDir,
          input: historyItems,
          maxTurns: 8,
          signal,
          tools: sdkTools,
          context: {
            STUDIO_CONVERSATION_ID: request.conversationId,
            STUDIO_AGENT_ID: effectiveAgent.agentId,
            STUDIO_TURN_ID: request.idempotencyKey,
          },
          onToolStart: async (trace) => {
            // 工具开始即写入 parts，保证 running 状态与真实调用时序
            await onEvent?.({
              type: 'tool_call_requested',
              callId: trace.callId,
              toolName: trace.toolName,
              args: trace.args,
            });
          },
          onToolTrace: async (trace) => {
            // 将真实 MCP 工具调用轨迹写入对话消息 parts，便于前端展示执行过程
            await onEvent?.({
              type: 'tool_call_resolved',
              callId: trace.callId,
              toolName: trace.toolName,
              result:
                trace.status === 'completed'
                  ? {
                      connectorId: trace.connectorId,
                      content:
                        typeof trace.result === 'string' ? trace.result.slice(0, 2000) : '',
                    }
                  : { error: trace.error ?? '工具调用失败' },
            });
          },
          consume: async (runStream) => {
            const pumped = await pumpMainAgentStreamEvents(runStream, onEvent);
            await runStream.completed;
            return { runStream, pumped };
          },
        });
        finalizeRun(result.runStream, result.pumped);
      } else {
        const agent = this.agentFactory.createAgent({
          name: request.agentRef || 'main-agent',
          instructions,
          model: resolved.model,
          modelSettings: resolved.modelSettings,
          tools: sdkTools,
        });
        const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });
        const stream = await runner.run(agent, historyItems, {
          stream: true,
          maxTurns: 8,
          ...(signal ? { signal } : {}),
        });
        const pumped = await pumpMainAgentStreamEvents(stream, onEvent);
        await stream.completed;
        finalizeRun(stream, pumped);
      }

      const { content: strippedText, followups } = extractTrailingFollowups(rawText);
      const finalText = strippedText.trim() || '已为您处理完毕。';

      // 导出主 Agent 在工作区 outputs/ 真实生成的交付文件，交由会话服务登记为助手消息附件
      let outputs: MainAgentTurnResult['outputs'];
      if (runtime && workspaceDir) {
        const files = await runtime.listWorkspaceOutputs(workspaceDir);
        if (files.length > 0) {
          outputs = files.map((file) => {
            const isText =
              file.mimeType.startsWith('text/') || file.mimeType === 'application/json';
            return {
              name: file.name,
              mimeType: file.mimeType,
              sizeBytes: file.sizeBytes,
              ...(isText
                ? { contentText: Buffer.from(file.bytes).toString('utf8') }
                : { contentBase64: Buffer.from(file.bytes).toString('base64') }),
            };
          });
        }
      }

      return {
        ...(request.sessionCode ? { sessionCode: request.sessionCode } : {}),
        finalText,
        triggeredRunIds,
        toolCalls,
        ...(followups !== undefined ? { followups } : {}),
        ...(usage ? { usage } : {}),
        ...(protocolDiagnostics ? { protocolDiagnostics } : {}),
        ...(outputs && outputs.length > 0 ? { outputs } : {}),
      };
    } catch (error) {
      throw classifyRuntimeError(error, signal, 120_000, request.agentRef || 'main-agent');
    }
  }
}
