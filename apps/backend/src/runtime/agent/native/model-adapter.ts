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

@Injectable()
export class NativeModelAdapter {
  resolveModel(override?: Partial<NativeModelConfig>): ResolvedNativeModel {
    const baseUrl = (
      override?.baseUrl?.trim() ||
      process.env.DEEPSEEK_BASE_URL?.trim() ||
      'https://api.deepseek.com'
    ).replace(/\/+$/, '');

    const parsedUrl = new URL(baseUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error(`Unsupported model baseUrl protocol: ${parsedUrl.protocol}`);
    }

    const modelName =
      override?.modelId?.trim() ||
      process.env.DEEPSEEK_MODEL?.trim() ||
      'deepseek-flash';

    const apiKey =
      override?.apiKey?.trim() ||
      process.env.DEEPSEEK_API_KEY?.trim() ||
      '';
    if (!apiKey) {
      throw new Error('Model API key is not configured for NativeModelAdapter');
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
