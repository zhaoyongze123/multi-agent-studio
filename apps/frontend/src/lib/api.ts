import { DashboardSnapshotSchema } from '@studio/contracts';
import type {
  ApplicationDto,
  ArtifactRefDto,
  AttachmentRefDto,
  ConversationDto,
  CreateApplicationRequest,
  CreateConversationRequest,
  CreateModelDefinitionRequest,
  CreateModelProviderRequest,
  CreateUserRequest,
  CurrentUserDto,
  ExecutionEvent,
  HumanTaskDto,
  MessageDto,
  MessageFeedbackRequest,
  ModelDefinitionDto,
  ModelPlaygroundRequest,
  ModelPlaygroundResponse,
  ModelProviderDto,
  ResourceAvatarDto,
  RunSnapshot,
  SendMessageRequest,
  UpdateApplicationRequest,
  UpdateConversationRequest,
  UpdateModelDefinitionRequest,
  UpdateModelProviderRequest,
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
  draftDsl?: WorkflowDSL;
  publishedDsl?: WorkflowDSL | null;
  publishedVersionNumber?: number | null;
  publishedVersionId: string | null;
}

export interface ProviderCapabilitiesDto {
  provider: 'workbench' | 'sandbox';
  providerDisplayName?: string;
  sandboxEnabled: boolean;
  canManageAgents: boolean;
  canManageModels: boolean;
  canManageSkills: boolean;
  canManageConnectors: boolean;
  canUsePlayground: boolean;
  workbenchReady: boolean;
  supportsActionPublish?: boolean;
  supportsRemoteCancel?: boolean;
  supportsToolStream?: boolean;
  allowedApiKeyEnvRefs: string[];
  defaultModel?: string;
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
  workbenchAdapter: {
    status: 'connected' | 'degraded' | 'pending' | 'disconnected';
    origin?: string | null;
    agentCount?: number;
    detail: string;
  };
  providerCapabilities?: ProviderCapabilitiesDto;
}

export interface ExternalActionContractPreviewDto {
  applicationId: string;
  version: string;
  actionCount: number;
  targetFormat: string;
  contractDocument: Record<string, unknown>;
}

export interface ExternalActionPublishResultDto extends ExternalActionContractPreviewDto {
  revision: string;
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
  summary?: string;
  description: string;
  avatar?: ResourceAvatarDto | null;
  category?: string;
  tags?: string[];
  status?: string;
  version?: number;
  updatedAt?: string;
  source: string;
  capabilities: string[];
  streaming?: boolean;
  model?: string;
  systemPrompt?: string;
}

export function buildAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const devRole =
    typeof window !== 'undefined' ? window.sessionStorage.getItem('studio.devRole') : null;
  const base: Record<string, string> = {
    ...(devRole ? { 'x-dev-role': devRole } : {}),
  };
  if (!extra) return base;
  if (extra instanceof Headers) {
    extra.forEach((v, k) => {
      base[k] = v;
    });
    return base;
  }
  if (Array.isArray(extra)) {
    for (const [k, v] of extra) {
      base[k] = v;
    }
    return base;
  }
  return { ...base, ...extra };
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: buildAuthHeaders({
      'Content-Type': 'application/json',
      ...(init?.headers && !(init.headers instanceof Headers) && !Array.isArray(init.headers)
        ? init.headers
        : {}),
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    let message = '';
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (typeof parsed?.message === 'string' && parsed.message.trim()) {
        message = parsed.message.trim();
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message || `HTTP ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

export const studioApi = {
  getDashboard: async () => DashboardSnapshotSchema.parse(await fetchJson<unknown>('/api/dashboard')),
  listWorkflows: (options?: { summary?: boolean }) =>
    fetchJson<{ workflows: WorkflowRecord[] }>(
      options?.summary ? '/api/workflows?summary=true' : '/api/workflows',
    ),
  getWorkflow: (id: string) =>
    fetchJson<{ workflow: WorkflowRecord & { draftDsl: WorkflowDSL }; versions: Array<{ id: string; versionNumber: number; createdAt: string }> }>(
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
  listHumanTasks: (
    runIdOrOptions?: string | { runId?: string; status?: string; summary?: boolean },
  ) => {
    const opts =
      typeof runIdOrOptions === 'string'
        ? { runId: runIdOrOptions }
        : (runIdOrOptions ?? {});
    const params = new URLSearchParams();
    if (opts.runId) params.set('runId', opts.runId);
    if (opts.status) params.set('status', opts.status);
    if (opts.summary) params.set('summary', 'true');
    const qs = params.toString();
    return fetchJson<{ tasks: HumanTaskDto[] }>(qs ? `/api/human-tasks?${qs}` : '/api/human-tasks');
  },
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
  publishApplication: (id: string, note?: string) =>
    fetchJson<ApplicationDto>(`/api/applications/${id}/publish`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  disableApplication: (id: string) =>
    fetchJson<ApplicationDto>(`/api/applications/${id}/disable`, {
      method: 'POST',
    }),
  archiveApplication: (id: string) =>
    fetchJson<ApplicationDto>(`/api/applications/${id}/archive`, {
      method: 'POST',
    }),
  restoreApplication: (id: string) =>
    fetchJson<ApplicationDto>(`/api/applications/${id}/restore`, {
      method: 'POST',
    }),
  deleteApplication: (id: string) =>
    fetchJson<{ ok: boolean; deletedId: string }>(`/api/applications/${id}`, {
      method: 'DELETE',
    }),
  uploadAvatarAsset: (dataUrl: string) =>
    fetchJson<{ id: string; url: string; mimeType: string; size: number }>('/api/assets/avatars', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),
  listConversations: (appId: string) =>
    fetchJson<{ conversations: ConversationDto[] }>(`/api/applications/${appId}/conversations`),
  createConversation: (appId: string, payload: CreateConversationRequest = {}) =>
    fetchJson<ConversationDto>(`/api/applications/${appId}/conversations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateConversation: (conversationId: string, payload: UpdateConversationRequest) =>
    fetchJson<ConversationDto>(`/api/conversations/${conversationId}`, {
      method: 'PATCH',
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
      run: { runId: string; dbosWorkflowId: string; workflowVersionId: string } | null;
    }>(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitMessageFeedback: (
    conversationId: string,
    messageId: string,
    payload: MessageFeedbackRequest,
  ) =>
    fetchJson<MessageDto>(`/api/conversations/${conversationId}/messages/${messageId}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resummarizeRun: (conversationId: string, runId: string) =>
    fetchJson<{ message: MessageDto; sourceRunId: string }>(
      `/api/conversations/${conversationId}/runs/${runId}/resummarize`,
      {
        method: 'POST',
      },
    ),
  updateRunArtifact: (runId: string, artifactId: string, contentText: string) =>
    fetchJson<{ artifact: ArtifactRefDto & { contentText: string }; snapshot: RunSnapshot }>(
      `/api/runs/${runId}/artifacts/${artifactId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ contentText }),
      },
    ),
  cancelConversationTurn: (conversationId: string) =>
    fetchJson<{ ok: boolean; cancelled: boolean }>(
      `/api/conversations/${conversationId}/cancel-turn`,
      { method: 'POST' },
    ),
  listModels: (includeDisabled = false) =>
    fetchJson<{ mode: 'sandbox' | 'workbench'; models: ModelDefinitionDto[] }>(
      `/api/models${includeDisabled ? '?includeDisabled=true' : ''}`,
    ),
  listModelProviders: () =>
    fetchJson<{ mode: 'sandbox' | 'workbench'; providers: ModelProviderDto[] }>(
      '/api/models/providers',
    ),
  createModelProvider: (payload: CreateModelProviderRequest) =>
    fetchJson<{ provider: ModelProviderDto }>('/api/models/providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateModelProvider: (id: string, payload: UpdateModelProviderRequest) =>
    fetchJson<{ provider: ModelProviderDto }>(`/api/models/providers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteModelProvider: (id: string) =>
    fetchJson<{ ok: boolean }>(`/api/models/providers/${id}`, { method: 'DELETE' }),
  testModelProvider: (id: string) =>
    fetchJson<{ ok: boolean; provider: ModelProviderDto; discoveredCount?: number; message: string }>(
      `/api/models/providers/${id}/test`,
      { method: 'POST' },
    ),
  syncModelProvider: (id: string) =>
    fetchJson<{ ok: boolean; syncedCount: number; models: ModelDefinitionDto[]; message: string }>(
      `/api/models/providers/${id}/sync`,
      { method: 'POST' },
    ),
  createModel: (payload: CreateModelDefinitionRequest) =>
    fetchJson<{ model: ModelDefinitionDto }>('/api/models', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateModel: (id: string, payload: UpdateModelDefinitionRequest) =>
    fetchJson<{ model: ModelDefinitionDto }>(`/api/models/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteModel: (id: string) =>
    fetchJson<{ ok: boolean }>(`/api/models/${id}`, { method: 'DELETE' }),
  runModelPlayground: (payload: ModelPlaygroundRequest) =>
    fetchJson<ModelPlaygroundResponse>('/api/models/playground', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testModel: (modelId: string) =>
    fetchJson<{ ok: boolean; modelId: string; source: 'sandbox' | 'workbench'; message: string }>(
      '/api/models/test',
      {
        method: 'POST',
        body: JSON.stringify({ modelId }),
      },
    ),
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
  getAttachmentDownloadUrl: (conversationId: string, attachmentId: string) =>
    `/api/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachmentId)}/download`,
  downloadAttachmentBlob: async (conversationId: string, attachmentId: string): Promise<Blob> => {
    const res = await fetch(
      `/api/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachmentId)}/download`,
      { headers: buildAuthHeaders() },
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: 无法下载附件`);
    }
    return res.blob();
  },
  downloadRunArtifactBlob: async (runId: string, artifactId: string): Promise<Blob> => {
    const res = await fetch(
      `/api/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifactId)}/download`,
      { headers: buildAuthHeaders() },
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: 无法下载产物`);
    }
    return res.blob();
  },
  fetchRunArtifactText: async (runId: string, artifactId: string): Promise<string> => {
    const res = await fetch(
      `/api/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifactId)}/download`,
      { headers: buildAuthHeaders() },
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: 无法读取产物内容`);
    }
    return res.text();
  },
  previewExternalActionContract: (appId: string) =>
    fetchJson<ExternalActionContractPreviewDto>(
      `/api/applications/${appId}/external-actions/contract`,
    ),
  publishExternalActionContract: (appId: string, expectedRevision?: string | null) =>
    fetchJson<ExternalActionPublishResultDto>(
      `/api/applications/${appId}/external-actions/publish`,
      {
        method: 'POST',
        body: JSON.stringify({ expectedRevision: expectedRevision ?? null }),
      },
    ),
};
