import type { ResourceAvatarDto, ResourceLifecycleStatus } from '@studio/contracts';
import { fetchJson } from '@/lib/api';

export interface SandboxModelConfigViewDto {
  id: string;
  name: string;
  provider: 'deepseek' | 'openai-compatible';
  baseUrl: string;
  model: string;
  apiKeyEnvRef: string;
  apiKeyConfigured: boolean;
  temperature: number;
  maxTokens: number | null;
  isDefault?: boolean;
  assetKind?: 'system' | 'user';
  createdAt: string;
  updatedAt: string;
}

export interface SandboxSkillDto {
  id: string;
  name: string;
  version: string;
  description: string;
  content: string;
  assetKind?: 'system' | 'user';
  createdAt: string;
  updatedAt: string;
}

export interface SandboxToolDefinitionDto {
  name: string;
  connectorId: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  sideEffectLevel: 'read' | 'write' | 'approval';
}

export interface SandboxConnectorDto {
  id: string;
  name: string;
  type: 'mcp';
  transport: 'stdio' | 'streamable-http';
  status: 'connected' | 'disconnected';
  source: 'system' | 'user';
  description: string;
  authMode: string;
  tools: SandboxToolDefinitionDto[];
}

export interface SandboxAgentVersionDto {
  version: number;
  publishedAt: string;
  publishedBy: string;
  note?: string;
}

export interface SandboxAgentConfigDto {
  id: string;
  name: string;
  summary?: string;
  description: string;
  avatar?: ResourceAvatarDto | null;
  category?: string;
  tags?: string[];
  status?: ResourceLifecycleStatus;
  version?: number;
  publishedVersion?: number | null;
  hasUnpublishedChanges?: boolean;
  versions?: SandboxAgentVersionDto[];
  welcomeMessage?: string;
  suggestedPrompts?: string[];
  enabled: boolean;
  modelConfigId: string;
  systemPrompt: string;
  skillIds: string[];
  connectorIds: string[];
  allowedToolNames: string[];
  assetKind?: 'system' | 'user';
  createdAt: string;
  updatedAt: string;
}

export interface PlaygroundToolTraceDto {
  callId: string;
  toolName: string;
  connectorId?: string;
  args: Record<string, unknown>;
  status: 'running' | 'completed' | 'failed';
  result?: unknown;
  error?: string;
  durationMs?: number;
}

export interface PlaygroundMessageDto {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'streaming' | 'completed' | 'failed' | 'cancelled';
  snapshotId?: string;
  modelUsed?: string;
  loadedSkills: Array<{ id: string; name: string; version: string }>;
  toolTraces: PlaygroundToolTraceDto[];
  error?: string;
  createdAt: string;
}

export interface PlaygroundSessionDto {
  id: string;
  agentId: string;
  agentName: string;
  runId: string;
  messages: PlaygroundMessageDto[];
  createdAt: string;
  updatedAt: string;
}

export type PlaygroundStreamEvent =
  | {
      type: 'playground.message_created';
      sessionId: string;
      message: PlaygroundMessageDto;
    }
  | {
      type: 'playground.delta';
      sessionId: string;
      messageId: string;
      delta: string;
    }
  | {
      type: 'playground.tool_trace';
      sessionId: string;
      messageId: string;
      trace: PlaygroundToolTraceDto;
    }
  | {
      type: 'playground.message_completed';
      sessionId: string;
      message: PlaygroundMessageDto;
    };

export interface SaveSandboxModelPayload {
  id?: string;
  name: string;
  provider: 'deepseek' | 'openai-compatible';
  baseUrl: string;
  model: string;
  apiKeyEnvRef: string;
  temperature: number;
  maxTokens: number | null;
}

export interface SaveSandboxSkillPayload {
  id?: string;
  name: string;
  version: string;
  description: string;
  content: string;
}

export interface SaveSandboxAgentPayload {
  id?: string;
  name: string;
  summary?: string;
  description: string;
  avatar?: ResourceAvatarDto | null;
  category?: string;
  tags?: string[];
  status?: ResourceLifecycleStatus;
  welcomeMessage?: string;
  suggestedPrompts?: string[];
  enabled: boolean;
  modelConfigId: string;
  systemPrompt: string;
  skillIds: string[];
  connectorIds: string[];
  allowedToolNames: string[];
}

export const sandboxApi = {
  // Models
  listModels: () =>
    fetchJson<{ models: SandboxModelConfigViewDto[]; allowedApiKeyEnvRefs: string[] }>(
      '/api/sandbox/models',
    ),
  createModel: (payload: SaveSandboxModelPayload) =>
    fetchJson<{ model: SandboxModelConfigViewDto }>('/api/sandbox/models', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateModel: (id: string, payload: Partial<SaveSandboxModelPayload>) =>
    fetchJson<{ model: SandboxModelConfigViewDto }>(
      `/api/sandbox/models/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),
  deleteModel: (id: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(
      `/api/sandbox/models/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),

  // Skills
  listSkills: () => fetchJson<{ skills: SandboxSkillDto[] }>('/api/sandbox/skills'),
  createSkill: (payload: SaveSandboxSkillPayload) =>
    fetchJson<{ skill: SandboxSkillDto }>('/api/sandbox/skills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSkill: (id: string, payload: Partial<SaveSandboxSkillPayload>) =>
    fetchJson<{ skill: SandboxSkillDto }>(`/api/sandbox/skills/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSkill: (id: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(
      `/api/sandbox/skills/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),

  // Connectors
  listConnectors: () =>
    fetchJson<{ connectors: SandboxConnectorDto[] }>('/api/sandbox/connectors'),

  // Agents
  listAgents: () => fetchJson<{ agents: SandboxAgentConfigDto[] }>('/api/sandbox/agents'),
  getAgent: (id: string) =>
    fetchJson<{ agent: SandboxAgentConfigDto }>(
      `/api/sandbox/agents/${encodeURIComponent(id)}`,
    ),
  createAgent: (payload: SaveSandboxAgentPayload) =>
    fetchJson<{ agent: SandboxAgentConfigDto }>('/api/sandbox/agents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAgent: (id: string, payload: Partial<SaveSandboxAgentPayload>) =>
    fetchJson<{ agent: SandboxAgentConfigDto }>(
      `/api/sandbox/agents/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),
  deleteAgent: (id: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(
      `/api/sandbox/agents/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  publishAgent: (id: string, note?: string) =>
    fetchJson<{ agent: SandboxAgentConfigDto }>(
      `/api/sandbox/agents/${encodeURIComponent(id)}/publish`,
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      },
    ),
  disableAgent: (id: string) =>
    fetchJson<{ agent: SandboxAgentConfigDto }>(
      `/api/sandbox/agents/${encodeURIComponent(id)}/disable`,
      { method: 'POST' },
    ),
  archiveAgent: (id: string) =>
    fetchJson<{ agent: SandboxAgentConfigDto }>(
      `/api/sandbox/agents/${encodeURIComponent(id)}/archive`,
      { method: 'POST' },
    ),
  restoreAgent: (id: string) =>
    fetchJson<{ agent: SandboxAgentConfigDto }>(
      `/api/sandbox/agents/${encodeURIComponent(id)}/restore`,
      { method: 'POST' },
    ),

  // Playground
  listPlaygroundSessions: () =>
    fetchJson<{ sessions: PlaygroundSessionDto[] }>('/api/sandbox/playground/sessions'),
  createPlaygroundSession: (agentId: string) =>
    fetchJson<{ session: PlaygroundSessionDto }>('/api/sandbox/playground/sessions', {
      method: 'POST',
      body: JSON.stringify({ agentId }),
    }),
  getPlaygroundSession: (sessionId: string) =>
    fetchJson<{ session: PlaygroundSessionDto }>(
      `/api/sandbox/playground/sessions/${encodeURIComponent(sessionId)}`,
    ),
  deletePlaygroundSession: (sessionId: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(
      `/api/sandbox/playground/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' },
    ),
  sendPlaygroundMessage: (sessionId: string, content: string) =>
    fetchJson<{
      userMessage: PlaygroundMessageDto;
      assistantMessage: PlaygroundMessageDto;
      snapshotId: string;
    }>(`/api/sandbox/playground/sessions/${encodeURIComponent(sessionId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  cancelPlaygroundTurn: (sessionId: string) =>
    fetchJson<{ ok: boolean; cancelled: boolean }>(
      `/api/sandbox/playground/sessions/${encodeURIComponent(sessionId)}/cancel`,
      { method: 'POST' },
    ),
};
