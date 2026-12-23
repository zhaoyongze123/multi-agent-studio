import { Play, X } from 'lucide-react';
import { AdminLink as Link } from '@/lib/admin-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** Playground 调试 Tab：调试欢迎语、推荐问题与单 Agent Playground 跳转 */
export function AgentPlaygroundTab() {
  const { values, setField, addSuggestedPrompt, removeSuggestedPrompt, editing } =
    useSandboxAgents();

  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="sb-agent-welcome" className="font-medium">
          调试欢迎语（可选）
        </label>
        <Textarea
          id="sb-agent-welcome"
          rows={2}
          value={values.welcomeMessage}
          onChange={(e) => setField('welcomeMessage', e.target.value)}
          placeholder="在 Playground 空白会话中展示的引导语..."
        />
      </div>

      <div className="space-y-2">
        <span className="font-medium">推荐调试问题（可选）</span>
        <div className="flex items-center gap-2">
          <Input
            value={values.newPromptText}
            onChange={(e) => setField('newPromptText', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSuggestedPrompt();
              }
            }}
            placeholder="输入常用调试提示词，按回车添加..."
          />
          <Button type="button" variant="outline" size="sm" onClick={addSuggestedPrompt}>
            添加
          </Button>
        </div>
        {values.suggestedPrompts.length > 0 && (
          <div className="space-y-1.5">
            {values.suggestedPrompts.map((p, idx) => (
              <div
                key={`${p}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5"
              >
                <span className="min-w-0 flex-1 break-words">{p}</span>
                <button
                  type="button"
                  aria-label="删除调试问题"
                  onClick={() => removeSuggestedPrompt(idx)}
                  className="rounded p-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {editing && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
          <div className="space-y-0.5">
            <div className="font-medium text-[var(--foreground)]">
              立即在单 Agent Playground 验证效果
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              支持查看实时工具调用轨迹、已加载 Markdown Skills 与不可变配置快照。
            </p>
          </div>
          <Button asChild size="sm" variant="outline" className="shrink-0 gap-1.5">
            <Link to={`/sandbox/playground?agentId=${encodeURIComponent(editing.id)}`}>
              <Play className="h-3.5 w-3.5" />
              打开 Playground
            </Link>
          </Button>
        </div>
      )}
    </>
  );
}
