import { createFileRoute, redirect } from '@tanstack/react-router';

/** 兼容历史深链：模型配置入口已收敛为统一「模型管理」页面 */
export const Route = createFileRoute('/_authenticated/sandbox/models')({
  beforeLoad: () => {
    throw redirect({ to: '/models' });
  },
});
