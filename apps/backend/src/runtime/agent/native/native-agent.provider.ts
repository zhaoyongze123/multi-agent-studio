import crypto from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { Runner, type Model } from '@openai/agents-core';
import { Ajv } from 'ajv';
import { eq } from 'drizzle-orm';
import type {
  AgentAdapter,
  AgentDescriptor,
  AgentInvocationRequest,
  AgentInvocationResult,
  AgentStreamEvent,
} from '@studio/agent-protocol';
import type { VariableDef } from '@studio/workflow-dsl';
import { AgentInvocationCancelledError } from '../../../adapters/a2a-agent.adapter.js';
import type { StudioDb } from '../../../db/client.js';
import { agentRegistry } from '../../../db/schema.js';
import { STUDIO_DB } from '../../../modules/studio.tokens.js';
import { NativeAgentFactory } from './agent-factory.js';
import {
  classifyRuntimeError,
  extractUsageMetrics,
  pumpAgentStreamEvents,
} from './event-adapter.js';
import { NativeModelAdapter } from './model-adapter.js';

function buildStructuredOutputPrompt(
  request: AgentInvocationRequest,
  agentDescription?: string,
): string {
  const schemaHint =
    request.outputSchema && request.outputSchema.length > 0
      ? `\n请严格只输出一个 JSON 对象，必须包含以下字段：${request.outputSchema.map((f) => `${f.key} (${f.type})`).join(', ')}。`
      : '';
  return [
    agentDescription || `你是智能体 ${request.agentId}，请准确完成任务。`,
    schemaHint,
  ]
    .filter(Boolean)
    .join('\n');
}

function parseJsonOutput(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback to raw text wrapper
  }
  return { result: trimmed };
}

function validateOutputSchema(
  ajv: Ajv,
  output: Record<string, unknown>,
  schemaDefs?: VariableDef[],
): void {
  if (!schemaDefs || schemaDefs.length === 0) return;
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];
  for (const field of schemaDefs) {
    properties[field.key] =
      field.jsonSchema && typeof field.jsonSchema === 'object'
        ? field.jsonSchema
        : { type: field.type === 'number' ? 'number' : field.type === 'boolean' ? 'boolean' : 'string' };
    if (field.required) required.push(field.key);
  }
  const validate = ajv.compile({
    type: 'object',
    properties,
    required,
    additionalProperties: true,
  });
  if (!validate(output)) {
    throw new Error(`Native agent output schema mismatch: ${ajv.errorsText(validate.errors)}`);
  }
}

export interface NativeInvokeOptions {
  modelOverride?: Model;
  modelNameOverride?: string;
}

@Injectable()
export class NativeAgentProvider implements AgentAdapter {
  readonly source = 'native' as const;
  private readonly ajv = new Ajv({ allErrors: true, strict: false });
  private readonly activeControllersByRun = new Map<string, Set<AbortController>>();

  constructor(
    private readonly modelAdapter: NativeModelAdapter,
    private readonly agentFactory: NativeAgentFactory,
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
  ) {}

  async cancelRunTasks(runId: string): Promise<void> {
    const controllers = this.activeControllersByRun.get(runId);
    if (!controllers || controllers.size === 0) return;
    for (const controller of controllers) {
      controller.abort(new AgentInvocationCancelledError(`Native run ${runId} cancelled locally`));
    }
  }

  async listAgents(): Promise<AgentDescriptor[]> {
    if (!this.db) return [];
    const rows = await this.db
      .select()
      .from(agentRegistry)
      .where(eq(agentRegistry.source, 'native'));
    return rows.map((row) => ({
      agentId: row.agentId,
      name: row.name,
      description: row.description,
      source: 'native',
      capabilities: Array.isArray(row.capabilities) ? (row.capabilities as string[]) : [],
      streaming: true,
    }));
  }

  async invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
    options?: NativeInvokeOptions,
  ): Promise<AgentInvocationResult> {
    const taskId = `native_task_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const contextId = request.sessionCode || `native_ctx_${request.runId}`;
    const runController = new AbortController();
    let set = this.activeControllersByRun.get(request.runId);
    if (!set) {
      set = new Set();
      this.activeControllersByRun.set(request.runId, set);
    }
    set.add(runController);

    const timeoutMs = Math.max(1_000, request.timeoutMs || 120_000);
    const signal = AbortSignal.any([runController.signal, AbortSignal.timeout(timeoutMs)]);

    try {
      await onEvent?.({ type: 'accepted', taskId, contextId });
      await onEvent?.({ type: 'status', state: 'working', message: 'Native SDK Agent running' });

      const resolved = options?.modelOverride
        ? {
            model: options.modelOverride,
            modelName: options.modelNameOverride ?? 'custom-model',
            modelSettings: {},
          }
        : this.modelAdapter.resolveModel();

      const agent = this.agentFactory.createAgent({
        name: request.agentId,
        instructions: buildStructuredOutputPrompt(request),
        model: resolved.model,
        modelSettings: resolved.modelSettings,
      });

      const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });
      const userPrompt = [
        request.instruction,
        Object.keys(request.inputs).length > 0
          ? `\n输入参数：\n${JSON.stringify(request.inputs, null, 2)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const stream = await runner.run(agent, userPrompt, {
        stream: true,
        maxTurns: 8,
        signal,
      });

      const { visibleText } = await pumpAgentStreamEvents(stream, onEvent);
      await stream.completed;

      const rawText =
        visibleText.trim() ||
        (typeof stream.finalOutput === 'string' ? stream.finalOutput.trim() : '');
      const output = parseJsonOutput(rawText);
      validateOutputSchema(this.ajv, output, request.outputSchema);

      const usage = extractUsageMetrics(stream.rawResponses, resolved.modelName);
      await onEvent?.({ type: 'status', state: 'completed' });

      return {
        taskId,
        contextId,
        output,
        rawText,
        artifacts: [],
        ...(usage ? { usage } : {}),
      };
    } catch (error) {
      await onEvent?.({
        type: 'status',
        state: 'failed',
        message: error instanceof Error ? error.message : String(error),
      });
      throw classifyRuntimeError(error, signal, timeoutMs, request.agentId);
    } finally {
      set.delete(runController);
      if (set.size === 0) {
        this.activeControllersByRun.delete(request.runId);
      }
    }
  }
}
