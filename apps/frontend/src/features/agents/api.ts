import { studioApi, type AgentItem } from '@/lib/api';

/** Agent 目录接口薄封装：复用 studioApi，只读发现当前 Provider 的 Agent */
export const agentsApi = {
  list: (): Promise<{ agents: AgentItem[]; source: string }> => studioApi.listAgents(),
};
