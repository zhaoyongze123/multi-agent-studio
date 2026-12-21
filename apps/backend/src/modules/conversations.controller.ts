import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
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
  async sendMessage(@Param('id') id: string, @Body() body: unknown) {
    return this.conversationsService.sendMessage(id, body);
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
}
