import { FileCode, FileText, Paperclip, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AttachmentChipItem {
  id: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
}

function resolveIcon(name: string, mimeType?: string) {
  if (
    mimeType?.includes('json') ||
    mimeType?.includes('javascript') ||
    /\.(json|ts|tsx|js|py|csv)$/i.test(name)
  ) {
    return FileCode;
  }
  if (mimeType?.includes('text') || mimeType?.includes('markdown') || /\.(md|txt)$/i.test(name)) {
    return FileText;
  }
  return Paperclip;
}

export function AttachmentChips({
  items,
  onSelect,
  onRemove,
  testIdPrefix = 'attachment-chip',
  className,
}: {
  items: AttachmentChipItem[];
  onSelect?: (item: AttachmentChipItem) => void;
  onRemove?: (id: string) => void;
  testIdPrefix?: string;
  className?: string;
}) {
  if (items.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {items.map((item) => {
        const Icon = resolveIcon(item.name, item.mimeType);
        return (
          <div
            key={item.id}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--muted)]/50 px-2 py-1 text-xs text-[var(--foreground)]"
          >
            <button
              type="button"
              data-testid={`${testIdPrefix}-${item.id}`}
              onClick={() => onSelect?.(item)}
              className="inline-flex items-center gap-1.5 text-left hover:text-[var(--primary)]"
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
              <span className="max-w-[180px] truncate font-medium">{item.name}</span>
            </button>
            {onRemove && (
              <button
                type="button"
                aria-label={`移除 ${item.name}`}
                onClick={() => onRemove(item.id)}
                className="ml-0.5 rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
