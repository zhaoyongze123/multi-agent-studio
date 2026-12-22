import type { WorkflowDSL } from '@studio/workflow-dsl';
import { studioApi, type WorkflowRecord } from '@/lib/api';

/** 流程中心接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const workflowsApi = {
  listSummary: (): Promise<{ workflows: WorkflowRecord[] }> =>
    studioApi.listWorkflows({ summary: true }),
  getDetail: (id: string) => studioApi.getWorkflow(id),
  create: (dsl: WorkflowDSL) => studioApi.createWorkflow(dsl),
  archive: (id: string) => studioApi.archiveWorkflow(id),
  restore: (id: string) => studioApi.restoreWorkflow(id),
  remove: (id: string) => studioApi.deleteWorkflow(id),
};
