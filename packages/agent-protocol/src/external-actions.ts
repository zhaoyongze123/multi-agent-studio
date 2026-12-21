import type { ConversationToolDefinition } from './main-agent.js';

export type ExternalActionIdentityMode = 'application' | 'user_delegated';

export interface ExternalActionDescriptor {
  actionId: string;
  toolName: string;
  kind: ConversationToolDefinition['kind'];
  summary: string;
  description: string;
  method: 'POST';
  routePath: string;
  requiredScopes: string[];
  identityModes: ExternalActionIdentityMode[];
  inputSchema: Record<string, unknown>;
  workflowId?: string;
  workflowName?: string;
}

export interface ExternalActionManifest {
  applicationId: string;
  applicationName: string;
  version: string;
  actions: ExternalActionDescriptor[];
}

export interface ExternalActionPublishResult {
  applicationId: string;
  version: string;
  revision: string;
  actionCount: number;
  targetFormat: string;
  contractDocument: Record<string, unknown>;
}

export interface ExternalActionPublisher {
  readonly format: string;
  preview(manifest: ExternalActionManifest): Record<string, unknown>;
  publish(
    manifest: ExternalActionManifest,
    expectedRevision?: string | null,
  ): Promise<ExternalActionPublishResult>;
}

export interface InboundActionVerifier {
  verify(
    headers: Record<string, string | string[] | undefined>,
    requirements: { action: string; method: string; requiredScopes?: string[] },
  ): Promise<{ verified: boolean; actorPayload: Record<string, unknown> }>;
}

export function buildExternalActionId(applicationId: string, toolName: string): string {
  return `studio.${applicationId}.${toolName}`;
}

export function resolveExternalActionScopes(kind: ConversationToolDefinition['kind']): string[] {
  switch (kind) {
    case 'workflow_start':
      return ['workflow.execute'];
    case 'workflow_read':
      return ['workflow.read'];
    case 'workflow_control':
    case 'human_input':
      return ['workflow.control'];
    case 'attachment_read':
      return ['attachment.read'];
  }
}

export function buildExternalActionManifest(params: {
  applicationId: string;
  applicationName: string;
  version: string;
  tools: ConversationToolDefinition[];
  basePath?: string;
}): ExternalActionManifest {
  const basePath = (params.basePath ?? '/api/workbench-actions').replace(/\/+$/, '');

  const actions: ExternalActionDescriptor[] = params.tools.map((tool) => {
    const schema = {
      ...(tool.parametersSchema ?? { type: 'object', properties: {} }),
    } as {
      type?: string;
      properties?: Record<string, unknown>;
      required?: string[];
      additionalProperties?: boolean;
    };

    const properties: Record<string, unknown> = {
      ...(schema.properties ?? {}),
    };
    if (!properties.conversationId) {
      properties.conversationId = {
        type: 'string',
        description: '可选：关联的 Multi-Agent Studio 会话 ID',
      };
    }

    return {
      actionId: buildExternalActionId(params.applicationId, tool.name),
      toolName: tool.name,
      kind: tool.kind,
      summary: tool.workflowName ? `执行工作流：${tool.workflowName}` : tool.name,
      description: tool.description,
      method: 'POST',
      routePath: `${basePath}/${encodeURIComponent(params.applicationId)}/${encodeURIComponent(tool.name)}`,
      requiredScopes: resolveExternalActionScopes(tool.kind),
      identityModes: ['application', 'user_delegated'],
      inputSchema: {
        type: 'object',
        properties,
        ...(Array.isArray(schema.required) && schema.required.length > 0
          ? { required: schema.required }
          : {}),
        additionalProperties:
          schema.additionalProperties !== undefined ? schema.additionalProperties : true,
      },
      ...(tool.workflowId ? { workflowId: tool.workflowId } : {}),
      ...(tool.workflowName ? { workflowName: tool.workflowName } : {}),
    };
  });

  return {
    applicationId: params.applicationId,
    applicationName: params.applicationName,
    version: params.version,
    actions,
  };
}
