import { studioApi } from '@/lib/api';

/** 协作工作台接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const workspaceApi = {
  listWorkflows: () => studioApi.listWorkflows(),
  startRun: (workflowId: string, values: Record<string, unknown>) =>
    studioApi.startRun(workflowId, values),
  resolveHumanTask: (taskId: string, response: Record<string, unknown>) =>
    studioApi.resolveHumanTask(taskId, response),
};
