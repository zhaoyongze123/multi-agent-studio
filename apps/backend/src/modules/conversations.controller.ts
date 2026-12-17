import { Body, Controller, Get, Param, Post } from '@nestjs/common';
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
  async create(@Param('appId') appId: string, @Body() body: unknown) {
    return this.conversationsService.create(appId, body);
  }

  @Get('conversations/:id')
  async getWithMessages(@Param('id') id: string) {
    return this.conversationsService.getWithMessages(id);
  }

  @Post('conversations/:id/messages')
  async sendMessage(@Param('id') id: string, @Body() body: unknown) {
    return this.conversationsService.sendMessage(id, body);
  }
}
