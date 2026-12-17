import {
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  X,
} from 'lucide-react';
import { formatFileSize } from '../../lib/format-time.ts';
import { cn } from '../../lib/utils.ts';

export interface AttachmentItemProps {
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  version?: number;
  status?: 'uploading' | 'ready' | 'error';
  compact?: boolean;
  onPreview?: () => void;
  onDownload?: () => void;
  onRemove?: () => void;
  className?: string;
  'data-testid'?: string;
}

export function renderAttachmentIcon(name: string, mimeType?: string, className = 'h-3.5 w-3.5') {
  const lower = name.toLowerCase();
  const mime = (mimeType ?? '').toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(lower)) {
    return <ImageIcon className={cn(className, 'shrink-0 text-[var(--primary)]')} />;
  }
  if (
    /\.(csv|tsv|xlsx|xls)$/i.test(lower) ||
    mime.includes('spreadsheet') ||
    mime.includes('csv')
  ) {
    return <FileSpreadsheet className={cn(className, 'shrink-0 text-[var(--primary)]')} />;
  }
  if (/\.(json|xml|yaml|yml|ts|tsx|js|py|sql)$/i.test(lower) || mime.includes('json')) {
    return <FileCode2 className={cn(className, 'shrink-0 text-[var(--primary)]')} />;
  }
  if (/\.(md|txt|log|pdf|doc|docx)$/i.test(lower) || mime.startsWith('text/')) {
    return <FileText className={cn(className, 'shrink-0 text-[var(--primary)]')} />;
  }
  return <Paperclip className={cn(className, 'shrink-0 text-[var(--muted-foreground)]')} />;
}

/**
 * L3 统一附件条目组件：跨 Composer、用户消息、业务结果产物、执行时间线与右侧工作区复用。
 */
export function AttachmentItem({
  name,
  mimeType,
  sizeBytes,
  version,
  status = 'ready',
  compact = false,
  onPreview,
  onDownload,
  onRemove,
  className,
  'data-testid': testId,
}: AttachmentItemProps) {
  const sizeLabel = formatFileSize(sizeBytes);
  const metaParts: string[] = [];
  if (typeof version === 'number') metaParts.push(`v${version}`);
  if (sizeLabel) metaParts.push(sizeLabel);

  return (
    <div
      data-testid={testId}
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] transition-colors',
        compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs',
        status === 'error' && 'border-[var(--destructive)]/50 bg-[var(--destructive)]/5',
        onPreview && 'hover:border-[var(--primary)]/50',
        className,
      )}
    >
      {status === 'uploading' ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--primary)]" />
      ) : (
        renderAttachmentIcon(name, mimeType, compact ? 'h-3 w-3' : 'h-3.5 w-3.5')
      )}

      {onPreview ? (
        <button
          type="button"
          onClick={onPreview}
          title={name}
          className="min-w-0 max-w-[180px] truncate text-left font-medium hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
        >
          {name}
        </button>
      ) : (
        <span title={name} className="min-w-0 max-w-[180px] truncate font-medium">
          {name}
        </span>
      )}

      {metaParts.length > 0 && (
        <span className="shrink-0 text-[10px] text-[var(--muted-foreground)]">
          {metaParts.join(' · ')}
        </span>
      )}

      {onDownload && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDownload();
          }}
          aria-label={`下载 ${name}`}
          title="下载"
          className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
        >
          <Download className="h-3 w-3" />
        </button>
      )}

      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`移除 ${name}`}
          title="移除"
          className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
