import { useQuery } from '@tanstack/react-query';
import { studioApi, type ProviderCapabilitiesDto } from '@/lib/api';

const DEFAULT_CAPABILITIES: ProviderCapabilitiesDto = {
  provider: 'workbench',
  providerDisplayName: 'Workbench',
  sandboxEnabled: false,
  canManageAgents: false,
  canManageModels: false,
  canManageSkills: false,
  canManageConnectors: false,
  canUsePlayground: false,
  workbenchReady: false,
  supportsActionPublish: true,
  supportsRemoteCancel: false,
  supportsToolStream: false,
  allowedApiKeyEnvRefs: ['DEEPSEEK_API_KEY', 'OPENAI_API_KEY', 'SANDBOX_MODEL_API_KEY'],
  defaultModel: 'deepseek-flash',
};

/**
 * 从后端 `/api/system/status` 权威获取当前 Agent Provider 能力。
 * Sandbox 入口与路由可见性严格由服务端返回决定，而不是仅靠前端环境变量判断。
 */
export function useProviderCapabilities() {
  const query = useQuery({
    queryKey: ['system-status'],
    queryFn: studioApi.getSystemStatus,
    staleTime: 15_000,
  });

  const capabilities = query.data?.providerCapabilities ?? DEFAULT_CAPABILITIES;

  return {
    capabilities,
    provider: capabilities.provider,
    sandboxEnabled: capabilities.sandboxEnabled,
    sandboxEditable: capabilities.canManageAgents,
    workbenchReady: capabilities.workbenchReady,
    defaultModel: capabilities.defaultModel ?? 'deepseek-flash',
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}
