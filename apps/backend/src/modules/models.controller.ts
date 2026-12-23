import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CreateModelDefinitionRequestSchema,
  CreateModelProviderRequestSchema,
  ModelPlaygroundRequestSchema,
  UpdateModelDefinitionRequestSchema,
  UpdateModelProviderRequestSchema,
} from '@studio/contracts';
import { z } from 'zod';
import { assertSandboxProviderEnabled } from '../adapters/provider-config.js';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import { RequireRoles } from '../common/roles.decorator.js';
import { ModelsService } from './models.service.js';

const TestModelSchema = z.object({
  modelId: z.string().min(1),
});

/**
 * 模型管理 API：供应商、模型定义与默认模型配置统一归属 model_providers/model_definitions 注册表。
 * 写操作仅允许管理员且要求当前部署具备 Native 模型管理能力（External/Workbench 模式服务端直接拒绝）。
 */
@Controller('api/models')
export class ModelsController {
  constructor(private readonly modelsService: ModelsService) {}

  @Get('providers')
  @RequireRoles('admin')
  async listProviders() {
    return this.modelsService.listProviders();
  }

  @Post('providers')
  @RequireRoles('admin')
  async createProvider(@Body() body: unknown, @CurrentActor() actor: RequestActor) {
    assertSandboxProviderEnabled();
    const parsed = CreateModelProviderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const provider = await this.modelsService.createProvider(parsed.data, actor);
    return { provider };
  }

  @Patch('providers/:id')
  @RequireRoles('admin')
  async updateProvider(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentActor() actor: RequestActor,
  ) {
    assertSandboxProviderEnabled();
    const parsed = UpdateModelProviderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const provider = await this.modelsService.updateProvider(id, parsed.data, actor);
    return { provider };
  }

  @Delete('providers/:id')
  @RequireRoles('admin')
  async deleteProvider(@Param('id') id: string, @CurrentActor() actor: RequestActor) {
    assertSandboxProviderEnabled();
    return this.modelsService.deleteProvider(id, actor);
  }

  @Post('providers/:id/test')
  @RequireRoles('admin')
  async testProvider(@Param('id') id: string, @CurrentActor() actor: RequestActor) {
    assertSandboxProviderEnabled();
    return this.modelsService.testProviderConnectivity(id, actor);
  }

  @Post('providers/:id/sync')
  @RequireRoles('admin')
  async syncProvider(@Param('id') id: string, @CurrentActor() actor: RequestActor) {
    assertSandboxProviderEnabled();
    return this.modelsService.syncProviderModels(id, actor);
  }

  @Get()
  async listModels(
    @Query('includeDisabled') includeDisabled?: string,
    @CurrentActor() actor?: RequestActor,
  ) {
    const allowDisabled = actor?.role === 'admin' && includeDisabled === 'true';
    return this.modelsService.listModels(allowDisabled);
  }

  @Post()
  @RequireRoles('admin')
  async createModel(@Body() body: unknown, @CurrentActor() actor: RequestActor) {
    assertSandboxProviderEnabled();
    const parsed = CreateModelDefinitionRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const model = await this.modelsService.createModel(parsed.data, actor);
    return { model };
  }

  @Patch(':id')
  @RequireRoles('admin')
  async updateModel(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentActor() actor: RequestActor,
  ) {
    assertSandboxProviderEnabled();
    const parsed = UpdateModelDefinitionRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const model = await this.modelsService.updateModel(id, parsed.data, actor);
    return { model };
  }

  @Delete(':id')
  @RequireRoles('admin')
  async deleteModel(@Param('id') id: string, @CurrentActor() actor: RequestActor) {
    assertSandboxProviderEnabled();
    return this.modelsService.deleteModel(id, actor);
  }

  @Post('playground')
  @RequireRoles('admin')
  async runPlayground(@Body() body: unknown, @CurrentActor() actor: RequestActor) {
    assertSandboxProviderEnabled();
    const parsed = ModelPlaygroundRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.modelsService.runPlayground(parsed.data, actor);
  }

  @Get(':id')
  async getModel(@Param('id') id: string) {
    const model = await this.modelsService.getModel(id);
    if (!model) {
      throw new NotFoundException(`Model ${id} not found`);
    }
    return { model };
  }

  @Post('test')
  @RequireRoles('admin')
  async testModel(@Body() body: unknown) {
    assertSandboxProviderEnabled();
    const parsed = TestModelSchema.safeParse(body);
    if (!parsed.success) {
      return { ok: false, modelId: '', source: 'sandbox' as const, message: '缺少 modelId' };
    }
    return this.modelsService.testModelConnectivity(parsed.data.modelId);
  }
}
