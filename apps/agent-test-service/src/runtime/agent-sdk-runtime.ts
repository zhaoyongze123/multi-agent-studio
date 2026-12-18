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
import type { AgentStreamEvent } from '@studio/agent-protocol';
import OpenAI from 'openai';
import { z } from 'zod';
import type { ChatMessage, LlmAgentConfig } from '../deepseek-agent.js';
import type { IsolatedMockSystems } from '../mock-systems.js';
import { createSafeModelFetch } from '../url-security.js';

export type SdkToolProfile = 'outbound-analysis' | 'outbound-review';

export interface AgentSdkRunRequest {
  config: LlmAgentConfig;
  baseUrl: string;
  apiKey: string;
  messages: ChatMessage[];
  runId: string;
  signal: AbortSignal;
  onEvent: (event: AgentStreamEvent) => void;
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
    for await (const event of super.getStreamedResponse(request)) {
      if (event.type === 'model') {
        const raw = ChoiceFinishSchema.safeParse(event.event);
        const reason = raw.success
          ? raw.data.choices?.find((choice) => choice.index === 0)?.finish_reason
          : undefined;
        if (reason) finish = reason;
      } else if (event.type === 'output_text_delta') {
        // Emit at the source, before the Runner can start its next tool.
        if (event.delta) this.emit({ type: 'delta', text: event.delta });
      } else if (event.type === 'response_done') {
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

/**
 * Only explicitly assigned, test-local tools are exposed to the SDK. The
 * runId is injected by the adapter, never accepted as model-provided input.
 */
function createTools(request: AgentSdkRunRequest, systems: IsolatedMockSystems) {
  const profile = request.config.sdkToolProfile;
  if (!profile) return [];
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
      // DeepSeek standard endpoint is not its strict-schema beta endpoint.
      // Zod remains the authoritative validation of model-produced arguments.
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
        request.onEvent({ type: 'tool_started', callId, toolName: name });
        try {
          const result = body(schema.parse(input));
          request.signal.throwIfAborted();
          request.onEvent({ type: 'tool_completed', callId, summary: '测试业务工具执行完成' });
          return JSON.stringify(result);
        } catch (err) {
          request.onEvent({
            type: 'tool_completed',
            callId,
            failed: true,
            summary: '测试业务工具执行失败',
          });
          throw err;
        }
      },
    });
  }

  const query = registeredTool(
    'query_outbound_batch',
    '读取当前测试 Run 的出库批次及账务明细。不会访问真实客户系统。',
    batchInput,
    ({ batchId }) => systems.getBatch(request.runId, batchId),
  );
  const calculate = registeredTool(
    profile === 'outbound-review' ? 'check_outbound_policy' : 'calculate_discrepancy',
    '读取当前测试 Run 的批次，计算出库及开票数量差异率，并核验 2% 测试规则。',
    batchInput,
    ({ batchId }) => {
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
      };
    },
  );
  const report = registeredTool(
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
  );
  return [query, calculate, report];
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
    const agent = new Agent({
      name: config.agentId,
      instructions: config.systemPrompt,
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
    return { content: result.finalOutput, finishReason: 'stop' };
  }
}
