import type {
  CreateModelProviderRequest,
  ModelDefinitionDto,
  ModelPlaygroundRequest,
  ModelProviderDto,
  UpdateModelDefinitionRequest,
  UpdateModelProviderRequest,
} from '@studio/contracts';
import {
  DEFAULT_PLAYGROUND_MAX_TOKENS,
  DEFAULT_PLAYGROUND_TEMPERATURE,
  DEFAULT_PROVIDER_API_KEY_ENV_REF,
  type ModelCapabilityFormValues,
  type ModelPlaygroundFormValues,
  type ModelProviderFormValues,
} from './schema';

/** 新建供应商表单默认值 */
export function createEmptyProviderForm(): ModelProviderFormValues {
  return {
    name: '',
    protocol: 'openai-compatible',
    baseUrl: '',
    apiKeyEnvRef: '',
    apiKey: '',
  };
}

/** DTO → 供应商编辑表单：本地密钥不回显，留空表示保持不变 */
export function toProviderFormValues(provider: ModelProviderDto): ModelProviderFormValues {
  return {
    name: provider.name,
    protocol: provider.protocol,
    baseUrl: provider.baseUrl,
    apiKeyEnvRef: provider.apiKeyEnvRef,
    apiKey: '',
  };
}

/** 表单 → 创建供应商请求：未填环境变量引用时回退默认引用名 */
export function toCreateProviderRequest(
  values: ModelProviderFormValues,
): CreateModelProviderRequest {
  const apiKey = values.apiKey.trim();
  return {
    name: values.name.trim(),
    protocol: values.protocol,
    baseUrl: values.baseUrl.trim(),
    apiKeyEnvRef: values.apiKeyEnvRef.trim() || DEFAULT_PROVIDER_API_KEY_ENV_REF,
    ...(apiKey ? { apiKey } : {}),
  };
}

/** 表单 → 更新供应商请求：编辑时允许清空环境变量引用 */
export function toUpdateProviderRequest(
  values: ModelProviderFormValues,
): UpdateModelProviderRequest {
  const apiKey = values.apiKey.trim();
  return {
    name: values.name.trim(),
    protocol: values.protocol,
    baseUrl: values.baseUrl.trim(),
    apiKeyEnvRef: values.apiKeyEnvRef.trim(),
    ...(apiKey ? { apiKey } : {}),
  };
}

/** DTO → 模型能力编辑表单 */
export function toModelCapabilityFormValues(model: ModelDefinitionDto): ModelCapabilityFormValues {
  return {
    name: model.name,
    contextWindow: String(model.contextWindow),
    vision: model.capabilities.vision,
    tools: model.capabilities.tools,
    reasoning: model.capabilities.reasoning,
    structuredOutput: model.capabilities.structuredOutput,
  };
}

/** 表单 → 更新模型能力请求：名称留空回退原名称，上下文窗口下限 1024 */
export function toUpdateModelRequest(
  model: ModelDefinitionDto,
  values: ModelCapabilityFormValues,
): UpdateModelDefinitionRequest {
  return {
    name: values.name.trim() || model.name,
    contextWindow: Math.max(1024, Number(values.contextWindow) || 65536),
    capabilities: {
      vision: values.vision,
      tools: values.tools,
      reasoning: values.reasoning,
      structuredOutput: values.structuredOutput,
    },
  };
}

/** Playground 表单默认值 */
export function createDefaultPlaygroundForm(): ModelPlaygroundFormValues {
  return {
    modelId: '',
    systemPrompt: '',
    prompt: '',
    temperature: DEFAULT_PLAYGROUND_TEMPERATURE,
    maxTokens: DEFAULT_PLAYGROUND_MAX_TOKENS,
    reasoningEffort: 'medium',
  };
}

/** 表单 → Playground 请求：仅支持推理的模型附带 reasoningEffort，非法数值回退默认值 */
export function toPlaygroundRequest(
  model: ModelDefinitionDto,
  values: ModelPlaygroundFormValues,
): ModelPlaygroundRequest {
  return {
    modelId: model.id,
    systemPrompt: values.systemPrompt.trim() || undefined,
    prompt: values.prompt.trim(),
    temperature: Number.isFinite(Number(values.temperature)) ? Number(values.temperature) : 0.3,
    maxTokens: Number.isFinite(Number(values.maxTokens)) ? Number(values.maxTokens) : 1024,
    ...(model.capabilities.reasoning ? { reasoningEffort: values.reasoningEffort } : {}),
  };
}

/** 模型列表关键字过滤：匹配名称、ID 与供应商名称 */
export function filterModels(models: ModelDefinitionDto[], keyword: string): ModelDefinitionDto[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return models;
  return models.filter(
    (m) =>
      m.name.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q) ||
      m.providerName.toLowerCase().includes(q),
  );
}
