import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import { RequireRoles } from '../common/roles.decorator.js';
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
  @RequireRoles('designer', 'admin')
  async create(@Body() body: unknown) {
    return this.applicationsService.create(body);
  }

  @Post('demo-seed')
  @RequireRoles('admin')
  async seedDemoPresets() {
    return this.applicationsService.seedDemoPresets();
  }

  @Patch(':id')
  @RequireRoles('designer', 'admin')
  async update(@Param('id') id: string, @Body() body: unknown) {
    return this.applicationsService.update(id, body);
  }

  @Post(':id/publish')
  @RequireRoles('designer', 'admin')
  async publish(
    @Param('id') id: string,
    @CurrentActor() actor: RequestActor,
    @Body() body?: unknown,
  ) {
    return this.applicationsService.publish(id, actor, body);
  }

  @Post(':id/disable')
  @RequireRoles('designer', 'admin')
  async disable(@Param('id') id: string) {
    return this.applicationsService.disable(id);
  }

  @Post(':id/archive')
  @RequireRoles('designer', 'admin')
  async archive(@Param('id') id: string) {
    return this.applicationsService.archive(id);
  }

  @Post(':id/restore')
  @RequireRoles('designer', 'admin')
  async restore(@Param('id') id: string) {
    return this.applicationsService.restore(id);
  }

  @Delete(':id')
  @RequireRoles('designer', 'admin')
  async remove(@Param('id') id: string) {
    return this.applicationsService.remove(id);
  }
}
