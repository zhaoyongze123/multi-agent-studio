import type { SandboxModelConfigViewDto, SaveSandboxModelPayload } from '../api';
import { SANDBOX_MODEL_FORM_DEFAULTS, type SandboxModelFormValues } from './schema';

/** DTO → 表单模型：新建使用默认值并选中白名单首个环境变量，编辑回填已有配置 */
export function toSandboxModelFormValues(
  model?: SandboxModelConfigViewDto | null,
  defaultEnvRef = '',
): SandboxModelFormValues {
  if (!model) {
    return { ...SANDBOX_MODEL_FORM_DEFAULTS, apiKeyEnvRef: defaultEnvRef };
  }
  return {
    name: model.name,
    provider: model.provider,
    baseUrl: model.baseUrl,
    modelName: model.model,
    apiKeyEnvRef: model.apiKeyEnvRef,
    temperature: String(model.temperature),
    maxTokens: model.maxTokens != null ? String(model.maxTokens) : '',
  };
}

/** 表单模型 → 保存请求：temperature 非法值回退 0.2，maxTokens 空值或非法值置为 null */
export function toSaveSandboxModelPayload(values: SandboxModelFormValues): SaveSandboxModelPayload {
  const parsedTemp = Number(values.temperature);
  const trimmedTokens = values.maxTokens.trim();
  const parsedTokens = trimmedTokens ? Number(trimmedTokens) : null;
  return {
    name: values.name.trim(),
    provider: values.provider,
    baseUrl: values.baseUrl.trim(),
    model: values.modelName.trim(),
    apiKeyEnvRef: values.apiKeyEnvRef,
    temperature: Number.isFinite(parsedTemp) ? parsedTemp : 0.2,
    maxTokens:
      parsedTokens !== null && Number.isFinite(parsedTokens) ? Math.round(parsedTokens) : null,
  };
}
