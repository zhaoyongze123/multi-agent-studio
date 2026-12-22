import { MessageCircle, PlayCircle } from 'lucide-react';
import type { SuggestedFollowup } from '@studio/contracts';
import { AnimatedGroup } from '@/components/ui/upstream/motion-primitives/animated-group';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * 推荐追问：仅由工作台在最新有效回答下展示（服务端已持久化到 Message.suggestedFollowups）。
 * 普通只读追问直接复用现有发送链路；execute 类追问标记“需确认”，由工作区弹窗确认后发送。
 */
export function SuggestedFollowups({
  followups,
  disabled,
  onSelect,
}: {
  followups: SuggestedFollowup[];
  disabled?: boolean;
  onSelect: (followup: SuggestedFollowup) => void;
}) {
  if (followups.length === 0) return null;

  return (
    <div data-testid="suggested-followups" className="space-y-1.5 pt-0.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]">
        <MessageCircle className="h-3 w-3" />
        <span>推荐追问</span>
      </div>
      <AnimatedGroup
        className="flex flex-wrap items-center gap-1.5"
        variants={{ container: { visible: { transition: { staggerChildren: 0.04 } } } }}
      >
        {followups.map((followup) => {
          const isExecute = followup.intent === 'execute';
          return (
            <Button
              key={followup.id}
              type="button"
              variant="outline"
              size="sm"
              data-testid={`suggested-followup-${followup.id}`}
              data-intent={followup.intent}
              disabled={disabled}
              title={followup.prompt}
              onClick={() => onSelect(followup)}
              className={cn(
                'h-auto min-h-7 max-w-full gap-1.5 whitespace-normal rounded-full border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-left text-[11px] font-normal text-[var(--foreground)] hover:border-[var(--primary)]/50 hover:bg-[var(--accent)]',
                isExecute && 'border-amber-500/40',
              )}
            >
              {isExecute ? (
                <PlayCircle className="h-3 w-3 shrink-0 text-amber-600" />
              ) : (
                <MessageCircle className="h-3 w-3 shrink-0 text-[var(--primary)]" />
              )}
              <span className="min-w-0 break-words">{followup.label}</span>
              {isExecute && (
                <span className="shrink-0 rounded bg-amber-500/10 px-1 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-300">
                  需确认
                </span>
              )}
            </Button>
          );
        })}
      </AnimatedGroup>
    </div>
  );
}
