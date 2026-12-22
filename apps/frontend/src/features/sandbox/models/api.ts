import { sandboxApi, type SandboxModelConfigViewDto, type SaveSandboxModelPayload } from '../api';

export type { SandboxModelConfigViewDto, SaveSandboxModelPayload };

/** 模型配置资源接口薄封装：统一复用 sandboxApi，不新增第二套请求客户端 */
export const sandboxModelsApi = {
  list: (): Promise<{ models: SandboxModelConfigViewDto[]; allowedApiKeyEnvRefs: string[] }> =>
    sandboxApi.listModels(),
  create: (payload: SaveSandboxModelPayload) => sandboxApi.createModel(payload),
  update: (id: string, payload: Partial<SaveSandboxModelPayload>) =>
    sandboxApi.updateModel(id, payload),
  remove: (id: string) => sandboxApi.deleteModel(id),
};
