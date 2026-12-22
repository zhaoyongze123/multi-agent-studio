import type { ModelProviderProtocol, ReasoningEffort } from '@studio/contracts';

/** 模型供应商协议选项（值与 contracts 的 ModelProviderProtocol 对齐） */
export const PROVIDER_PROTOCOL_OPTIONS: Array<{ value: ModelProviderProtocol; label: string }> = [
  { value: 'openai-compatible', label: 'OpenAI Compatible' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'google', label: 'Google Gemini' },
];

/** Playground 思考程度选项 */
export const REASONING_EFFORT_OPTIONS: Array<{ value: ReasoningEffort; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export const DEFAULT_PROVIDER_API_KEY_ENV_REF = 'CUSTOM_API_KEY';
export const DEFAULT_CONTEXT_WINDOW = '65536';
export const DEFAULT_PLAYGROUND_TEMPERATURE = '0.3';
export const DEFAULT_PLAYGROUND_MAX_TOKENS = '1024';

export const PROVIDER_FORM_REQUIRED_ERROR = '请填写供应商名称和 Base URL';
export const PLAYGROUND_PROMPT_REQUIRED_ERROR = '请输入调试指令';

export interface ModelProviderFormValues {
  name: string;
  protocol: ModelProviderProtocol;
  baseUrl: string;
  apiKeyEnvRef: string;
  apiKey: string;
}

export interface ModelCapabilityFormValues {
  name: string;
  contextWindow: string;
  vision: boolean;
  tools: boolean;
  reasoning: boolean;
  structuredOutput: boolean;
}

export interface ModelPlaygroundFormValues {
  modelId: string;
  systemPrompt: string;
  prompt: string;
  temperature: string;
  maxTokens: string;
  reasoningEffort: ReasoningEffort;
}

/** 供应商表单最小校验：保持原页面语义，仅要求名称与 Base URL 非空 */
export function isProviderFormValid(values: ModelProviderFormValues): boolean {
  return Boolean(values.name.trim() && values.baseUrl.trim());
}
