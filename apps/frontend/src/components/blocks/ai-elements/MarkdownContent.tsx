import { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';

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
    <div
      className={cn(
        'text-sm leading-relaxed text-[var(--foreground)] [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:border-[var(--border)] [&_pre]:bg-[var(--muted)]/60 [&_pre]:p-3 [&_code]:font-mono [&_code]:text-xs [&_p]:my-1.5 [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[var(--border)] [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_td]:border [&_td]:border-[var(--border)] [&_td]:px-2 [&_td]:py-1',
        className,
      )}
    >
      <Streamdown isAnimating={isAnimating}>{content}</Streamdown>
    </div>
  );
}
