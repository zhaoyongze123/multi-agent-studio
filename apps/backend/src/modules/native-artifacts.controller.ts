import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Optional,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { RequestWithActor } from '../common/actor.guard.js';
import {
  NativeArtifactAccessDeniedError,
  NativeArtifactService,
} from '../runtime/agent/native/artifact-storage.service.js';

@Controller('api/native/artifacts')
export class NativeArtifactsController {
  constructor(
    @Optional() private readonly nativeArtifactService?: NativeArtifactService,
  ) {}

  private resolveRequesterId(req?: RequestWithActor): {
    requesterId: string;
    isPrivileged: boolean;
  } {
    const actor = req?.actor;
    if (!actor) {
      return { requesterId: 'portal-user', isPrivileged: false };
    }
    const isPrivileged = actor.role === 'admin' || actor.role === 'designer';
    return { requesterId: actor.userId, isPrivileged };
  }

  private async readForActor(id: string, req?: RequestWithActor) {
    if (!this.nativeArtifactService) {
      throw new NotFoundException('NativeArtifactService is not enabled');
    }
    const { requesterId, isPrivileged } = this.resolveRequesterId(req);
    try {
      return await this.nativeArtifactService.readAuthorized(id, requesterId);
    } catch (err) {
      if (err instanceof NativeArtifactAccessDeniedError) {
        if (isPrivileged) {
          return await this.nativeArtifactService.readAuthorized(id, 'portal-user');
        }
        throw new ForbiddenException(err.message);
      }
      throw new NotFoundException(err instanceof Error ? err.message : 'Artifact not found');
    }
  }

  @Get(':id/metadata')
  async getMetadata(@Param('id') id: string, @Req() req?: RequestWithActor) {
    const { record } = await this.readForActor(id, req);
    return {
      id: record.id,
      name: record.name,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      sha256: record.sha256,
      sourceAgentId: record.sourceAgentId,
      parentArtifactIds: record.parentArtifactIds,
      createdAt: record.createdAt,
    };
  }

  @Get(':id/download')
  async download(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req?: RequestWithActor,
  ): Promise<void> {
    const { record, bytes } = await this.readForActor(id, req);
    res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
    res.setHeader('Content-Length', String(record.sizeBytes));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(record.name)}`,
    );
    res.setHeader('X-Artifact-Sha256', record.sha256);
    res.send(Buffer.from(bytes));
  }
}
