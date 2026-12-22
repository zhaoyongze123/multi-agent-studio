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
import { ModelsService } from './models.service.js';

const TestModelSchema = z.object({
  modelId: z.string().min(1),
});

@Controller('api/models')
export class ModelsController {
  constructor(private readonly modelsService: ModelsService) {}

  @Get('providers')
  async listProviders() {
    return this.modelsService.listProviders();
  }

  @Post('providers')
  async createProvider(@Body() body: unknown) {
    const parsed = CreateModelProviderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const provider = await this.modelsService.createProvider(parsed.data);
    return { provider };
  }

  @Patch('providers/:id')
  async updateProvider(@Param('id') id: string, @Body() body: unknown) {
    const parsed = UpdateModelProviderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const provider = await this.modelsService.updateProvider(id, parsed.data);
    return { provider };
  }

  @Delete('providers/:id')
  async deleteProvider(@Param('id') id: string) {
    return this.modelsService.deleteProvider(id);
  }

  @Post('providers/:id/test')
  async testProvider(@Param('id') id: string) {
    return this.modelsService.testProviderConnectivity(id);
  }

  @Post('providers/:id/sync')
  async syncProvider(@Param('id') id: string) {
    return this.modelsService.syncProviderModels(id);
  }

  @Get()
  async listModels(@Query('includeDisabled') includeDisabled?: string) {
    return this.modelsService.listModels(includeDisabled === 'true');
  }

  @Post()
  async createModel(@Body() body: unknown) {
    const parsed = CreateModelDefinitionRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const model = await this.modelsService.createModel(parsed.data);
    return { model };
  }

  @Patch(':id')
  async updateModel(@Param('id') id: string, @Body() body: unknown) {
    const parsed = UpdateModelDefinitionRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const model = await this.modelsService.updateModel(id, parsed.data);
    return { model };
  }

  @Delete(':id')
  async deleteModel(@Param('id') id: string) {
    return this.modelsService.deleteModel(id);
  }

  @Post('playground')
  async runPlayground(@Body() body: unknown) {
    const parsed = ModelPlaygroundRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.modelsService.runPlayground(parsed.data);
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
  async testModel(@Body() body: unknown) {
    const parsed = TestModelSchema.safeParse(body);
    if (!parsed.success) {
      return { ok: false, modelId: '', source: 'sandbox' as const, message: '缺少 modelId' };
    }
    return this.modelsService.testModelConnectivity(parsed.data.modelId);
  }
}
