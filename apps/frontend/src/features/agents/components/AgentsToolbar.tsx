import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

interface AgentsToolbarProps {
  keyword: string;
  onKeywordChange: (value: string) => void;
}

/** Agent 管理工具栏：按名称、分类或能力搜索当前可用 Agent */
export function AgentsToolbar({ keyword, onKeywordChange }: AgentsToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-64">
        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
        <Input
          value={keyword}
          onChange={(e) => onKeywordChange(e.target.value)}
          placeholder="搜索 Agent 名称、分类或能力..."
          className="pl-8"
          aria-label="搜索 Agent"
        />
      </div>
    </div>
  );
}
