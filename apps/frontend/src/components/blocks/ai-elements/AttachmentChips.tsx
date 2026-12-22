import { useEffect, useState } from 'react';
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

function ImageAttachmentChip({
  item,
  previewUrl,
  testId,
}: {
  item: AttachmentChipItem;
  previewUrl: string;
  testId: string;
}) {
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgLoaded(false);
    const img = new window.Image();
    img.src = previewUrl;
    if (img.complete) {
      setImgLoaded(true);
      return;
    }
    img.onload = () => setImgLoaded(true);
    img.onerror = () => setImgLoaded(true);
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [previewUrl]);

  return (
    <MorphingDialog transition={{ type: 'spring', bounce: 0.05, duration: 0.25 }}>
      <MorphingDialogTrigger
        style={{ borderRadius: '12px' }}
        data-testid={testId}
        className={cn(
          'block h-28 min-w-[112px] max-w-[220px] overflow-hidden border border-[var(--border)] bg-[var(--muted)]/40 transition-colors hover:border-[var(--primary)]/50',
          !imgLoaded && 'animate-pulse',
        )}
      >
        <MorphingDialogImage
          src={previewUrl}
          alt={item.name}
          className={cn(
            'h-28 max-w-[220px] object-cover transition-opacity duration-200',
            imgLoaded ? 'opacity-100' : 'opacity-0',
          )}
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
            <ImageAttachmentChip
              key={item.id}
              item={item}
              previewUrl={previewUrl}
              testId={`${testIdPrefix}-${item.id}`}
            />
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
