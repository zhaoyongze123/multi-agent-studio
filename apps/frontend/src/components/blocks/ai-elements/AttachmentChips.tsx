import { AttachmentItem } from '@/components/composite/AttachmentItem';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogImage,
  MorphingDialogTrigger,
} from '@/components/ui/upstream/motion-primitives/morphing-dialog';
import { cn } from '@/lib/utils';

export interface AttachmentChipItem {
  id: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  previewUrl?: string;
}

function isImageAttachment(name: string, mimeType?: string): boolean {
  const mime = (mimeType ?? '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
}

export function AttachmentChips({
  items,
  getPreviewUrl,
  onSelect,
  onRemove,
  testIdPrefix = 'attachment-chip',
  className,
}: {
  items: AttachmentChipItem[];
  getPreviewUrl?: (item: AttachmentChipItem) => string | undefined;
  onSelect?: (item: AttachmentChipItem) => void;
  onRemove?: (id: string) => void;
  testIdPrefix?: string;
  className?: string;
}) {
  if (items.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {items.map((item) => {
        const previewUrl = item.previewUrl ?? getPreviewUrl?.(item);
        const isImage = isImageAttachment(item.name, item.mimeType);

        if (isImage && previewUrl) {
          return (
            <MorphingDialog
              key={item.id}
              transition={{ type: 'spring', bounce: 0.05, duration: 0.25 }}
            >
              <MorphingDialogTrigger
                style={{ borderRadius: '12px' }}
                data-testid={`${testIdPrefix}-${item.id}`}
                className="overflow-hidden border border-[var(--border)] bg-[var(--card)] transition-colors hover:border-[var(--primary)]/50"
              >
                <MorphingDialogImage
                  src={previewUrl}
                  alt={item.name}
                  className="h-28 max-w-[220px] object-cover"
                />
              </MorphingDialogTrigger>
              <MorphingDialogContainer>
                <MorphingDialogContent className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xl">
                  <MorphingDialogImage
                    src={previewUrl}
                    alt={item.name}
                    className="max-h-[80vh] max-w-[90vw] rounded-xl object-contain"
                  />
                  <div className="px-2 pt-2 pb-1 text-xs text-[var(--muted-foreground)]">
                    {item.name}
                  </div>
                  <MorphingDialogClose className="top-3 right-3 rounded-full bg-[var(--background)]/90 p-1 text-[var(--foreground)] shadow-sm" />
                </MorphingDialogContent>
              </MorphingDialogContainer>
            </MorphingDialog>
          );
        }

        return (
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
        );
      })}
    </div>
  );
}
