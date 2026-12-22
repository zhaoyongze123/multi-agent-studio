import { studioApi } from '@/lib/api';

/** 概览首页接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const dashboardApi = {
  getDashboard: () => studioApi.getDashboard(),
};
