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

export function inferFileFormatLabel(name: string, mimeType?: string): string | null {
  const lower = name.toLowerCase();
  const mime = (mimeType ?? '').toLowerCase();
  if (lower.endsWith('.md') || mime === 'text/markdown') return 'Markdown';
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'PDF';
  if (lower.endsWith('.csv') || mime.includes('csv')) return 'CSV';
  if (/\.(xlsx|xls)$/i.test(lower) || mime.includes('spreadsheet')) return 'Excel';
  if (lower.endsWith('.json') || mime.includes('json')) return 'JSON';
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(lower) || mime.startsWith('image/')) return '图片';
  if (/\.(doc|docx)$/i.test(lower)) return 'Word';
  if (lower.endsWith('.txt') || mime === 'text/plain') return '文本';
  return null;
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
  const formatLabel = !compact ? inferFileFormatLabel(name, mimeType) : null;
  const metaParts: string[] = [];
  if (formatLabel) metaParts.push(formatLabel);
  if (typeof version === 'number') metaParts.push(`v${version}`);
  if (sizeLabel) metaParts.push(sizeLabel);

  return (
    <div
      data-testid={testId}
      className={cn(
        'group/file inline-flex max-w-full items-center gap-2 rounded-lg border border-[var(--border)]/80 bg-[var(--muted)]/25 text-[var(--foreground)] transition-all duration-150',
        compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-2 text-xs',
        status === 'error' && 'border-[var(--destructive)]/50 bg-[var(--destructive)]/5',
        onPreview && 'hover:border-[var(--primary)]/40 hover:bg-[var(--accent)]/40',
        className,
      )}
    >
      {status === 'uploading' ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--primary)]" />
      ) : compact ? (
        renderAttachmentIcon(name, mimeType, 'h-3 w-3')
      ) : (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--background)] ring-1 ring-[var(--border)]/70">
          {renderAttachmentIcon(name, mimeType, 'h-3.5 w-3.5')}
        </span>
      )}

      <div className={cn('min-w-0 flex-1', compact ? 'flex flex-wrap items-center gap-x-1.5 gap-y-0.5' : 'flex flex-col')}>
        {onPreview ? (
          <button
            type="button"
            onClick={onPreview}
            title={name}
            className="min-w-0 break-all text-left font-medium leading-snug text-[var(--foreground)] transition-colors hover:text-[var(--primary)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)] sm:max-w-[300px] sm:truncate sm:break-normal"
          >
            {name}
          </button>
        ) : (
          <span
            title={name}
            className="min-w-0 break-all font-medium leading-snug sm:max-w-[300px] sm:truncate sm:break-normal"
          >
            {name}
          </span>
        )}

        {metaParts.length > 0 && (
          <span className="shrink-0 text-[10px] tabular-nums text-[var(--muted-foreground)]">
            {metaParts.join(' · ')}
          </span>
        )}
      </div>

      {onDownload && (
        <button
          type="button"
          data-testid="attachment-download-btn"
          onClick={(e) => {
            e.stopPropagation();
            onDownload();
          }}
          aria-label={`下载 ${name}`}
          title="下载文件"
          className="shrink-0 rounded-md p-1.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--background)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
        >
          <Download className="h-3.5 w-3.5" />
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
          className="shrink-0 rounded-md p-1 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--background)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
