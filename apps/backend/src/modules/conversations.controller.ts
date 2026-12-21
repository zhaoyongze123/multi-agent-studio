import { Body, Controller, Delete, Get, Param, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import { ConversationsService } from './conversations.service.js';

@Controller('api')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get('applications/:appId/conversations')
  async listByApplication(@Param('appId') appId: string) {
    const items = await this.conversationsService.listByApplication(appId);
    return { conversations: items };
  }

  @Post('applications/:appId/conversations')
  async create(
    @Param('appId') appId: string,
    @Body() body: unknown,
    @CurrentActor() actor: RequestActor,
  ) {
    return this.conversationsService.create(appId, body, actor.userId);
  }

  @Get('conversations/:id')
  async getWithMessages(@Param('id') id: string) {
    return this.conversationsService.getWithMessages(id);
  }

  @Patch('conversations/:id')
  async rename(@Param('id') id: string, @Body() body: unknown) {
    return this.conversationsService.renameConversation(id, body);
  }

  @Delete('conversations/:id')
  async remove(@Param('id') id: string) {
    return this.conversationsService.deleteConversation(id);
  }

  @Post('conversations/:id/messages')
  async sendMessage(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentActor() actor: RequestActor,
  ) {
    return this.conversationsService.sendMessage(id, body, actor);
  }

  @Post('conversations/:id/runs/:runId/resummarize')
  async resummarizeRun(
    @Param('id') id: string,
    @Param('runId') runId: string,
    @CurrentActor() actor: RequestActor,
  ) {
    return this.conversationsService.resummarizeRun(id, runId, actor);
  }

  @Post('conversations/:id/cancel-turn')
  async cancelTurn(@Param('id') id: string) {
    return this.conversationsService.cancelTurn(id);
  }

  @Get('conversations/:id/stream')
  async streamEvents(@Param('id') id: string, @Res() res: Response) {
    await this.conversationsService.assertConversationExists(id);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(': connected\n\n');

    const unsubscribe = this.conversationsService.subscribeConversationEvents(id, (ev) => {
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15_000);

    res.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }

  @Post('conversations/:id/messages/:messageId/feedback')
  async setMessageFeedback(
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body() body: unknown,
  ) {
    return this.conversationsService.setMessageFeedback(id, messageId, body);
  }

  @Get('conversations/:id/attachments')
  async listAttachments(@Param('id') id: string) {
    const attachments = await this.conversationsService.listAttachments(id);
    return { attachments };
  }

  @Post('conversations/:id/attachments')
  async uploadAttachment(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentActor() actor: RequestActor,
  ) {
    return this.conversationsService.uploadAttachment(id, body, actor.userId);
  }

  @Get('conversations/:id/attachments/:attachmentId')
  async getAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.conversationsService.getAttachment(id, attachmentId);
  }

  @Get('conversations/:id/attachments/:attachmentId/download')
  async downloadAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Res() res: Response,
  ) {
    const file = await this.conversationsService.getAttachmentBinary(id, attachmentId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    );
    res.setHeader('Content-Length', String(file.buffer.byteLength));
    res.send(file.buffer);
  }
}
