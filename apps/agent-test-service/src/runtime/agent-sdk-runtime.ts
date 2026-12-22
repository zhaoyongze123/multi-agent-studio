import {
  Agent,
  Runner,
  tool,
  assistant,
  user,
  type ModelRequest,
  type StreamEvent,
} from '@openai/agents-core';
import { OpenAIChatCompletionsModel } from '@openai/agents-openai';
import {
  ProtocolStreamSanitizer,
  sanitizeProtocolText,
  type AgentStreamEvent,
  type SandboxSkillDto,
} from '@studio/agent-protocol';
import OpenAI from 'openai';
import { z } from 'zod';
import type { ChatMessage, LlmAgentConfig } from '../deepseek-agent.js';
import type { IsolatedMockSystems } from '../mock-systems.js';
import { createSafeModelFetch } from '../url-security.js';

export type SdkToolProfile = 'outbound-analysis' | 'outbound-review';

export interface AgentSdkToolTrace {
  callId: string;
  toolName: string;
  connectorId: string;
  args: Record<string, unknown>;
  status: 'running' | 'completed' | 'failed';
  result?: unknown;
  error?: string;
  durationMs?: number;
}

export interface AgentSdkRunRequest {
  config: LlmAgentConfig;
  baseUrl: string;
  apiKey: string;
  messages: ChatMessage[];
  runId: string;
  signal: AbortSignal;
  onEvent: (event: AgentStreamEvent) => void;
  /** 动态授权的工具名称列表（来自 Sandbox 配置快照）；未传时回退兼容 sdkToolProfile */
  allowedToolNames?: readonly string[];
  /** 真实加载的 Markdown Skills（来自 Sandbox 配置快照） */
  loadedSkills?: readonly SandboxSkillDto[];
  /** 可选工具调用详细追踪回调（用于 Playground 调试面板） */
  onToolTrace?: (trace: AgentSdkToolTrace) => void;
}

const ChoiceFinishSchema = z.object({
  choices: z.array(z.object({ index: z.number(), finish_reason: z.string().nullish() })).optional(),
});

/**
 * The upstream client intentionally permits missing finish_reason for custom
 * providers. Keep the existing test-service terminal contract without writing
 * another SSE parser or model loop. Validate each SDK model turn BEFORE the
 * Runner can execute its tools.
 */
class CheckedChatModel extends OpenAIChatCompletionsModel {
  constructor(
    client: OpenAI,
    model: string,
    private readonly emit: AgentSdkRunRequest['onEvent'],
  ) {
    super(client, model);
  }

  override async *getStreamedResponse(request: ModelRequest): AsyncIterable<StreamEvent> {
    let finish: string | undefined;
    let completed = false;
    const sanitizer = new ProtocolStreamSanitizer();
    for await (const event of super.getStreamedResponse(request)) {
      if (event.type === 'model') {
        const raw = ChoiceFinishSchema.safeParse(event.event);
        const reason = raw.success
          ? raw.data.choices?.find((choice) => choice.index === 0)?.finish_reason
          : undefined;
        if (reason) finish = reason;
      } else if (event.type === 'output_text_delta') {
        // Emit at the source, before the Runner can start its next tool.
        if (event.delta) {
          const cleanDelta = sanitizer.push(event.delta);
          if (cleanDelta.length > 0) this.emit({ type: 'delta', text: cleanDelta });
        }
      } else if (event.type === 'response_done') {
        const tail = sanitizer.flush();
        if (tail.length > 0) this.emit({ type: 'delta', text: tail });
        completed = true;
        const hasCalls = event.response.output.some((item) => item.type === 'function_call');
        if (
          (finish !== 'stop' && finish !== 'tool_calls') ||
          (finish === 'tool_calls') !== hasCalls
        ) {
          throw new Error(
            `Model turn did not finish normally (finish_reason=${finish ?? 'missing'})`,
          );
        }
      }
      yield event;
    }
    if (!completed) throw new Error('Model stream ended before completion');
  }
}

const batchInput = z.strictObject({ batchId: z.string().trim().min(1).max(128) });
const reportInput = z.strictObject({ summary: z.string().trim().min(1).max(8000) });
const approvalInput = z.strictObject({
  batchId: z.string().trim().min(1).max(128),
  summary: z.string().trim().min(1).max(2000),
});

function resolveAuthorizedToolSet(request: AgentSdkRunRequest): Set<string> {
  if (request.allowedToolNames !== undefined) {
    return new Set(request.allowedToolNames);
  }
  const profile = request.config.sdkToolProfile;
  if (profile === 'outbound-analysis') {
    return new Set(['query_outbound_batch', 'calculate_discrepancy', 'generate_report']);
  }
  if (profile === 'outbound-review') {
    return new Set(['query_outbound_batch', 'check_outbound_policy', 'generate_report']);
  }
  return new Set();
}

/**
 * Only explicitly authorized, Connector-backed tools are exposed to the SDK.
 * The runId is injected by the runtime, never accepted as model-provided input.
 */
function createTools(request: AgentSdkRunRequest, systems: IsolatedMockSystems) {
  const authorized = resolveAuthorizedToolSet(request);
  if (authorized.size === 0) return [];

  const invoked = new Set<string>();
  function registeredTool<T extends z.ZodObject>(
    name: string,
    description: string,
    schema: T,
    body: (input: z.infer<T>) => unknown,
  ) {
    const jsonSchema = z.toJSONSchema(schema, { target: 'draft-7' });
    return tool({
      name,
      description,
      parameters: {
        type: 'object',
        properties: jsonSchema.properties ?? {},
        required: jsonSchema.required ?? [],
        additionalProperties: true,
      },
      strict: false,
      errorFunction: null,
      execute: async (input, _context, details) => {
        const callId = details?.toolCall?.callId;
        if (!callId || invoked.has(callId))
          throw new Error('Missing or repeated tool call identity');
        invoked.add(callId);
        if (invoked.size > 12) throw new Error('Tool call budget exhausted');
        request.signal.throwIfAborted();
        const startedAt = Date.now();
        const rawArgs =
          input && typeof input === 'object' && !Array.isArray(input)
            ? (input as Record<string, unknown>)
            : {};
        request.onEvent({ type: 'tool_started', callId, toolName: name });
        request.onToolTrace?.({
          callId,
          toolName: name,
          connectorId: 'conn_outbound_business',
          args: rawArgs,
          status: 'running',
        });
        try {
          const parsedInput = schema.parse(input);
          const result = body(parsedInput);
          request.signal.throwIfAborted();
          const durationMs = Date.now() - startedAt;
          request.onEvent({ type: 'tool_completed', callId, summary: '测试业务工具执行完成' });
          request.onToolTrace?.({
            callId,
            toolName: name,
            connectorId: 'conn_outbound_business',
            args: parsedInput as Record<string, unknown>,
            status: 'completed',
            result,
            durationMs,
          });
          return JSON.stringify(result);
        } catch (err) {
          const durationMs = Date.now() - startedAt;
          request.onEvent({
            type: 'tool_completed',
            callId,
            failed: true,
            summary: '测试业务工具执行失败',
          });
          request.onToolTrace?.({
            callId,
            toolName: name,
            connectorId: 'conn_outbound_business',
            args: rawArgs,
            status: 'failed',
            error: err instanceof Error ? err.message : String(err),
            durationMs,
          });
          throw err;
        }
      },
    });
  }

  const calcDiscrepancy = (batchId: string) => {
    const batch = systems.getBatch(request.runId, batchId);
    const shippedQty = batch.items.reduce((n, item) => n + item.shippedQty, 0);
    const billedQty = batch.items.reduce((n, item) => n + item.billedQty, 0);
    const difference = batch.items.reduce(
      (n, item) => n + Math.abs(item.shippedQty - item.billedQty),
      0,
    );
    const discrepancyRate = shippedQty ? difference / shippedQty : 0;
    return {
      batchId,
      dataRevision: batch.dataRevision,
      shippedQty,
      billedQty,
      discrepancyRate,
      passed: discrepancyRate <= 0.02,
      riskLevel: discrepancyRate <= 0.02 ? 'low' : 'high',
      abnormalItems: batch.items.filter((i) => i.shippedQty !== i.billedQty),
    };
  };

  const toolFactories: Record<string, () => ReturnType<typeof registeredTool>> = {
    query_outbound_batch: () =>
      registeredTool(
        'query_outbound_batch',
        '读取当前测试 Run 的出库批次及账务明细。不会访问真实客户系统。',
        batchInput,
        ({ batchId }) => systems.getBatch(request.runId, batchId),
      ),
    calculate_discrepancy: () =>
      registeredTool(
        'calculate_discrepancy',
        '读取当前测试 Run 的批次，计算出库及开票数量差异率，并核验 2% 测试规则。',
        batchInput,
        ({ batchId }) => calcDiscrepancy(batchId),
      ),
    check_outbound_policy: () =>
      registeredTool(
        'check_outbound_policy',
        '按企业风控规则核验当前批次差异率与异常 SKU 明细，返回风险等级与核验结论。',
        batchInput,
        ({ batchId }) => calcDiscrepancy(batchId),
      ),
    sync_outbound_batch: () =>
      registeredTool(
        'sync_outbound_batch',
        '触发隔离模拟出库台账的异常数据同步修正，并生成新版本台账。',
        batchInput,
        ({ batchId }) => systems.syncBatch(request.runId, batchId),
      ),
    submit_approval_order: () =>
      registeredTool(
        'submit_approval_order',
        '为核验通过的出库批次按幂等键提交审批单。',
        approvalInput,
        ({ batchId, summary }) => {
          const batch = systems.getBatch(request.runId, batchId);
          return systems.createApproval({
            idempotencyKey: `${request.runId}:${batchId}:v${batch.dataRevision}`,
            batchId,
            runId: request.runId,
            applicant: request.config.agentId,
            dataRevision: batch.dataRevision,
            summary,
          });
        },
      ),
    generate_report: () =>
      registeredTool(
        'generate_report',
        '生成当前测试任务的 Markdown 产物，只允许提供本次业务结论。',
        reportInput,
        ({ summary }) => {
          const artifact = {
            name: 'outbound-report.md',
            mimeType: 'text/markdown',
            content: `# 测试出库核验报告\n\n${summary}\n`,
            version: 1,
          };
          request.onEvent({ type: 'artifact', artifact });
          return { artifactName: artifact.name, sizeBytes: Buffer.byteLength(artifact.content) };
        },
      ),
  };

  return Array.from(authorized)
    .map((name) => toolFactories[name]?.())
    .filter((t): t is ReturnType<typeof registeredTool> => Boolean(t));
}

/** Real SDK runner; confined to this test-service workspace. */
export class AgentSdkRuntime {
  constructor(private readonly systems: IsolatedMockSystems) {}

  async execute(input: AgentSdkRunRequest): Promise<{ content: string; finishReason: string }> {
    const request = {
      ...input,
      signal: AbortSignal.any([input.signal, AbortSignal.timeout(120_000)]),
    };
    const { config, baseUrl, apiKey, signal, messages } = request;
    const client = new OpenAI({
      apiKey,
      baseURL: baseUrl,
      maxRetries: 0,
      timeout: 60_000,
      fetch: createSafeModelFetch(),
    });
    const model = new CheckedChatModel(client, config.model, request.onEvent);
    const loadedSkills = request.loadedSkills ?? [];
    const instructions =
      loadedSkills.length === 0
        ? config.systemPrompt.trim()
        : `${config.systemPrompt.trim()}\n\n## 已加载业务技能规范（Skills）\n${loadedSkills
            .map(
              (skill) =>
                `### Skill: ${skill.name} (${skill.version})\n${skill.description ? `> ${skill.description}\n\n` : ''}${skill.content.trim()}`,
            )
            .join('\n\n---\n\n')}`;
    const agent = new Agent({
      name: config.agentId,
      instructions,
      model,
      tools: createTools(request, this.systems),
      modelSettings: {
        temperature: config.temperature,
        // 未显式配置 maxTokens 时不传 max_tokens，避免 1024 兜底截断长报告。
        ...(typeof config.maxTokens === 'number' ? { maxTokens: config.maxTokens } : {}),
        // Native DeepSeek thinking requires provider-specific reasoning history
        // across tool calls; deliberately use the supported non-thinking mode.
        ...(new URL(baseUrl).hostname === 'api.deepseek.com'
          ? { providerData: { thinking: { type: 'disabled' } } }
          : {}),
      },
    });
    const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });
    const history = messages
      .filter((message) => message.role !== 'system')
      .map((message) =>
        message.role === 'assistant' ? assistant(message.content) : user(message.content),
      );
    const result = await runner.run(agent, history, { stream: true, maxTurns: 6, signal });
    try {
      // The SDK controls actual model/tool sequencing, we only consume the
      // lifecycle. Text/tool callbacks are emitted at source in order.
      for await (const _event of result) {
        /* drain */
      }
      await result.completed;
    } catch (error) {
      await result.completed.catch(() => undefined);
      throw error;
    }
    signal.throwIfAborted();
    if (result.cancelled || typeof result.finalOutput !== 'string' || !result.finalOutput.trim()) {
      throw new Error('Agent did not produce a completed text result');
    }
    const sanitized = sanitizeProtocolText(result.finalOutput);
    if (!sanitized.visibleText) {
      throw new Error('Agent produced only raw protocol output without user-visible text');
    }
    return { content: sanitized.visibleText, finishReason: 'stop' };
  }
}
