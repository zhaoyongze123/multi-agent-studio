import crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Response } from 'express';
import { RequireRoles } from '../common/roles.decorator.js';
import type { StudioDb } from '../db/client.js';
import { avatarAssets } from '../db/schema.js';
import { STUDIO_DB } from './studio.tokens.js';

@Controller('api/assets')
export class AssetsController {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  @Post('avatars')
  @HttpCode(201)
  @RequireRoles('designer', 'admin')
  async uploadAvatar(@Body() body: unknown) {
    const dataUrl = String((body as { dataUrl?: string } | null)?.dataUrl ?? '').trim();
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      throw new BadRequestException('仅支持 PNG、JPEG 或 WebP 格式的图片头像');
    }
    const mimeType = match[1]!;
    const dataBase64 = match[2]!;
    const buffer = Buffer.from(dataBase64, 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > 1_000_000) {
      throw new BadRequestException('头像图片大小须在 1MB 以内');
    }

    const id = `av_${crypto.randomUUID().slice(0, 12)}`;
    await this.db.insert(avatarAssets).values({
      id,
      mimeType,
      dataBase64,
      sizeBytes: buffer.byteLength,
    });

    return {
      assetId: id,
      url: `/api/assets/avatars/${id}`,
      mimeType,
      sizeBytes: buffer.byteLength,
    };
  }

  @Get('avatars/:id')
  async getAvatar(@Param('id') id: string, @Res() res: Response) {
    const [row] = await this.db
      .select()
      .from(avatarAssets)
      .where(eq(avatarAssets.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Avatar asset ${id} not found`);
    }

    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(Buffer.from(row.dataBase64, 'base64'));
  }
}
