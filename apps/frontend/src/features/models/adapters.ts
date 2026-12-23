import type {
  CreateModelDefinitionRequest,
  CreateModelProviderRequest,
  ModelDefinitionDto,
  ModelProviderDto,
  UpdateModelDefinitionRequest,
  UpdateModelProviderRequest,
} from '@studio/contracts';
import {
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_TOKENS,
  DEFAULT_TEMPERATURE,
  type ModelFormValues,
  type ModelProviderFormValues,
} from './schema';

/** 新建供应商表单默认值 */
export function createEmptyProviderForm(): ModelProviderFormValues {
  return {
    name: '',
    protocol: 'openai-compatible',
    baseUrl: '',
    logo: '',
    apiKeyEnvRef: '',
    apiKey: '',
  };
}

/** DTO → 供应商配置表单：密钥不回显，留空表示保持不变 */
export function toProviderFormValues(provider: ModelProviderDto): ModelProviderFormValues {
  return {
    name: provider.name,
    protocol: provider.protocol,
    baseUrl: provider.baseUrl,
    logo: provider.logo ?? '',
    apiKeyEnvRef: provider.apiKeyEnvRef,
    apiKey: '',
  };
}

/** 表单 → 创建供应商请求：密钥仅提交给服务端加密存储 */
export function toCreateProviderRequest(
  values: ModelProviderFormValues,
): CreateModelProviderRequest {
  const apiKey = values.apiKey.trim();
  return {
    name: values.name.trim(),
    protocol: values.protocol,
    baseUrl: values.baseUrl.trim(),
    logo: values.logo.trim(),
    apiKeyEnvRef: values.apiKeyEnvRef.trim(),
    assetKind: 'user',
    ...(apiKey ? { apiKey } : {}),
  };
}

/** 表单 → 更新供应商请求：编辑时允许清空环境变量引用，密钥留空保持原值 */
export function toUpdateProviderRequest(
  values: ModelProviderFormValues,
): UpdateModelProviderRequest {
  const apiKey = values.apiKey.trim();
  return {
    name: values.name.trim(),
    protocol: values.protocol,
    baseUrl: values.baseUrl.trim(),
    logo: values.logo.trim(),
    apiKeyEnvRef: values.apiKeyEnvRef.trim(),
    ...(apiKey ? { apiKey } : {}),
  };
}

export function createEmptyModelForm(providerId = ''): ModelFormValues {
  return {
    providerId,
    modelId: '',
    name: '',
    brand: 'custom',
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    vision: false,
    tools: true,
    reasoning: false,
    structuredOutput: true,
    temperature: DEFAULT_TEMPERATURE,
    maxTokens: DEFAULT_MAX_TOKENS,
    enabled: true,
    isDefault: false,
  };
}

export function toModelFormValues(model: ModelDefinitionDto): ModelFormValues {
  return {
    providerId: model.providerId,
    modelId: model.modelId,
    name: model.name,
    brand: model.brand,
    contextWindow: String(model.contextWindow),
    vision: model.capabilities.vision,
    tools: model.capabilities.tools,
    reasoning: model.capabilities.reasoning,
    structuredOutput: model.capabilities.structuredOutput,
    temperature:
      typeof model.defaultParams?.temperature === 'number'
        ? String(model.defaultParams.temperature)
        : DEFAULT_TEMPERATURE,
    maxTokens:
      typeof model.defaultParams?.maxTokens === 'number'
        ? String(model.defaultParams.maxTokens)
        : DEFAULT_MAX_TOKENS,
    enabled: model.enabled,
    isDefault: model.isDefault,
  };
}

function buildDefaultParams(values: ModelFormValues): ModelDefinitionDto['defaultParams'] {
  const temperature = Number(values.temperature);
  const maxTokens = Number(values.maxTokens);
  return {
    ...(Number.isFinite(temperature) && temperature >= 0 && temperature <= 2
      ? { temperature }
      : {}),
    ...(Number.isFinite(maxTokens) && maxTokens > 0 ? { maxTokens: Math.round(maxTokens) } : {}),
  };
}

export function toCreateModelRequest(values: ModelFormValues): CreateModelDefinitionRequest {
  return {
    providerId: values.providerId,
    modelId: values.modelId.trim(),
    name: values.name.trim(),
    brand: values.brand,
    contextWindow: Math.max(1024, Number(values.contextWindow) || 65536),
    capabilities: {
      vision: values.vision,
      tools: values.tools,
      reasoning: values.reasoning,
      structuredOutput: values.structuredOutput,
    },
    defaultParams: buildDefaultParams(values),
    enabled: values.enabled,
    isDefault: values.isDefault,
    assetKind: 'user',
  };
}

export function toUpdateModelRequest(values: ModelFormValues): UpdateModelDefinitionRequest {
  return {
    modelId: values.modelId.trim(),
    name: values.name.trim(),
    brand: values.brand,
    contextWindow: Math.max(1024, Number(values.contextWindow) || 65536),
    capabilities: {
      vision: values.vision,
      tools: values.tools,
      reasoning: values.reasoning,
      structuredOutput: values.structuredOutput,
    },
    defaultParams: buildDefaultParams(values),
    enabled: values.enabled,
    isDefault: values.isDefault,
  };
}
