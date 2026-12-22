import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { ModelsService } from './models.service.js';

const TestModelSchema = z.object({
  modelId: z.string().min(1),
});

@Controller('api/models')
export class ModelsController {
  constructor(private readonly modelsService: ModelsService) {}

  @Get()
  async listModels() {
    return this.modelsService.listModels();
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
