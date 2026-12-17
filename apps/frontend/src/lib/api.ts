import { DashboardSnapshotSchema } from '@studio/contracts';
import type {
  ApplicationDto,
  AttachmentRefDto,
  ConversationDto,
  CreateApplicationRequest,
  CreateConversationRequest,
  CreateUserRequest,
  CurrentUserDto,
  ExecutionEvent,
  HumanTaskDto,
  MessageDto,
  RunSnapshot,
  SendMessageRequest,
  UpdateApplicationRequest,
  UpdateUserRequest,
  UploadAttachmentRequest,
  UserDto,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';

export interface WorkflowRecord {
  id: string;
  name: string;
  description: string;
  category: string;
  status: string;
  draftDsl: WorkflowDSL;
  publishedDsl?: WorkflowDSL | null;
  publishedVersionNumber?: number | null;
  publishedVersionId: string | null;
}

export interface SystemStatusResponse {
  checkedAt: string;
  database: { status: 'connected' | 'disconnected'; detail: string };
  workflowEngine: { status: 'connected' | 'degraded'; name: string; detail: string };
  a2aAdapter: {
    status: 'connected' | 'degraded' | 'disconnected';
    agentCount: number;
    detail: string;
  };
  workbenchAdapter: { status: 'pending'; detail: string };
}

export interface RunRecord {
  id: string;
  workflowId: string;
  workflowVersionId: string;
  status: string;
  latestSeq: number;
  outputJson?: Record<string, unknown> | null;
  startedAt: string;
  finishedAt?: string;
}

export interface AgentItem {
  agentId: string;
  name: string;
  description: string;
  source: string;
  capabilities: string[];
  streaming?: boolean;
  model?: string;
  systemPrompt?: string;
}

export interface CreateLlmAgentRequest {
  agentId: string;
  name: string;
  description?: string;
  baseUrl?: string;
  apiKey?: string;
  model: string;
  systemPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const devRole =
    typeof window !== 'undefined' ? window.sessionStorage.getItem('studio.devRole') : null;
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(devRole ? { 'x-dev-role': devRole } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

export const studioApi = {
  getDashboard: async () => DashboardSnapshotSchema.parse(await fetchJson<unknown>('/api/dashboard')),
  listWorkflows: () => fetchJson<{ workflows: WorkflowRecord[] }>('/api/workflows'),
  getWorkflow: (id: string) =>
    fetchJson<{ workflow: WorkflowRecord; versions: Array<{ id: string; versionNumber: number; createdAt: string }> }>(
      `/api/workflows/${id}`,
    ),
  createWorkflow: (dsl: WorkflowDSL) =>
    fetchJson<{ workflowId: string }>('/api/workflows', {
      method: 'POST',
      body: JSON.stringify({ dsl }),
    }),
  saveWorkflow: (id: string, dsl: WorkflowDSL) =>
    fetchJson<{ ok: boolean; validation?: { valid: boolean; issues: Array<{ severity: string; code: string; nodeId?: string; message: string }> } }>(
      `/api/workflows/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ dsl }),
      },
    ),
  publishWorkflow: (id: string) =>
    fetchJson<{ versionId: string; versionNumber: number }>(`/api/workflows/${id}/publish`, {
      method: 'POST',
    }),
  validateWorkflow: (id: string, dsl: WorkflowDSL) =>
    fetchJson<{ valid: boolean; issues: Array<{ severity: string; code: string; nodeId?: string; message: string }> }>(
      `/api/workflows/${id}/validate`,
      { method: 'POST', body: JSON.stringify({ dsl }) },
    ),
  listAgents: () => fetchJson<{ agents: AgentItem[]; source: string }>('/api/agents'),
  createLlmAgent: (payload: CreateLlmAgentRequest) =>
    fetchJson<{ ok: boolean; agent: AgentItem }>('/api/agents/llm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteLlmAgent: (agentId: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(`/api/agents/llm/${encodeURIComponent(agentId)}`, {
      method: 'DELETE',
    }),
  startRun: (workflowId: string, input: Record<string, unknown>) =>
    fetchJson<{ runId: string; workflowVersionId: string }>(`/api/workflows/${workflowId}/runs`, {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),
  startDraftTestRun: (workflowId: string, dsl: WorkflowDSL, input: Record<string, unknown>) =>
    fetchJson<{ runId: string; dbosWorkflowId: string; workflowVersionId: string }>(
      `/api/workflows/${workflowId}/test-runs`,
      {
        method: 'POST',
        body: JSON.stringify({ dsl, input }),
      },
    ),
  cancelRun: (runId: string) =>
    fetchJson<{ ok: boolean; runId: string; status: 'cancelled' }>(`/api/runs/${runId}/cancel`, {
      method: 'POST',
    }),
  listRuns: () => fetchJson<{ runs: RunRecord[] }>('/api/runs'),
  getRunSnapshot: (runId: string) =>
    fetchJson<{
      run: RunRecord;
      dsl: WorkflowDSL;
      snapshot: RunSnapshot;
    }>(`/api/runs/${runId}/snapshot`),
  getRunEvents: (runId: string, afterSeq = 0) =>
    fetchJson<{ events: ExecutionEvent[] }>(`/api/runs/${runId}/events/history?afterSeq=${afterSeq}`),
  listHumanTasks: (runId?: string) =>
    fetchJson<{ tasks: HumanTaskDto[] }>(
      runId ? `/api/human-tasks?runId=${encodeURIComponent(runId)}` : '/api/human-tasks',
    ),
  getSystemStatus: () => fetchJson<SystemStatusResponse>('/api/system/status'),
  resolveHumanTask: (taskId: string, response: Record<string, unknown>) =>
    fetchJson<{ ok: boolean }>(`/api/human-tasks/${taskId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ response }),
    }),
  listApplications: (status?: string) =>
    fetchJson<{ applications: ApplicationDto[] }>(
      status ? `/api/applications?status=${encodeURIComponent(status)}` : '/api/applications',
    ),
  getApplication: (id: string) => fetchJson<ApplicationDto>(`/api/applications/${id}`),
  createApplication: (payload: CreateApplicationRequest) =>
    fetchJson<ApplicationDto>('/api/applications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateApplication: (id: string, payload: UpdateApplicationRequest) =>
    fetchJson<ApplicationDto>(`/api/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  listConversations: (appId: string) =>
    fetchJson<{ conversations: ConversationDto[] }>(`/api/applications/${appId}/conversations`),
  createConversation: (appId: string, payload: CreateConversationRequest = {}) =>
    fetchJson<ConversationDto>(`/api/applications/${appId}/conversations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  renameConversation: (conversationId: string, title: string) =>
    fetchJson<ConversationDto>(`/api/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (conversationId: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(`/api/conversations/${conversationId}`, {
      method: 'DELETE',
    }),
  getConversation: (conversationId: string) =>
    fetchJson<{
      conversation: ConversationDto;
      messages: MessageDto[];
      attachments: AttachmentRefDto[];
    }>(`/api/conversations/${conversationId}`),
  uploadAttachment: (conversationId: string, payload: UploadAttachmentRequest) =>
    fetchJson<AttachmentRefDto>(`/api/conversations/${conversationId}/attachments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listAttachments: (conversationId: string) =>
    fetchJson<{ attachments: AttachmentRefDto[] }>(
      `/api/conversations/${conversationId}/attachments`,
    ),
  getAttachment: (conversationId: string, attachmentId: string) =>
    fetchJson<AttachmentRefDto & { contentText: string }>(
      `/api/conversations/${conversationId}/attachments/${attachmentId}`,
    ),
  sendMessage: (conversationId: string, payload: SendMessageRequest) =>
    fetchJson<{
      userMessage: MessageDto;
      assistantMessage: MessageDto;
      run: { runId: string; dbosWorkflowId: string; workflowVersionId: string };
    }>(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteWorkflow: (id: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(`/api/workflows/${id}`, {
      method: 'DELETE',
    }),
  archiveWorkflow: (id: string) =>
    fetchJson<{ ok: boolean; status: string }>(`/api/workflows/${id}/archive`, {
      method: 'POST',
    }),
  restoreWorkflow: (id: string) =>
    fetchJson<{ ok: boolean; status: string }>(`/api/workflows/${id}/restore`, {
      method: 'POST',
    }),
  getMe: () => fetchJson<CurrentUserDto>('/api/me'),
  listUsers: () => fetchJson<{ users: UserDto[] }>('/api/admin/users'),
  createUser: (payload: CreateUserRequest) =>
    fetchJson<UserDto>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (id: string, payload: UpdateUserRequest) =>
    fetchJson<UserDto>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
