import { AgentPicker } from '@/components/composite/AgentPicker';
import { Textarea } from '@/components/ui/textarea';
import type { AgentItem } from '@/lib/api';
import type { ApplicationEditorModel } from '../../schema';

interface MainAgentFormProps {
  agents: AgentItem[];
  agentMap: Map<string, AgentItem>;
  agentsLoaded: boolean;
  mainAgentId: string;
  mainAgentPrompt: string;
  onChange: (patch: Partial<ApplicationEditorModel>) => void;
}

/** 主 Agent Tab：选择主 Agent 与应用级附加指令 */
export function MainAgentForm({
  agents,
  agentMap,
  agentsLoaded,
  mainAgentId,
  mainAgentPrompt,
  onChange,
}: MainAgentFormProps) {
  return (
    <>
      <div className="space-y-1.5">
        <span className="font-medium text-[var(--foreground)]">
          主 Agent（从当前 Provider 只读发现）
        </span>
        <AgentPicker
          agents={agents}
          value={mainAgentId}
          onChange={(nextId) => onChange({ mainAgentId: nextId })}
          allowDefault
          data-testid="app-main-agent-select"
        />
        {mainAgentId && agentsLoaded && !agentMap.has(mainAgentId) && (
          <p
            data-testid="app-main-agent-ref-warning"
            className="text-[11px] text-[var(--destructive)]"
          >
            当前主 Agent「{mainAgentId}」未在 Agent 目录中发现或已停用，请重新选择。
          </p>
        )}
        <p className="text-[11px] text-[var(--muted-foreground)]">
          主 Agent 负责理解用户意图、进行前置澄清并在合适时机调用已绑定的工作流能力。
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="app-main-agent-prompt" className="font-medium text-[var(--foreground)]">
          应用级附加指令（叠加在主 Agent 基础提示词之后）
        </label>
        <Textarea
          id="app-main-agent-prompt"
          value={mainAgentPrompt}
          onChange={(e) => onChange({ mainAgentPrompt: e.target.value })}
          rows={5}
          placeholder="定义该应用的路由偏好、业务口径、输出风格或澄清规则..."
        />
      </div>
    </>
  );
}
