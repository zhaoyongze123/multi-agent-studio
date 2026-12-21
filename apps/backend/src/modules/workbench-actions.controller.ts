import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  buildExternalActionId,
  type InboundActionVerifier,
} from '@studio/agent-protocol';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import { RequireRoles } from '../common/roles.decorator.js';
import { ConversationsService } from './conversations.service.js';
import { INBOUND_ACTION_VERIFIER } from './studio.tokens.js';
import { WorkbenchActionContractService } from './workbench-action-contract.service.js';
import { WorkflowToolAdapter } from './workflow-tool.adapter.js';

@Controller('api')
export class WorkbenchActionsController {
  constructor(
    private readonly contractService: WorkbenchActionContractService,
    private readonly workflowToolAdapter: WorkflowToolAdapter,
    private readonly conversationsService: ConversationsService,
    @Inject(INBOUND_ACTION_VERIFIER)
    private readonly inboundVerifier: InboundActionVerifier,
  ) {}

  @Get('applications/:id/external-actions/contract')
  @RequireRoles('admin', 'designer')
  async previewExternalActionsContract(@Param('id') id: string) {
    return this.contractService.previewApplicationContract(id);
  }

  @Get('applications/:id/workbench-contract')
  @RequireRoles('admin', 'designer')
  async previewContract(@Param('id') id: string) {
    return this.contractService.previewApplicationContract(id);
  }

  @Post('applications/:id/external-actions/publish')
  @RequireRoles('admin')
  async publishExternalActionsContract(
    @Param('id') id: string,
    @Body() body?: { expectedRevision?: string | null },
  ) {
    return this.contractService.publishApplicationContract(id, body?.expectedRevision ?? null);
  }

  @Post('applications/:id/workbench-contract/publish')
  @RequireRoles('admin')
  async publishContract(
    @Param('id') id: string,
    @Body() body?: { expectedRevision?: string | null },
  ) {
    return this.contractService.publishApplicationContract(id, body?.expectedRevision ?? null);
  }

  @Post('workbench-actions/:applicationId/:toolName')
  @HttpCode(200)
  async executeGatewayAction(
    @Param('applicationId') applicationId: string,
    @Param('toolName') toolName: string,
    @Req() req: Request,
    @Body() body: Record<string, unknown> = {},
    @CurrentActor() actor?: RequestActor,
  ) {
    const action = buildExternalActionId(applicationId, toolName);
    const verified = await this.inboundVerifier.verify(req.headers, {
      action,
      method: 'POST',
    });

    const args = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    const capabilities =
      await this.workflowToolAdapter.resolveApplicationCapabilities(applicationId);
    const cap = capabilities.find((c) => c.toolName === toolName);

    if (cap) {
      const explicitConversationId =
        typeof args.conversationId === 'string' && args.conversationId.trim().length > 0
          ? args.conversationId.trim()
          : undefined;
      const conversationId = explicitConversationId ?? `wb_gw_${applicationId}`;
      const { conversationId: _ignored, ...workflowArgs } = args;
      const out = await this.workflowToolAdapter.executeStartWorkflow({
        applicationId,
        conversationId,
        capability: cap,
        args: workflowArgs,
        actor,
      });

      if (explicitConversationId && out.runId) {
        try {
          await this.conversationsService.attachExternalWorkflowRun({
            conversationId: explicitConversationId,
            runId: out.runId,
            workflowId: cap.workflowId,
            workflowName: cap.workflowName,
            toolName,
          });
        } catch {
          // Do not fail gateway tool response if conversation UI notification fails
        }
      }

      return {
        ...out.result,
        gatewayVerified: verified.verified,
      };
    }

    const lifecycleOut = await this.workflowToolAdapter.executeStandardLifecycleTool(
      toolName,
      args,
      actor,
    );
    if (lifecycleOut) {
      return {
        ...lifecycleOut.result,
        gatewayVerified: verified.verified,
      };
    }

    throw new BadRequestException(
      `Unknown external action "${toolName}" for application "${applicationId}"`,
    );
  }
}
