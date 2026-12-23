import { createFileRoute, redirect } from '@tanstack/react-router';

/** 兼容历史深链：Agent 配置入口已收敛为统一「Agent 管理」页面 */
export const Route = createFileRoute('/_authenticated/sandbox/agents')({
  beforeLoad: () => {
    throw redirect({ to: '/agents' });
  },
});
