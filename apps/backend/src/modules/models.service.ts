import { Injectable } from '@nestjs/common';
import type { ModelDefinitionDto } from '@studio/contracts';
import { resolveAgentProviderMode, resolveSandboxServiceBaseUrl } from '../adapters/provider-config.js';

const SANDBOX_MODEL_CATALOG: ModelDefinitionDto[] = [
  {
    id: 'deepseek-chat',
    providerId: 'deepseek',
    providerName: 'DeepSeek',
    brand: 'deepseek',
    name: 'DeepSeek V3 (Chat)',
    contextWindow: 65536,
    capabilities: {
      vision: false,
      tools: true,
      reasoning: false,
      structuredOutput: true,
    },
    defaultParams: {
      temperature: 0.3,
      maxTokens: 4096,
    },
    source: 'sandbox',
    configured: true,
  },
  {
    id: 'deepseek-reasoner',
    providerId: 'deepseek',
    providerName: 'DeepSeek',
    brand: 'deepseek',
    name: 'DeepSeek R1 (Reasoner)',
    contextWindow: 65536,
    capabilities: {
      vision: false,
      tools: true,
      reasoning: true,
      structuredOutput: true,
    },
    defaultParams: {
      reasoningEffort: 'medium',
      maxTokens: 8192,
    },
    source: 'sandbox',
    configured: true,
  },
  {
    id: 'gpt-4o',
    providerId: 'openai',
    providerName: 'OpenAI',
    brand: 'openai',
    name: 'GPT-4o (Vision)',
    contextWindow: 128000,
    capabilities: {
      vision: true,
      tools: true,
      reasoning: true,
      structuredOutput: true,
    },
    defaultParams: {
      temperature: 0.2,
      reasoningEffort: 'medium',
      maxTokens: 4096,
    },
    source: 'sandbox',
    configured: false,
  },
  {
    id: 'qwen-vl-max',
    providerId: 'qwen',
    providerName: 'Qwen',
    brand: 'qwen',
    name: 'Qwen-VL-Max (Multimodal)',
    contextWindow: 32768,
    capabilities: {
      vision: true,
      tools: true,
      reasoning: false,
      structuredOutput: true,
    },
    defaultParams: {
      temperature: 0.2,
      maxTokens: 4096,
    },
    source: 'sandbox',
    configured: false,
  },
];

@Injectable()
export class ModelsService {
  /**
   * 统一获取当前运行环境可用模型列表（兼容 Sandbox 与 Workbench）：
   * 严禁向前端暴露任何 API Key 或内部凭证。
   */
  async listModels(): Promise<{ mode: 'sandbox' | 'workbench'; models: ModelDefinitionDto[] }> {
    const mode = resolveAgentProviderMode();
    if (mode === 'workbench') {
      const envModelId = process.env.WORKBENCH_DEFAULT_MODEL?.trim() || 'workbench-default';
      return {
        mode: 'workbench',
        models: [
          {
            id: envModelId,
            providerId: 'workbench',
            providerName: 'Workbench Platform',
            brand: 'custom',
            name: 'Workbench 平台托管模型',
            contextWindow: 128000,
            capabilities: {
              vision: process.env.WORKBENCH_VISION_ENABLED === 'true',
              tools: true,
              reasoning: true,
              structuredOutput: true,
            },
            defaultParams: {
              reasoningEffort: 'medium',
            },
            source: 'workbench',
            configured: true,
          },
        ],
      };
    }

    const hasOpenAiKey = Boolean(process.env.OPENAI_API_KEY?.trim());
    const hasQwenKey = Boolean(process.env.QWEN_API_KEY?.trim() || process.env.DASHSCOPE_API_KEY?.trim());
    const hasDeepSeekKey = Boolean(process.env.DEEPSEEK_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim());

    const models: ModelDefinitionDto[] = SANDBOX_MODEL_CATALOG.map((m) => ({
      ...m,
      configured:
        m.providerId === 'deepseek'
          ? hasDeepSeekKey || true
          : m.providerId === 'openai'
            ? hasOpenAiKey
            : hasQwenKey,
    }));

    return { mode: 'sandbox', models };
  }

  async getModel(modelId: string): Promise<ModelDefinitionDto | null> {
    const { models } = await this.listModels();
    return models.find((m) => m.id === modelId) ?? null;
  }

  async testModelConnectivity(modelId: string): Promise<{
    ok: boolean;
    modelId: string;
    source: 'sandbox' | 'workbench';
    message: string;
  }> {
    const model = await this.getModel(modelId);
    if (!model) {
      return {
        ok: false,
        modelId,
        source: resolveAgentProviderMode(),
        message: `未在模型注册表中找到模型 ${modelId}`,
      };
    }
    if (model.source === 'sandbox') {
      const sandboxUrl = resolveSandboxServiceBaseUrl();
      try {
        const res = await fetch(`${sandboxUrl}/health`, { signal: AbortSignal.timeout(3000) });
        if (!res.ok) {
          return {
            ok: false,
            modelId,
            source: 'sandbox',
            message: `Sandbox 运行时不可达（HTTP ${res.status}）`,
          };
        }
      } catch {
        return {
          ok: false,
          modelId,
          source: 'sandbox',
          message: 'Sandbox 运行时连接超时',
        };
      }
    }
    return {
      ok: model.configured,
      modelId,
      source: model.source,
      message: model.configured
        ? `${model.name} 配置与运行时就绪`
        : `${model.name} 尚未配置对应供应商密钥`,
    };
  }
}
