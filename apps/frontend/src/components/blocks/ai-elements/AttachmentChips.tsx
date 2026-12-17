import { AttachmentItem } from '@/components/composite/AttachmentItem';
import { cn } from '@/lib/utils';

export interface AttachmentChipItem {
  id: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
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
      {items.map((item) => (
        <AttachmentItem
          key={item.id}
          compact
          data-testid={`${testIdPrefix}-${item.id}`}
          name={item.name}
          mimeType={item.mimeType}
          sizeBytes={item.sizeBytes}
          onPreview={onSelect ? () => onSelect(item) : undefined}
          onRemove={onRemove ? () => onRemove(item.id) : undefined}
        />
      ))}
    </div>
  );
}
