import type { ModelBrand, ModelProviderProtocol } from '@studio/contracts';

/** 模型供应商协议选项（值与 contracts 的 ModelProviderProtocol 对齐） */
export const PROVIDER_PROTOCOL_OPTIONS: Array<{ value: ModelProviderProtocol; label: string }> = [
  { value: 'openai-compatible', label: 'OpenAI Compatible' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'google', label: 'Google Gemini' },
];

export const MODEL_BRAND_OPTIONS: Array<{ value: ModelBrand; label: string }> = [
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'google', label: 'Google' },
  { value: 'qwen', label: 'Qwen' },
  { value: 'custom', label: '自定义' },
];

export const DEFAULT_CONTEXT_WINDOW = '65536';
export const DEFAULT_TEMPERATURE = '0.2';
export const DEFAULT_MAX_TOKENS = '4096';

export const PROVIDER_FORM_REQUIRED_ERROR = '请填写供应商名称与 Base URL';
export const MODEL_FORM_REQUIRED_ERROR = '请填写模型名称与模型标识';

export interface ModelProviderFormValues {
  name: string;
  protocol: ModelProviderProtocol;
  baseUrl: string;
  apiKeyEnvRef: string;
  apiKey: string;
}

export interface ModelFormValues {
  providerId: string;
  modelId: string;
  name: string;
  brand: ModelBrand;
  contextWindow: string;
  vision: boolean;
  tools: boolean;
  reasoning: boolean;
  structuredOutput: boolean;
  temperature: string;
  maxTokens: string;
  enabled: boolean;
  isDefault: boolean;
}

export function isProviderFormValid(values: ModelProviderFormValues): boolean {
  return Boolean(values.name.trim() && values.baseUrl.trim());
}

export function isModelFormValid(values: ModelFormValues): boolean {
  return Boolean(values.providerId.trim() && values.modelId.trim() && values.name.trim());
}
