import { Inject, Injectable, Optional } from '@nestjs/common';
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
import type { StudioDb } from '../db/client.js';
import { agentRegistry } from '../db/schema.js';
import { STUDIO_DB } from '../modules/studio.tokens.js';
import {
  AgentInvocationCancelledError,
  AgentInvocationTimeoutError,
} from './a2a-agent.adapter.js';
import {
  parseConfiguredWorkbenchCatalog,
  parseWorkbenchUsage,
  toDeterministicUuidV4,
  WorkbenchPlatformClient,
  type WorkbenchChatAttachmentDto,
} from './workbench-platform.client.js';

export class WorkbenchAgentInteractionRequiredError extends Error {
  readonly runId: string;
  readonly conversationId: string;

  constructor(agentCode: string, runId: string, conversationId: string) {
    super(
      `Workbench agent "${agentCode}" requires interactive human confirmation (runId=${runId}), which is not answerable via external API A.`,
    );
    this.name = 'WorkbenchAgentInteractionRequiredError';
    this.runId = runId;
    this.conversationId = conversationId;
  }
}

const MAX_CHAT_MESSAGE_LENGTH = 10000;
const MAX_ATTACHMENTS = 15;
const MAX_FILENAME_LENGTH = 255;
const MAX_URL_LENGTH = 8192;

@Injectable()
export class WorkbenchAgentAdapter implements AgentAdapter {
  readonly source = 'workbench' as const;
  private readonly ajv = new Ajv({ allErrors: true, strict: false });
  private readonly activeControllersByRun = new Map<string, Set<AbortController>>();

  constructor(
    private readonly platformClient: WorkbenchPlatformClient,
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
  ) {}

  async cancelRunTasks(runId: string): Promise<void> {
    const controllers = this.activeControllersByRun.get(runId);
    if (!controllers || controllers.size === 0) return;
    for (const controller of controllers) {
      controller.abort(new AgentInvocationCancelledError(`Workbench run ${runId} cancelled locally`));
    }
  }

  async listAgents(): Promise<AgentDescriptor[]> {
    const byCode = new Map<string, AgentDescriptor>();

    for (const entry of parseConfiguredWorkbenchCatalog()) {
      byCode.set(entry.agentCode, {
        agentId: entry.agentCode,
        name: entry.name,
        description: entry.description ?? `Workbench 授权 Agent (${entry.agentCode})`,
        source: 'workbench',
        capabilities: entry.capabilities ?? [],
        streaming: true,
        ...(entry.model ? { model: entry.model } : {}),
        ...(entry.tags ? { tags: entry.tags } : {}),
      });
    }

    if (this.db) {
      const rows = await this.db
        .select()
        .from(agentRegistry)
        .where(eq(agentRegistry.source, 'workbench'));
      for (const row of rows) {
        if (byCode.has(row.agentId)) continue;
        byCode.set(row.agentId, {
          agentId: row.agentId,
          name: row.name,
          description: row.description,
          source: 'workbench',
          capabilities: Array.isArray(row.capabilities)
            ? (row.capabilities as string[])
            : [],
          streaming: true,
          ...(row.endpointUrl ? { endpointUrl: row.endpointUrl } : {}),
        });
      }
    }

    return Array.from(byCode.values());
  }

  async invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
  ): Promise<AgentInvocationResult> {
    const controller = new AbortController();
    let runSet = this.activeControllersByRun.get(request.runId);
    if (!runSet) {
      runSet = new Set();
      this.activeControllersByRun.set(request.runId, runSet);
    }
    runSet.add(controller);

    let timedOut = false;
    const timeoutMs = Math.max(1000, request.timeoutMs || 120000);
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort(
        new AgentInvocationTimeoutError(
          `Workbench agent ${request.agentId} timed out after ${timeoutMs}ms`,
        ),
      );
    }, timeoutMs);

    try {
      const message = this.buildMessage(request);
      const attachments = this.extractHttpsAttachments(request);
      const requestId = toDeterministicUuidV4(
        `studio:agent:${request.idempotencyKey}:${request.runId}:${request.nodeId}:${request.attempt}`,
      );

      // Omit conversationId per node invocation so parallel workflow branches never collide with 409 busy.
      const accepted = await this.platformClient.chat(
        request.agentId,
        {
          message,
          requestId,
          ...(attachments.length > 0 ? { attachments } : {}),
        },
        controller.signal,
      );

      await onEvent?.({
        type: 'accepted',
        taskId: accepted.runId,
        contextId: accepted.conversationId,
      });
      await onEvent?.({ type: 'status', state: 'working' });

      const { result, interactionRequired } = await this.platformClient.streamAndCalibrate({
        accepted,
        signal: controller.signal,
        onDelta: async (delta) => {
          await onEvent?.({ type: 'delta', text: delta });
        },
      });

      if (result.status === 'cancelled') {
        throw new AgentInvocationCancelledError(
          `Workbench agent ${request.agentId} run ${result.runId} was cancelled`,
        );
      }

      if (result.status === 'waiting_human' || (interactionRequired && result.status !== 'completed')) {
        await onEvent?.({
          type: 'status',
          state: 'failed',
          message: 'Agent 请求人工交互确认，外部应用通道 A 无法直接作答',
        });
        throw new WorkbenchAgentInteractionRequiredError(
          request.agentId,
          result.runId,
          result.conversationId,
        );
      }

      if (result.status === 'failed') {
        await onEvent?.({ type: 'status', state: 'failed' });
        throw new Error(
          `Workbench agent ${request.agentId} failed (runId=${result.runId})`,
        );
      }

      if (result.status !== 'completed') {
        await onEvent?.({ type: 'status', state: 'failed' });
        throw new Error(
          `Workbench agent ${request.agentId} ended in unexpected status "${result.status}"`,
        );
      }

      const rawText = result.answer ?? '';
      const parsedOutput = this.tryParseJson(rawText);
      if (request.outputSchema && request.outputSchema.length > 0) {
        this.validateOutputSchema(parsedOutput, request.outputSchema, request.agentId);
      }

      const usage = parseWorkbenchUsage(result.runUsage, result.modelName);

      await onEvent?.({ type: 'status', state: 'completed' });

      return {
        taskId: result.runId,
        contextId: result.conversationId,
        output: parsedOutput,
        rawText,
        artifacts: [],
        ...(usage ? { usage } : {}),
      };
    } catch (err) {
      if (timedOut) {
        throw new AgentInvocationTimeoutError(
          `Workbench agent ${request.agentId} timed out after ${timeoutMs}ms`,
        );
      }
      if (controller.signal.aborted && controller.signal.reason instanceof Error) {
        throw controller.signal.reason;
      }
      throw err;
    } finally {
      clearTimeout(timeoutHandle);
      runSet.delete(controller);
      if (runSet.size === 0) {
        this.activeControllersByRun.delete(request.runId);
      }
    }
  }

  private buildMessage(request: AgentInvocationRequest): string {
    const sections: string[] = [];
    const instruction = request.instruction.trim() || '请完成当前工作流节点任务。';
    sections.push(instruction);

    if (request.inputs && Object.keys(request.inputs).length > 0) {
      sections.push(`\n[输入参数]\n${JSON.stringify(request.inputs, null, 2)}`);
    }

    if (request.outputSchema && request.outputSchema.length > 0) {
      const schemaSummary = request.outputSchema.map((def) => ({
        key: def.key,
        type: def.type === 'file_ref' || def.type === 'artifact_ref' ? 'string' : def.type,
        required: Boolean(def.required),
        ...(def.description ? { description: def.description } : {}),
      }));
      sections.push(
        `\n[结构化输出约束]\n请严格输出一个合法 JSON 对象（不要附加额外解释），包含以下字段：\n${JSON.stringify(schemaSummary, null, 2)}`,
      );
    }

    const full = sections.join('\n');
    if (full.length <= MAX_CHAT_MESSAGE_LENGTH) {
      return full;
    }
    const suffix = '\n...(输入上下文过长已截断)';
    return `${full.slice(0, MAX_CHAT_MESSAGE_LENGTH - suffix.length)}${suffix}`;
  }

  private extractHttpsAttachments(
    request: AgentInvocationRequest,
  ): WorkbenchChatAttachmentDto[] {
    const out: WorkbenchChatAttachmentDto[] = [];
    for (const art of request.artifacts ?? []) {
      if (out.length >= MAX_ATTACHMENTS) break;
      const candidate = art.content?.trim();
      const fileName = art.name?.trim();
      if (!candidate || !fileName || fileName.length > MAX_FILENAME_LENGTH) continue;
      if (
        candidate.length > MAX_URL_LENGTH ||
        !candidate.startsWith('https://') ||
        /\s|#/.test(candidate)
      ) {
        continue;
      }
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'https:') {
          out.push({ fileName, url: candidate });
        }
      } catch {
        // Ignore invalid URLs
      }
    }
    return out;
  }

  private tryParseJson(text: string): Record<string, unknown> {
    const trimmed = text.trim();
    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fencedMatch?.[1]?.trim() || trimmed;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Fallback below
      }
    }
    return { text: trimmed };
  }

  private validateOutputSchema(
    output: Record<string, unknown>,
    schemaDefs: VariableDef[],
    agentId: string,
  ): void {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const def of schemaDefs) {
      const jsonType =
        def.type === 'file_ref' || def.type === 'artifact_ref' ? 'string' : def.type;
      properties[def.key] = { type: jsonType };
      if (def.required) required.push(def.key);
    }

    const validate = this.ajv.compile({
      type: 'object',
      properties,
      required,
      additionalProperties: true,
    });

    if (!validate(output)) {
      const msg = this.ajv.errorsText(validate.errors);
      throw new Error(`Workbench agent ${agentId} output failed schema validation: ${msg}`);
    }
  }
}
