import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

interface ExperienceFormProps {
  welcomeMessage: string;
  suggestedPrompts: string[];
  newPromptText: string;
  onWelcomeMessageChange: (value: string) => void;
  onNewPromptTextChange: (value: string) => void;
  onAddSuggestedPrompt: () => void;
  onRemoveSuggestedPrompt: (index: number) => void;
}

/** 对话体验 Tab：欢迎语与推荐问题列表 */
export function ExperienceForm({
  welcomeMessage,
  suggestedPrompts,
  newPromptText,
  onWelcomeMessageChange,
  onNewPromptTextChange,
  onAddSuggestedPrompt,
  onRemoveSuggestedPrompt,
}: ExperienceFormProps) {
  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="app-welcome" className="font-medium text-[var(--foreground)]">
          对话欢迎语
        </label>
        <Textarea
          id="app-welcome"
          value={welcomeMessage}
          onChange={(e) => onWelcomeMessageChange(e.target.value)}
          rows={3}
          placeholder="用户新建对话时展示在欢迎界面的开场引导语..."
        />
      </div>

      <div className="space-y-2">
        <span className="font-medium text-[var(--foreground)]">
          推荐问题（用户点击即可一键发起任务）
        </span>
        <div className="flex items-center gap-2">
          <Input
            value={newPromptText}
            onChange={(e) => onNewPromptTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddSuggestedPrompt();
              }
            }}
            placeholder="输入一条推荐提问，按回车或点击添加..."
          />
          <Button type="button" variant="outline" size="sm" onClick={onAddSuggestedPrompt}>
            添加
          </Button>
        </div>
        {suggestedPrompts.length === 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            暂未配置推荐问题，将使用默认引导建议。
          </p>
        ) : (
          <div className="space-y-1.5">
            {suggestedPrompts.map((prompt, idx) => (
              <div
                key={`${prompt}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2"
              >
                <span className="min-w-0 flex-1 break-words text-xs text-[var(--foreground)]">
                  {prompt}
                </span>
                <button
                  type="button"
                  aria-label="删除推荐问题"
                  onClick={() => onRemoveSuggestedPrompt(idx)}
                  className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
