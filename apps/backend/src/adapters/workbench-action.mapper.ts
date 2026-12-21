import { Injectable } from '@nestjs/common';
import type {
  ExternalActionManifest,
  ExternalActionPublisher,
  ExternalActionPublishResult,
  InboundActionVerifier,
} from '@studio/agent-protocol';
import { WorkbenchPlatformClient } from './workbench-platform.client.js';

export function mapManifestToWorkbenchOpenApi(
  manifest: ExternalActionManifest,
): Record<string, unknown> {
  const paths: Record<string, unknown> = {};

  for (const action of manifest.actions) {
    paths[action.routePath] = {
      post: {
        operationId: `${manifest.applicationId}_${action.toolName}`,
        summary: action.summary,
        description: action.description,
        'x-workbench-action': action.actionId,
        'x-workbench-required-scopes': action.requiredScopes,
        'x-workbench-identity-modes': action.identityModes,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: action.inputSchema,
            },
          },
        },
        responses: {
          '200': {
            description: '工作流或生命周期工具执行结果',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: true,
                },
              },
            },
          },
        },
      },
    };
  }

  return {
    openapi: '3.0.3',
    info: {
      title: `Multi-Agent Studio Actions (${manifest.applicationName})`,
      version: manifest.version,
      description: `由 Multi-Agent Studio 应用 ${manifest.applicationId} 导出的外部动作契约`,
    },
    paths,
  };
}

@Injectable()
export class WorkbenchExternalActionPublisher implements ExternalActionPublisher {
  readonly format = 'workbench-openapi-3.0';

  constructor(private readonly platformClient: WorkbenchPlatformClient) {}

  preview(manifest: ExternalActionManifest): Record<string, unknown> {
    return mapManifestToWorkbenchOpenApi(manifest);
  }

  async publish(
    manifest: ExternalActionManifest,
    expectedRevision?: string | null,
  ): Promise<ExternalActionPublishResult> {
    const contractDocument = this.preview(manifest);
    const { revision } = await this.platformClient.publishContract(
      contractDocument,
      manifest.version,
      expectedRevision ?? null,
    );
    return {
      applicationId: manifest.applicationId,
      version: manifest.version,
      revision,
      actionCount: manifest.actions.length,
      targetFormat: this.format,
      contractDocument,
    };
  }
}

@Injectable()
export class WorkbenchInboundActionVerifier implements InboundActionVerifier {
  constructor(private readonly platformClient: WorkbenchPlatformClient) {}

  async verify(
    headers: Record<string, string | string[] | undefined>,
    requirements: { action: string; method: string; requiredScopes?: string[] },
  ): Promise<{ verified: boolean; actorPayload: Record<string, unknown> }> {
    const result = await this.platformClient.verifyGatewayRequest(headers, requirements);
    return {
      verified: result.verified,
      actorPayload: result.actorPayload,
    };
  }
}
