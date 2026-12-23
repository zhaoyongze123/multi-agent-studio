import { Injectable } from '@nestjs/common';
import type { Model, ModelSettings } from '@openai/agents-core';
import { OpenAIChatCompletionsModel } from '@openai/agents-openai';
import OpenAI from 'openai';

export interface NativeModelConfig {
  modelId: string;
  baseUrl: string;
  apiKey: string;
  temperature?: number;
  maxTokens?: number;
  thinking?: boolean;
}

export interface ResolvedNativeModel {
  model: Model;
  modelName: string;
  baseUrl: string;
  modelSettings: ModelSettings;
}

/**
 * Native 模型适配器：只接受调用方从模型注册表解析出的显式配置，
 * 不再读取 DEEPSEEK_BASE_URL/DEEPSEEK_MODEL/DEEPSEEK_API_KEY 等供应商环境变量作为运行时配置来源。
 */
@Injectable()
export class NativeModelAdapter {
  resolveModel(override?: Partial<NativeModelConfig>): ResolvedNativeModel {
    const baseUrl = (override?.baseUrl ?? '').trim().replace(/\/+$/, '');
    const modelName = (override?.modelId ?? '').trim();
    const apiKey = (override?.apiKey ?? '').trim();

    if (!baseUrl || !modelName || !apiKey) {
      throw new Error(
        '未解析到可用的模型配置：请先在「模型管理」中启用供应商、配置 API Key 并选择可用模型',
      );
    }

    const parsedUrl = new URL(baseUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error(`Unsupported model baseUrl protocol: ${parsedUrl.protocol}`);
    }

    const client = new OpenAI({
      apiKey,
      baseURL: baseUrl,
      maxRetries: 1,
      timeout: 60_000,
    });

    const isDeepSeek = parsedUrl.hostname === 'api.deepseek.com';
    const modelSettings: ModelSettings = {
      temperature: override?.temperature ?? 0,
      ...(typeof override?.maxTokens === 'number' ? { maxTokens: override.maxTokens } : {}),
      ...(isDeepSeek && override?.thinking !== true
        ? { providerData: { thinking: { type: 'disabled' } } }
        : {}),
    };

    return {
      model: new OpenAIChatCompletionsModel(client, modelName),
      modelName,
      baseUrl,
      modelSettings,
    };
  }
}
