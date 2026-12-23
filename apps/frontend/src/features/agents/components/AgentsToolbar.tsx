import { ArrowUpRight, Search } from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface AgentsToolbarProps {
  keyword: string;
  onKeywordChange: (value: string) => void;
  sandboxEnabled: boolean;
}

/** Agent 目录工具栏：关键字搜索与 Agent Sandbox 跳转入口 */
export function AgentsToolbar({ keyword, onKeywordChange, sandboxEnabled }: AgentsToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-64">
        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
        <Input
          value={keyword}
          onChange={(e) => onKeywordChange(e.target.value)}
          placeholder="搜索 Agent 名称、分类或能力..."
          className="pl-8"
        />
      </div>
      {sandboxEnabled && (
        <Button asChild size="sm" variant="outline" className="gap-1.5">
          <Link to="/sandbox/agents" data-testid="go-sandbox-agents-btn">
            在 Agent Sandbox 中管理
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      )}
    </div>
  );
}
