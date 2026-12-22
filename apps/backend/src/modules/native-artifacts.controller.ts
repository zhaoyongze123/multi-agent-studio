import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Optional,
  Param,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  NativeArtifactAccessDeniedError,
  NativeArtifactService,
} from '../runtime/agent/native/artifact-storage.service.js';

@Controller('api/native/artifacts')
export class NativeArtifactsController {
  constructor(
    @Optional() private readonly nativeArtifactService?: NativeArtifactService,
  ) {}

  @Get(':id/metadata')
  async getMetadata(@Param('id') id: string) {
    if (!this.nativeArtifactService) {
      throw new NotFoundException('NativeArtifactService is not enabled');
    }
    try {
      const { record } = await this.nativeArtifactService.readAuthorized(id, 'portal-user');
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
    } catch (err) {
      if (err instanceof NativeArtifactAccessDeniedError) {
        throw new ForbiddenException(err.message);
      }
      throw new NotFoundException(err instanceof Error ? err.message : 'Artifact not found');
    }
  }

  @Get(':id/download')
  async download(@Param('id') id: string, @Res() res: Response): Promise<void> {
    if (!this.nativeArtifactService) {
      throw new NotFoundException('NativeArtifactService is not enabled');
    }
    try {
      const { record, bytes } = await this.nativeArtifactService.readAuthorized(
        id,
        'portal-user',
      );
      res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
      res.setHeader('Content-Length', String(record.sizeBytes));
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(record.name)}`,
      );
      res.setHeader('X-Artifact-Sha256', record.sha256);
      res.send(Buffer.from(bytes));
    } catch (err) {
      if (err instanceof NativeArtifactAccessDeniedError) {
        throw new ForbiddenException(err.message);
      }
      throw new NotFoundException(err instanceof Error ? err.message : 'Artifact not found');
    }
  }
}
