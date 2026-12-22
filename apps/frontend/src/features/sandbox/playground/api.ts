import { sandboxApi } from '../api';

/** Playground 模块接口薄封装：统一复用 features/sandbox/api 的 sandboxApi，不新增请求客户端 */
export const playgroundApi = {
  listAgents: () => sandboxApi.listAgents(),
  listModels: () => sandboxApi.listModels(),
  listSkills: () => sandboxApi.listSkills(),
  createSession: (agentId: string) => sandboxApi.createPlaygroundSession(agentId),
  deleteSession: (sessionId: string) => sandboxApi.deletePlaygroundSession(sessionId),
  sendMessage: (sessionId: string, content: string) =>
    sandboxApi.sendPlaygroundMessage(sessionId, content),
  cancelTurn: (sessionId: string) => sandboxApi.cancelPlaygroundTurn(sessionId),
};

export type {
  PlaygroundMessageDto,
  PlaygroundSessionDto,
  PlaygroundStreamEvent,
  PlaygroundToolTraceDto,
} from '../api';
