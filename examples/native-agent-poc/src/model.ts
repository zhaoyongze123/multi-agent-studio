import fs from 'node:fs';
import path from 'node:path';
import { Runner, type ModelSettings } from '@openai/agents-core';
import { OpenAIChatCompletionsModel } from '@openai/agents-openai';
import OpenAI from 'openai';

const ENV_FILE_PATH = path.resolve(import.meta.dirname, '../../../.env');

let envLoaded = false;

export function ensureEnvLoaded(): void {
  if (envLoaded) return;
  envLoaded = true;
  if (!process.env.DEEPSEEK_API_KEY && fs.existsSync(ENV_FILE_PATH)) {
    process.loadEnvFile(ENV_FILE_PATH);
  }
}

export function getDeepSeekConfig(): {
  baseUrl: string;
  modelName: string;
  apiKey: string;
} {
  ensureEnvLoaded();
  const baseUrl = process.env.DEEPSEEK_BASE_URL?.trim() || 'https://api.deepseek.com';
  const modelName = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash';
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY is missing in environment or .env');
  }
  return { baseUrl, modelName, apiKey };
}

export function createDeepSeekModel(): {
  model: OpenAIChatCompletionsModel;
  modelName: string;
  baseUrl: string;
} {
  const { baseUrl, modelName, apiKey } = getDeepSeekConfig();
  const client = new OpenAI({
    apiKey,
    baseURL: baseUrl,
    maxRetries: 1,
    timeout: 60_000,
  });
  return {
    model: new OpenAIChatCompletionsModel(client, modelName),
    modelName,
    baseUrl,
  };
}

export function createModelSettings(options?: {
  thinking?: boolean;
  temperature?: number;
  baseUrl?: string;
}): ModelSettings {
  const baseUrl = options?.baseUrl ?? getDeepSeekConfig().baseUrl;
  const isDeepSeek = new URL(baseUrl).hostname === 'api.deepseek.com';
  return {
    temperature: options?.temperature ?? 0,
    ...(isDeepSeek && options?.thinking !== true
      ? { providerData: { thinking: { type: 'disabled' } } }
      : {}),
  };
}

export function createRunner(): Runner {
  return new Runner({
    tracingDisabled: true,
    traceIncludeSensitiveData: false,
  });
}
