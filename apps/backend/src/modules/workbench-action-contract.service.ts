import { Inject, Injectable } from '@nestjs/common';
import {
  buildExternalActionId,
  buildExternalActionManifest,
  type ConversationToolDefinition,
  type ExternalActionManifest,
  type ExternalActionPublisher,
  type ExternalActionPublishResult,
} from '@studio/agent-protocol';
import { mapManifestToWorkbenchOpenApi } from '../adapters/workbench-action.mapper.js';
import { ApplicationsService } from './applications.service.js';
import { EXTERNAL_ACTION_PUBLISHER } from './studio.tokens.js';
import { WorkflowToolAdapter } from './workflow-tool.adapter.js';

export function buildWorkbenchActionKey(applicationId: string, toolName: string): string {
  return buildExternalActionId(applicationId, toolName);
}

export function buildWorkbenchActionOpenApiDocument(params: {
  applicationId: string;
  applicationName: string;
  version: string;
  tools: ConversationToolDefinition[];
  basePath?: string;
}): Record<string, unknown> {
  const manifest = buildExternalActionManifest(params);
  return mapManifestToWorkbenchOpenApi(manifest);
}

@Injectable()
export class WorkbenchActionContractService {
  constructor(
    private readonly applicationsService: ApplicationsService,
    private readonly workflowToolAdapter: WorkflowToolAdapter,
    @Inject(EXTERNAL_ACTION_PUBLISHER)
    private readonly publisher: ExternalActionPublisher,
  ) {}

  private async buildManifest(applicationId: string): Promise<ExternalActionManifest> {
    const app = await this.applicationsService.getById(applicationId);
    const tools = await this.workflowToolAdapter.compileToolsForApplication(applicationId);
    const version = `${app.publishedAppVersion ?? 1}.0.0`;
    return buildExternalActionManifest({
      applicationId: app.id,
      applicationName: app.name,
      version,
      tools,
    });
  }

  async previewApplicationContract(applicationId: string): Promise<{
    applicationId: string;
    version: string;
    actionCount: number;
    targetFormat: string;
    manifest: ExternalActionManifest;
    contractDocument: Record<string, unknown>;
  }> {
    const manifest = await this.buildManifest(applicationId);
    const contractDocument = this.publisher.preview(manifest);
    return {
      applicationId: manifest.applicationId,
      version: manifest.version,
      actionCount: manifest.actions.length,
      targetFormat: this.publisher.format,
      manifest,
      contractDocument,
    };
  }

  async publishApplicationContract(
    applicationId: string,
    expectedRevision?: string | null,
  ): Promise<ExternalActionPublishResult> {
    const manifest = await this.buildManifest(applicationId);
    return this.publisher.publish(manifest, expectedRevision ?? null);
  }
}
