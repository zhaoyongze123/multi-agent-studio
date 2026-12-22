import { Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 页面头部工具栏：关键词搜索与新建 Agent 入口 */
export function AgentsToolbar() {
  const { keyword, setKeyword, openCreate } = useSandboxAgents();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-56">
        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
        <Input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索 Agent 名称或 ID..."
          className="pl-8"
        />
      </div>
      <Button
        type="button"
        size="sm"
        data-testid="sandbox-create-agent-btn"
        onClick={openCreate}
        className="gap-1.5"
      >
        <Plus className="h-4 w-4" />
        新建 Agent
      </Button>
    </div>
  );
}
