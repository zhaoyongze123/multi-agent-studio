import type { VariableDef } from '@studio/workflow-dsl';

export interface AgentDescriptor {
  agentId: string;
  name: string;
  summary?: string;
  description: string;
  avatar?: {
    kind: 'preset' | 'image';
    presetIcon?: string;
    colorTone?: 'slate' | 'blue' | 'indigo' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose';
    imageUrl?: string;
  } | null;
  category?: string;
  tags?: string[];
  status?: 'draft' | 'published' | 'disabled' | 'archived';
  version?: number | null;
  updatedAt?: string;
  source: 'native' | 'a2a-test' | 'workbench';
  capabilities: string[];
  streaming: boolean;
  endpointUrl?: string;
  model?: string;
  systemPrompt?: string;
}

export interface AgentArtifactPayload {
  artifactId?: string;
  name: string;
  mimeType: string;
  content: string;
  /** 二进制附件内联内容（例如会话附件传入工作区 inputs/），仅在作为 Agent 输入时使用 */
  contentBase64?: string;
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

export interface AgentUsageMetrics {
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  cachedTokens?: number | null;
  credits?: number | null;
  partial?: boolean;
  modelName?: string | null;
}

export interface AgentInvocationResult {
  taskId: string;
  contextId: string;
  output: Record<string, unknown>;
  rawText: string;
  artifacts: AgentArtifactPayload[];
  usage?: AgentUsageMetrics;
}

export interface AgentAdapter {
  readonly source: 'native' | 'a2a-test' | 'workbench';
  listAgents(): Promise<AgentDescriptor[]>;
  invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
  ): Promise<AgentInvocationResult>;
}

export { parseSupervisorDecision, SupervisorDecisionSchema } from './supervisor-decision.js';
export type { SupervisorDecision } from './supervisor-decision.js';
export { AgentToolEventSchema, STUDIO_TOOL_EVENT_METADATA_KEY } from './tool-events.js';
export {
  buildStandardWorkflowLifecycleTools,
  compileWorkflowToToolDefinition,
  extractStartInputSchema,
  sanitizeWorkflowToolName,
  validateWorkflowToolArgs,
} from './main-agent.js';
export type {
  ConversationRunDigest,
  ConversationToolDefinition,
  MainAgentAdapter,
  MainAgentAttachmentContext,
  MainAgentHistoryMessage,
  MainAgentStreamEvent,
  MainAgentToolExecutor,
  MainAgentTurnRequest,
  MainAgentTurnResult,
  WorkflowToolArgValidation,
} from './main-agent.js';
export type { ContextReference, MessageIntent } from '@studio/contracts';
export { isReadOnlyMessageIntent } from '@studio/contracts';
export {
  AgentAvatarSchema,
  AgentProviderModeSchema,
  AssetKindSchema,
  buildProviderCapabilities,
  CreateSandboxAgentSchema,
  CreateSandboxConnectorSchema,
  CreateSandboxModelSchema,
  CreateSandboxSkillSchema,
  DEFAULT_ALLOWED_API_KEY_ENV_REFS,
  isAllowedApiKeyEnvRef,
  parseAndMigrateSandboxConfig,
  PlaygroundMessageSchema,
  PlaygroundSessionSchema,
  PlaygroundStreamEventSchema,
  PlaygroundToolTraceSchema,
  ProviderCapabilitiesSchema,
  SANDBOX_CONFIG_SCHEMA_VERSION,
  SANDBOX_DEFAULT_MODEL_NAME,
  SandboxAgentConfigSchema,
  SandboxAgentStatusSchema,
  SandboxAgentVersionSchema,
  SandboxConfigDocumentSchema,
  SandboxConnectorSchema,
  SandboxModelConfigSchema,
  SandboxSkillSchema,
  SandboxToolDefinitionSchema,
  UpdateSandboxAgentSchema,
  UpdateSandboxConnectorSchema,
  UpdateSandboxModelSchema,
  UpdateSandboxSkillSchema,
} from './sandbox.js';
export type {
  AgentAvatarDto,
  AgentProviderMode,
  AssetKind,
  CreateSandboxAgentRequest,
  CreateSandboxConnectorRequest,
  CreateSandboxModelRequest,
  CreateSandboxSkillRequest,
  PlaygroundMessageDto,
  PlaygroundSessionDto,
  PlaygroundStreamEvent,
  PlaygroundToolTraceDto,
  ProviderCapabilitiesDto,
  SandboxAgentConfigDto,
  SandboxAgentExecutionSnapshot,
  SandboxAgentStatus,
  SandboxAgentVersionDto,
  SandboxConfigDocument,
  SandboxConnectorDto,
  SandboxModelConfigDto,
  SandboxModelConfigViewDto,
  SandboxSkillDto,
  SandboxToolDefinitionDto,
  UpdateSandboxAgentRequest,
  UpdateSandboxConnectorRequest,
  UpdateSandboxModelRequest,
  UpdateSandboxSkillRequest,
} from './sandbox.js';
export {
  ProtocolStreamSanitizer,
  sanitizeProtocolText,
} from './protocol-stream-sanitizer.js';
export type { ProtocolLeakDiagnostics } from './protocol-stream-sanitizer.js';
export {
  buildExternalActionId,
  buildExternalActionManifest,
  resolveExternalActionScopes,
} from './external-actions.js';
export type {
  ExternalActionDescriptor,
  ExternalActionIdentityMode,
  ExternalActionManifest,
  ExternalActionPublisher,
  ExternalActionPublishResult,
  InboundActionVerifier,
} from './external-actions.js';
