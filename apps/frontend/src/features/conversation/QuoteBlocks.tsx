import { Quote as QuoteIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * 已发送消息的引用块展示（配合 MessagePrimitive.Quote 使用）。
 * 点击定位原消息；引用文本仅作为当前消息的上下文快照，不修改原消息。
 */
export function SentQuoteBlock({
  text,
  sourceMessageId,
  onLocate,
  className,
}: {
  text: string;
  sourceMessageId: string;
  onLocate: (messageId: string) => void;
  className?: string;
}) {
  const excerpt = text.trim();
  if (!excerpt) return null;
  return (
    <button
      type="button"
      data-testid="sent-quote-block"
      data-quote-source-id={sourceMessageId}
      title="点击定位原消息"
      aria-label={`引用内容：${excerpt.slice(0, 40)}，点击定位原消息`}
      onClick={() => onLocate(sourceMessageId)}
      className={cn(
        'group/quote flex w-full items-start gap-1.5 rounded-lg border-l-2 border-[var(--primary)]/70 bg-[var(--background)]/70 px-2.5 py-1.5 text-left text-[11px] leading-snug text-[var(--muted-foreground)] transition-colors hover:bg-[var(--background)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        className,
      )}
    >
      <QuoteIcon className="mt-0.5 h-3 w-3 shrink-0 text-[var(--primary)]" />
      <span className="line-clamp-2 break-words">{excerpt}</span>
    </button>
  );
}
