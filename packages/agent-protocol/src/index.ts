import type { VariableDef } from '@studio/workflow-dsl';

export interface AgentDescriptor {
  agentId: string;
  name: string;
  description: string;
  source: 'a2a-test' | 'workbench';
  capabilities: string[];
  streaming: boolean;
  endpointUrl?: string;
  model?: string;
  systemPrompt?: string;
}

export interface AgentArtifactPayload {
  name: string;
  mimeType: string;
  content: string;
  version?: number;
}

export interface AgentInvocationRequest {
  idempotencyKey: string;
  runId: string;
  nodeId: string;
  attempt: number;
  agentId: string;
  sessionCode: string;
  instruction: string;
  inputs: Record<string, unknown>;
  artifacts: AgentArtifactPayload[];
  outputSchema?: VariableDef[];
  timeoutMs: number;
}

export type AgentStreamEvent =
  | { type: 'accepted'; taskId: string; contextId: string }
  | { type: 'status'; state: 'working' | 'completed' | 'failed'; message?: string }
  | { type: 'delta'; text: string }
  | { type: 'tool_started'; callId: string; toolName: string }
  | { type: 'tool_completed'; callId: string; summary?: string; failed?: boolean }
  | { type: 'artifact'; artifact: AgentArtifactPayload };

export interface AgentInvocationResult {
  taskId: string;
  contextId: string;
  output: Record<string, unknown>;
  rawText: string;
  artifacts: AgentArtifactPayload[];
}

export interface AgentAdapter {
  readonly source: 'a2a-test' | 'workbench';
  listAgents(): Promise<AgentDescriptor[]>;
  invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
  ): Promise<AgentInvocationResult>;
}

export { parseSupervisorDecision, SupervisorDecisionSchema } from './supervisor-decision.js';
export type { SupervisorDecision } from './supervisor-decision.js';
export { AgentToolEventSchema, STUDIO_TOOL_EVENT_METADATA_KEY } from './tool-events.js';
