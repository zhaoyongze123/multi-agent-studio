import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface MessageScrollerProps {
  children: ReactNode;
  scrollKey: number | string;
  className?: string;
}

/**
 * AI Elements MessageScroller: 自动跟随最新流式输出，并在用户上滑阅读历史时暂停自动滚动、提供一键回到底部按钮。
 */
export function MessageScroller({ children, scrollKey, className }: MessageScrollerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [atBottom, setAtBottom] = useState(true);

  function checkScroll() {
    const el = containerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAtBottom(distance < 48);
  }

  function scrollToBottom() {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setAtBottom(true);
  }

  useEffect(() => {
    if (atBottom && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [scrollKey, atBottom]);

  return (
    <div className={cn('relative min-h-0 flex-1', className)}>
      <div
        ref={containerRef}
        onScroll={checkScroll}
        className="h-full overflow-y-auto px-4 py-5"
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col space-y-5">
          {children}
        </div>
      </div>

      {!atBottom && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={scrollToBottom}
          className="absolute bottom-3 left-1/2 h-7 -translate-x-1/2 gap-1 rounded-full bg-[var(--card)] px-3 text-xs shadow-sm"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          回到底部
        </Button>
      )}
    </div>
  );
}
