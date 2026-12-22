import { studioApi, type RunRecord } from '@/lib/api';

/** 执行中心接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const executionsApi = {
  listRuns: (): Promise<{ runs: RunRecord[] }> => studioApi.listRuns(),
  resolveHumanTask: (taskId: string, response: Record<string, unknown>) =>
    studioApi.resolveHumanTask(taskId, response),
};
