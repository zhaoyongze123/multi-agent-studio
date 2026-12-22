import { studioApi } from '@/lib/api';

/** 待办中心接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const humanTasksApi = {
  list: () => studioApi.listHumanTasks(),
  resolve: (taskId: string, response: Record<string, unknown>) =>
    studioApi.resolveHumanTask(taskId, response),
};
