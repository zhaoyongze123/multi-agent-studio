import type {
  CreateModelDefinitionRequest,
  CreateModelProviderRequest,
  ModelDefinitionDto,
  ModelProviderDto,
  UpdateModelDefinitionRequest,
  UpdateModelProviderRequest,
} from '@studio/contracts';
import { studioApi } from '@/lib/api';

/** 模型管理资源接口薄封装：复用 studioApi，不新增第二套请求客户端 */
export const modelsApi = {
  listProviders: (): Promise<{ mode: 'sandbox' | 'workbench'; providers: ModelProviderDto[] }> =>
    studioApi.listModelProviders(),
  listModels: (
    includeDisabled = false,
  ): Promise<{ mode: 'sandbox' | 'workbench'; models: ModelDefinitionDto[] }> =>
    studioApi.listModels(includeDisabled),
  createProvider: (payload: CreateModelProviderRequest) => studioApi.createModelProvider(payload),
  updateProvider: (id: string, payload: UpdateModelProviderRequest) =>
    studioApi.updateModelProvider(id, payload),
  deleteProvider: (id: string) => studioApi.deleteModelProvider(id),
  testProvider: (id: string) => studioApi.testModelProvider(id),
  syncProvider: (id: string) => studioApi.syncModelProvider(id),
  createModel: (payload: CreateModelDefinitionRequest) => studioApi.createModel(payload),
  updateModel: (id: string, payload: UpdateModelDefinitionRequest) =>
    studioApi.updateModel(id, payload),
  deleteModel: (id: string) => studioApi.deleteModel(id),
  testModel: (modelId: string) => studioApi.testModel(modelId),
};
