import type {
  ApplicationDto,
  CreateApplicationRequest,
  UpdateApplicationRequest,
} from '@studio/contracts';
import {
  studioApi,
  type AgentItem,
  type ExternalActionContractPreviewDto,
  type ExternalActionPublishResultDto,
  type WorkflowRecord,
} from '@/lib/api';

/** 应用管理资源接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const applicationsApi = {
  list: (): Promise<{ applications: ApplicationDto[] }> => studioApi.listApplications(),
  listWorkflowsSummary: (): Promise<{ workflows: WorkflowRecord[] }> =>
    studioApi.listWorkflows({ summary: true }),
  listAgents: (): Promise<{ agents: AgentItem[]; source: string }> => studioApi.listAgents(),
  create: (payload: CreateApplicationRequest): Promise<ApplicationDto> =>
    studioApi.createApplication(payload),
  update: (id: string, payload: UpdateApplicationRequest): Promise<ApplicationDto> =>
    studioApi.updateApplication(id, payload),
  publish: (id: string, note?: string): Promise<ApplicationDto> =>
    studioApi.publishApplication(id, note),
  disable: (id: string): Promise<ApplicationDto> => studioApi.disableApplication(id),
  archive: (id: string): Promise<ApplicationDto> => studioApi.archiveApplication(id),
  restore: (id: string): Promise<ApplicationDto> => studioApi.restoreApplication(id),
  remove: (id: string): Promise<{ ok: boolean; deletedId: string }> =>
    studioApi.deleteApplication(id),
  previewExternalActions: (appId: string): Promise<ExternalActionContractPreviewDto> =>
    studioApi.previewExternalActionContract(appId),
  publishExternalActions: (appId: string): Promise<ExternalActionPublishResultDto> =>
    studioApi.publishExternalActionContract(appId),
};
