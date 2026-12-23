import { createFileRoute, redirect } from '@tanstack/react-router';

/** 流程测试台已内聚到流程设计器（/studio/:workflowId），旧入口重定向至流程中心 */
export const Route = createFileRoute('/_authenticated/workspace')({
  beforeLoad: () => {
    throw redirect({ to: '/workflows' });
  },
});
