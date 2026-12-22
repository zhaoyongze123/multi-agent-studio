import type { SandboxModelConfigViewDto } from '../api';

export type SandboxModelProvider = SandboxModelConfigViewDto['provider'];

export const SANDBOX_MODEL_PROVIDER_OPTIONS: Array<{
  value: SandboxModelProvider;
  label: string;
}> = [
  { value: 'deepseek', label: 'deepseek' },
  { value: 'openai-compatible', label: 'openai-compatible' },
];

export interface SandboxModelFormValues {
  name: string;
  provider: SandboxModelProvider;
  baseUrl: string;
  modelName: string;
  apiKeyEnvRef: string;
  temperature: string;
  maxTokens: string;
}

export const SANDBOX_MODEL_FORM_DEFAULTS: SandboxModelFormValues = {
  name: '',
  provider: 'deepseek',
  baseUrl: '',
  modelName: '',
  apiKeyEnvRef: '',
  temperature: '0.2',
  maxTokens: '2048',
};

/** 必填项校验：与表单提交按钮禁用条件保持一致 */
export function isSandboxModelFormSubmittable(values: SandboxModelFormValues): boolean {
  return Boolean(values.name.trim() && values.modelName.trim() && values.baseUrl.trim());
}
