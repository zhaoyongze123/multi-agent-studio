import type { WorkflowDSL } from '@studio/workflow-dsl';
import { studioApi } from '@/lib/api';

/** Studio 流程设计器接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const studioFeatureApi = {
  getWorkflow: (workflowId: string) => studioApi.getWorkflow(workflowId),
  saveWorkflow: (workflowId: string, dsl: WorkflowDSL) => studioApi.saveWorkflow(workflowId, dsl),
  publishWorkflow: (workflowId: string) => studioApi.publishWorkflow(workflowId),
  listAgents: () => studioApi.listAgents(),
  listWorkflowSummaries: () => studioApi.listWorkflows({ summary: true }),
};
