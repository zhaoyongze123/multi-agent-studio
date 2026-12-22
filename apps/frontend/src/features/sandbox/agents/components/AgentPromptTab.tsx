import { BookOpen } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 指令与 Skills Tab：系统提示词与 Markdown Skills 绑定 */
export function AgentPromptTab() {
  const { skills, values, setField, toggleSkill } = useSandboxAgents();

  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="sb-agent-prompt" className="font-medium">
          系统提示词（System Prompt）
        </label>
        <Textarea
          id="sb-agent-prompt"
          data-testid="sandbox-agent-prompt-input"
          rows={6}
          value={values.systemPrompt}
          onChange={(e) => setField('systemPrompt', e.target.value)}
          placeholder="定义该 Agent 的角色定位、边界约束与输出结构..."
        />
      </div>

      <div className="space-y-1.5">
        <span className="flex items-center gap-1.5 font-medium">
          <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
          绑定 Skills（运行期真实注入 Markdown 规则）
        </span>
        <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
          {skills.length === 0 ? (
            <div className="text-[var(--muted-foreground)]">暂无可绑定 Skill</div>
          ) : (
            skills.map((s) => (
              <label
                key={s.id}
                className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 hover:bg-[var(--muted)]/40"
              >
                <Checkbox
                  data-testid={`sandbox-agent-skill-${s.id}`}
                  checked={values.skillIds.includes(s.id)}
                  onCheckedChange={() => toggleSkill(s.id)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium text-[var(--foreground)]">{s.name}</span>
                  <span className="ml-1.5 text-[10px] text-[var(--muted-foreground)]">
                    {s.version}
                  </span>
                  {s.description && (
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {s.description}
                    </div>
                  )}
                </span>
              </label>
            ))
          )}
        </div>
      </div>
    </>
  );
}
