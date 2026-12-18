import { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';

/**
 * 业务容器仅负责基础字号、行高与前景色适配；
 * 表格、代码块、操作栏等布局与交互全部交给 Streamdown 原生实现（样式由 @source 扫描生成）。
 */
export function MarkdownContent({
  content,
  isAnimating = false,
  className,
}: {
  content: string;
  isAnimating?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0 text-sm leading-relaxed text-[var(--foreground)]', className)}>
      <Streamdown isAnimating={isAnimating}>{content}</Streamdown>
    </div>
  );
}
