import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApplicationsService } from './applications.service.js';

@Controller('api/applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Get()
  async list(@Query('status') status?: string) {
    const items = await this.applicationsService.list(status);
    return { applications: items };
  }

  @Get(':id')
  async getById(@Param('id') id: string) {
    return this.applicationsService.getById(id);
  }

  @Post()
  async create(@Body() body: unknown) {
    return this.applicationsService.create(body);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    return this.applicationsService.update(id, body);
  }
}
