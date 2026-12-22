import { sandboxApi, type SaveSandboxAgentPayload } from '../api';

/** Sandbox Agent 模块接口薄封装：统一复用 features/sandbox/api 的 sandboxApi，不新增请求客户端 */
export const sandboxAgentsApi = {
  listAgents: () => sandboxApi.listAgents(),
  listModels: () => sandboxApi.listModels(),
  listSkills: () => sandboxApi.listSkills(),
  listConnectors: () => sandboxApi.listConnectors(),
  createAgent: (payload: SaveSandboxAgentPayload) => sandboxApi.createAgent(payload),
  updateAgent: (id: string, payload: Partial<SaveSandboxAgentPayload>) =>
    sandboxApi.updateAgent(id, payload),
  deleteAgent: (id: string) => sandboxApi.deleteAgent(id),
  publishAgent: (id: string, note?: string) => sandboxApi.publishAgent(id, note),
  disableAgent: (id: string) => sandboxApi.disableAgent(id),
  archiveAgent: (id: string) => sandboxApi.archiveAgent(id),
  restoreAgent: (id: string) => sandboxApi.restoreAgent(id),
};
