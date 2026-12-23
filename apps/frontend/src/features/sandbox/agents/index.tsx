import { AdminPageFrame } from '@/applications/admin/components/AdminPageFrame';
import { Badge } from '@/components/ui/badge';
import { AgentEditorDrawer } from './components/AgentEditorDrawer';
import { AgentsGrid } from './components/AgentsGrid';
import { AgentsStatusFilter } from './components/AgentsStatusFilter';
import { AgentsToolbar } from './components/AgentsToolbar';
import { DeleteAgentDialog } from './components/DeleteAgentDialog';
import { SandboxAgentsProvider } from './components/SandboxAgentsProvider';

/**
 * Sandbox Agent 配置页面入口：仅负责页面骨架组装，
 * 查询、筛选、表单状态与业务操作由 SandboxAgentsProvider 统一持有，各区块组件消费上下文。
 */
export function SandboxAgentsPage() {
  return (
    <SandboxAgentsProvider>
      <AdminPageFrame
        title="Agent 配置"
        badge={<Badge variant="info">Agent Sandbox</Badge>}
        actions={<AgentsToolbar />}
      >
        <AgentsStatusFilter />
        <AgentsGrid />
        <AgentEditorDrawer />
        <DeleteAgentDialog />
      </AdminPageFrame>
    </SandboxAgentsProvider>
  );
}
