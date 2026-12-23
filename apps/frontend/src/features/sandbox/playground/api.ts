import { studioApi } from '@/lib/api';
import { sandboxApi } from '../api';

/** Playground 模块接口薄封装：统一复用 sandboxApi / studioApi，不新增请求客户端 */
export const playgroundApi = {
  listAgents: () => sandboxApi.listAgents(),
  listModels: () => studioApi.listModels(true),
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
