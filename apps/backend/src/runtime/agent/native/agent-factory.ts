import { Injectable } from '@nestjs/common';
import {
  Agent,
  tool,
  type InputGuardrail,
  type JsonSchemaDefinition,
  type MCPServer,
  type Model,
  type ModelSettings,
  type OutputGuardrail,
  type Tool,
} from '@openai/agents-core';
import { SandboxAgent, type Capability, type ManifestInput } from '@openai/agents-core/sandbox';
import type {
  ConversationToolDefinition,
  MainAgentToolExecutor,
} from '@studio/agent-protocol';

export interface CreateNativeAgentSpec {
  name: string;
  instructions: string;
  model: Model;
  modelSettings?: ModelSettings;
  tools?: Tool<unknown>[];
  capabilities?: Capability[];
  defaultManifest?: ManifestInput;
  mcpServers?: MCPServer[];
  inputGuardrails?: InputGuardrail[];
  outputGuardrails?: OutputGuardrail[];
}

export interface WrappedToolCallRecord {
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  runId?: string;
}

@Injectable()
export class NativeAgentFactory {
  createAgent(spec: CreateNativeAgentSpec): Agent<unknown, 'text'> {
    if (spec.capabilities || spec.defaultManifest) {
      return new SandboxAgent({
        name: spec.name,
        instructions: spec.instructions,
        model: spec.model,
        ...(spec.modelSettings ? { modelSettings: spec.modelSettings } : {}),
        ...(spec.tools ? { tools: spec.tools } : {}),
        ...(spec.capabilities ? { capabilities: spec.capabilities } : {}),
        ...(spec.defaultManifest ? { defaultManifest: spec.defaultManifest } : {}),
        ...(spec.mcpServers ? { mcpServers: spec.mcpServers } : {}),
        ...(spec.inputGuardrails ? { inputGuardrails: spec.inputGuardrails } : {}),
        ...(spec.outputGuardrails ? { outputGuardrails: spec.outputGuardrails } : {}),
      });
    }

    return new Agent({
      name: spec.name,
      instructions: spec.instructions,
      model: spec.model,
      ...(spec.modelSettings ? { modelSettings: spec.modelSettings } : {}),
      ...(spec.tools ? { tools: spec.tools } : {}),
      ...(spec.mcpServers ? { mcpServers: spec.mcpServers } : {}),
      ...(spec.inputGuardrails ? { inputGuardrails: spec.inputGuardrails } : {}),
      ...(spec.outputGuardrails ? { outputGuardrails: spec.outputGuardrails } : {}),
    });
  }

  wrapConversationTools(
    definitions: readonly ConversationToolDefinition[],
    executor: MainAgentToolExecutor,
    hooks?: {
      signal?: AbortSignal;
      onToolRequested?: (callId: string, toolName: string, args: Record<string, unknown>) => Promise<void> | void;
      onToolResolved?: (
        record: WrappedToolCallRecord,
      ) => Promise<void> | void;
    },
  ): Tool<unknown>[] {
    return definitions.map((def) => {
      const rawSchema = def.parametersSchema ?? {};
      const properties =
        rawSchema.properties && typeof rawSchema.properties === 'object'
          ? (rawSchema.properties as Record<string, JsonSchemaDefinition>)
          : {};
      const required = Array.isArray(rawSchema.required)
        ? rawSchema.required.filter((item): item is string => typeof item === 'string')
        : [];

      return tool({
        name: def.name,
        description: def.description,
        parameters: {
          type: 'object',
          properties,
          required,
          additionalProperties: true,
        },
        strict: false,
        errorFunction: null,
        execute: async (input, _context, details) => {
          hooks?.signal?.throwIfAborted();
          const callId = details?.toolCall?.callId ?? `call_${Date.now()}`;
          const args =
            input && typeof input === 'object' && !Array.isArray(input)
              ? (input as Record<string, unknown>)
              : {};

          await hooks?.onToolRequested?.(callId, def.name, args);
          const out = await executor.execute(callId, def.name, args);
          hooks?.signal?.throwIfAborted();

          const record: WrappedToolCallRecord = {
            callId,
            toolName: def.name,
            args,
            result: out.result,
            ...(out.runId ? { runId: out.runId } : {}),
          };
          await hooks?.onToolResolved?.(record);
          return JSON.stringify(out.result);
        },
      });
    });
  }
}
