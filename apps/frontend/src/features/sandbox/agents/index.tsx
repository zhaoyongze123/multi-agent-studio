import type { ReactNode } from 'react';
import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { AgentEditorDrawer } from './components/AgentEditorDrawer';
import { AgentsGrid } from './components/AgentsGrid';
import { AgentsStatusFilter } from './components/AgentsStatusFilter';
import { AgentsToolbar } from './components/AgentsToolbar';
import { DeleteAgentDialog } from './components/DeleteAgentDialog';
import { SandboxAgentsProvider } from './components/SandboxAgentsProvider';

/**
 * Native Agent 管理区块：复用既有 Provider、状态筛选、卡片网格与编辑抽屉，
 * 作为统一「Agent 管理」页面在 Native 模式下的可编辑资源区块，不再单独注册导航入口。
 */
export function SandboxAgentsFrame({ children }: { children?: ReactNode }) {
  return (
    <AdminPageFrame
      title="Agent 管理"
      badge={<Badge variant="info">Native 运行模式</Badge>}
      actions={<AgentsToolbar />}
    >
      <AgentsStatusFilter />
      <AgentsGrid />
      <AgentEditorDrawer />
      <DeleteAgentDialog />
      {children}
    </AdminPageFrame>
  );
}

/** 兼容导出：统一入口内部使用 SandboxAgentsProvider + SandboxAgentsFrame 组合 */
export function SandboxAgentsPage() {
  return (
    <SandboxAgentsProvider>
      <SandboxAgentsFrame />
    </SandboxAgentsProvider>
  );
}
