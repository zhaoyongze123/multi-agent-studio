import { Search } from 'lucide-react';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';

interface AgentsToolbarProps {
  keyword: string;
  onKeywordChange: (value: string) => void;
}

/** Agent 管理工具栏：按名称、分类或能力搜索当前可用 Agent */
export function AgentsToolbar({ keyword, onKeywordChange }: AgentsToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <InputGroup className="w-64">
        <InputGroupInput
          value={keyword}
          onChange={(e) => onKeywordChange(e.target.value)}
          placeholder="搜索 Agent 名称、分类或能力..."
          aria-label="搜索 Agent"
        />
        <InputGroupAddon>
          <Search aria-hidden="true" />
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}
