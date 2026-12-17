import crypto from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Role, TaskState, type Part, type SendMessageRequest } from '@a2a-js/sdk';
import { ClientFactory, DefaultAgentCardResolver } from '@a2a-js/sdk/client';
import { Ajv } from 'ajv';
import type {
  AgentAdapter,
  AgentArtifactPayload,
  AgentDescriptor,
  AgentInvocationRequest,
  AgentInvocationResult,
  AgentStreamEvent,
} from '@studio/agent-protocol';
import type { VariableDef } from '@studio/workflow-dsl';

interface DiscoveredAgentEntry {
  agentId: string;
  name: string;
  description: string;
  cardUrl: string;
  baseUrl: string;
  model?: string;
  systemPrompt?: string;
}

@Injectable()
export class A2AAgentAdapter implements AgentAdapter {
  readonly source = 'a2a-test' as const;
  private readonly factory = new ClientFactory();
  private readonly cardResolver = new DefaultAgentCardResolver();
  private readonly ajv = new Ajv({ allErrors: true, strict: false });

  constructor(
    private readonly testServiceBaseUrl: string = process.env.A2A_TEST_SERVICE_URL ??
      'http://127.0.0.1:4100',
  ) {}

  async listAgents(): Promise<AgentDescriptor[]> {
    const res = await fetch(`${this.testServiceBaseUrl}/agents`);
    if (!res.ok) {
      throw new Error(`Failed to list A2A test agents: HTTP ${res.status}`);
    }
    const body = (await res.json()) as { agents: DiscoveredAgentEntry[] };
    const descriptors: AgentDescriptor[] = [];

    for (const entry of body.agents) {
      const card = await this.cardResolver.resolve(entry.cardUrl, '');
      descriptors.push({
        agentId: entry.agentId,
        name: card.name,
        description: card.description,
        source: 'a2a-test',
        capabilities: (card.skills ?? []).map((s) => s.name),
        streaming: Boolean(card.capabilities?.streaming),
        endpointUrl: entry.baseUrl,
        ...(entry.model ? { model: entry.model } : {}),
        ...(entry.systemPrompt ? { systemPrompt: entry.systemPrompt } : {}),
      });
    }
    return descriptors;
  }

  async registerLlmAgent(payload: Record<string, unknown>): Promise<{
    agentId: string;
    name: string;
    description: string;
    capabilities: string[];
    source: string;
    endpointUrl: string;
  }> {
    const res = await fetch(`${this.testServiceBaseUrl}/llm-agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${text}`);
    }
    const parsed = JSON.parse(text) as {
      agent: {
        agentId: string;
        name: string;
        description: string;
        capabilities: string[];
        source: string;
        endpointUrl: string;
      };
    };
    return parsed.agent;
  }

  async deleteLlmAgent(agentId: string): Promise<void> {
    const res = await fetch(
      `${this.testServiceBaseUrl}/llm-agents/${encodeURIComponent(agentId)}`,
      { method: 'DELETE' },
    );
    if (!res.ok && res.status !== 404) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status} ${text}`);
    }
  }

  async invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
  ): Promise<AgentInvocationResult> {
    const agentCardUrl = `${this.testServiceBaseUrl}/agents/${request.agentId}/.well-known/agent-card.json`;
    const client = await this.factory.createFromUrl(agentCardUrl, '');

    const parts: Part[] = [
      {
        content: { $case: 'text', value: request.instruction },
        filename: '',
        mediaType: 'text/plain',
        metadata: undefined,
      },
      {
        content: { $case: 'data', value: request.inputs },
        filename: '',
        mediaType: 'application/json',
        metadata: undefined,
      },
    ];

    const params: SendMessageRequest = {
      message: {
        messageId: crypto.randomUUID(),
        contextId: request.sessionCode,
        taskId: '',
        role: Role.ROLE_USER,
        parts,
        metadata: {
          idempotencyKey: request.idempotencyKey,
          runId: request.runId,
          nodeId: request.nodeId,
          attempt: request.attempt,
          artifacts: request.artifacts,
        },
        extensions: [],
        referenceTaskIds: [],
      },
      configuration: {
        acceptedOutputModes: ['application/json', 'text/plain'],
        taskPushNotificationConfig: undefined,
        historyLength: undefined,
        returnImmediately: false,
      },
      metadata: undefined,
      tenant: '',
    };

    let taskId = '';
    let contextId = request.sessionCode;
    let rawText = '';
    let structuredOutput: Record<string, unknown> | undefined;
    const artifacts: AgentArtifactPayload[] = [];

    const stream = client.sendMessageStream(params);
    for await (const chunk of stream) {
      const payload = chunk.payload;
      if (!payload) continue;

      if (payload.$case === 'task') {
        taskId = payload.value.id;
        contextId = payload.value.contextId || contextId;
      } else if (payload.$case === 'statusUpdate') {
        const update = payload.value;
        taskId = update.taskId || taskId;
        contextId = update.contextId || contextId;
        const state = update.status?.state;
        const msg = update.status?.message;

        if (msg) {
          for (const part of msg.parts ?? []) {
            if (part.content?.$case === 'text') {
              rawText += part.content.value;
              if (state === TaskState.TASK_STATE_WORKING) {
                await onEvent?.({ type: 'delta', text: part.content.value });
              }
            } else if (part.content?.$case === 'data' && part.content.value) {
              if (typeof part.content.value === 'object' && !Array.isArray(part.content.value)) {
                structuredOutput = part.content.value as Record<string, unknown>;
              }
            }
          }
        }

        if (state === TaskState.TASK_STATE_WORKING) {
          await onEvent?.({ type: 'status', state: 'working' });
        } else if (state === TaskState.TASK_STATE_COMPLETED) {
          await onEvent?.({ type: 'status', state: 'completed' });
        } else if (state === TaskState.TASK_STATE_FAILED) {
          await onEvent?.({ type: 'status', state: 'failed' });
          throw new Error(`A2A agent ${request.agentId} failed`);
        }
      } else if (payload.$case === 'artifactUpdate') {
        const art = payload.value.artifact;
        if (art) {
          const textContent = (art.parts ?? [])
            .map((p) => (p.content?.$case === 'text' ? p.content.value : ''))
            .join('');
          const version =
            typeof art.metadata?.version === 'number' ? art.metadata.version : request.attempt;
          const mimeType =
            typeof art.metadata?.mimeType === 'string' ? art.metadata.mimeType : 'text/markdown';
          const artifactPayload: AgentArtifactPayload = {
            name: art.name || `artifact-${request.nodeId}.md`,
            mimeType,
            content: textContent,
            version,
          };
          artifacts.push(artifactPayload);
          await onEvent?.({ type: 'artifact', artifact: artifactPayload });
        }
      } else if (payload.$case === 'message') {
        for (const part of payload.value.parts ?? []) {
          if (part.content?.$case === 'text') {
            rawText += part.content.value;
          } else if (
            part.content?.$case === 'data' &&
            part.content.value &&
            typeof part.content.value === 'object'
          ) {
            structuredOutput = part.content.value as Record<string, unknown>;
          }
        }
      }
    }

    const parsedOutput = structuredOutput ?? this.tryParseJson(rawText);
    if (request.outputSchema && request.outputSchema.length > 0) {
      this.validateOutputSchema(parsedOutput, request.outputSchema, request.agentId);
    }

    return {
      taskId: taskId || crypto.randomUUID(),
      contextId,
      output: parsedOutput,
      rawText,
      artifacts,
    };
  }

  private tryParseJson(text: string): Record<string, unknown> {
    const trimmed = text.trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(trimmed.slice(start, end + 1));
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
      throw new Error(`Agent ${agentId} output failed schema validation: ${msg}`);
    }
  }
}
