import { Cpu, Plus, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ModelDefinitionDto } from '@studio/contracts';
import type { PlaygroundSessionDto, SandboxAgentConfigDto } from '../../api';

interface PlaygroundToolbarProps {
  agents: SandboxAgentConfigDto[];
  selectedAgentId: string;
  selectedModel: ModelDefinitionDto | null;
  session: PlaygroundSessionDto | null;
  creatingSession: boolean;
  isStreaming: boolean;
  messagesCount: number;
  onSelectAgent: (agentId: string) => Promise<void>;
  onClearSession: () => Promise<void>;
}

/** Playground 顶部工具栏：Agent 选择、模型标识、会话信息与新建/清空操作 */
export function PlaygroundToolbar({
  agents,
  selectedAgentId,
  selectedModel,
  session,
  creatingSession,
  isStreaming,
  messagesCount,
  onSelectAgent,
  onClearSession,
}: PlaygroundToolbarProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--card)] px-5 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
            Playground
          </h1>
          <Badge variant="info">单 Agent 交互调试</Badge>
        </div>

        <Select
          value={selectedAgentId}
          onValueChange={(v) => void onSelectAgent(v)}
          disabled={creatingSession || isStreaming}
        >
          <SelectTrigger data-testid="playground-agent-select" className="h-8 w-64 text-xs">
            <SelectValue placeholder="选择调试 Agent" />
          </SelectTrigger>
          <SelectContent>
            {agents.map((ag) => (
              <SelectItem key={ag.id} value={ag.id}>
                {ag.name} ({ag.id})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {selectedModel && (
          <Badge variant="primary" className="gap-1 font-mono text-[11px]">
            <Cpu className="h-3 w-3" />
            {selectedModel.modelId}
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-2">
        {session && (
          <span className="hidden font-mono text-[11px] text-[var(--muted-foreground)] lg:inline">
            Session: {session.id}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="playground-new-session-btn"
          disabled={creatingSession || isStreaming}
          onClick={() => void onClearSession()}
          className="h-8 gap-1.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          新建会话
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={creatingSession || isStreaming || messagesCount === 0}
          onClick={() => void onClearSession()}
          className="h-8 gap-1.5 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          清空
        </Button>
      </div>
    </div>
  );
}
