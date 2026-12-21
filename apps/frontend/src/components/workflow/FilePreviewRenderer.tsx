import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Code2, Eye, ZoomIn, ZoomOut } from 'lucide-react';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

export type PreviewFormat = 'markdown' | 'json' | 'table' | 'pdf' | 'image' | 'text';

export function detectPreviewFormat(name: string, mimeType = ''): PreviewFormat {
  const lowerName = name.toLowerCase();
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes('markdown') || lowerName.endsWith('.md')) return 'markdown';
  if (lowerMime.includes('json') || lowerName.endsWith('.json')) return 'json';
  if (
    lowerMime.includes('csv') ||
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    /\.(csv|tsv|xlsx|xls)$/i.test(lowerName)
  ) {
    return 'table';
  }
  if (lowerMime.includes('pdf') || lowerName.endsWith('.pdf')) return 'pdf';
  if (
    lowerMime.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp|svg)$/i.test(lowerName)
  ) {
    return 'image';
  }
  return 'text';
}

function JsonNode({
  label,
  value,
  depth = 0,
}: {
  label?: string;
  value: unknown;
  depth?: number;
}) {
  const [open, setOpen] = useState(depth < 2);
  const isObj = value !== null && typeof value === 'object';

  if (!isObj) {
    return (
      <div className="flex items-baseline gap-1.5 py-0.5 font-mono text-xs">
        {label !== undefined && (
          <span className="text-[var(--muted-foreground)]">{label}:</span>
        )}
        <span className="break-all text-[var(--foreground)]">
          {typeof value === 'string' ? `"${value}"` : String(value)}
        </span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 py-0.5 text-left hover:text-[var(--primary)]"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {label !== undefined && (
          <span className="text-[var(--muted-foreground)]">{label}:</span>
        )}
        <span className="text-[var(--foreground)]">
          {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </button>
      {open && (
        <div className="ml-3 border-l border-[var(--border)] pl-2.5">
          {entries.map(([k, v]) => (
            <JsonNode key={k} label={k} value={v} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function PdfCanvasPreview({ contentText, url }: { contentText?: string; url?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function renderPdf() {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString();
        if (!url) {
          if (!cancelled) {
            setLoadError('当前 PDF 仅保存了文本摘要，需通过服务端二进制文件接口提供原始 PDF 才能渲染页面。');
          }
          return;
        }
        const pdf = await pdfjs.getDocument({ url }).promise;
        if (cancelled) return;
        setNumPages(pdf.numPages);
        const page = await pdf.getPage(Math.min(pageNum, pdf.numPages));
        const viewport = page.getViewport({ scale: 1.2 });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'PDF 解析失败');
        }
      }
    }
    void renderPdf();
    return () => {
      cancelled = true;
    };
  }, [contentText, pageNum, url]);

  if (loadError) {
    return (
      <div className="rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-3 text-xs text-[var(--muted-foreground)]">
        PDF 预览暂不可用（{loadError}），请切换源码或下载原文件查看。
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {numPages > 0 && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-[var(--muted-foreground)]">
            第 {pageNum} / {numPages} 页
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              className="h-7 px-2 text-xs"
            >
              上一页
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pageNum >= numPages}
              onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
              className="h-7 px-2 text-xs"
            >
              下一页
            </Button>
          </div>
        </div>
      )}
      <canvas ref={canvasRef} className="max-w-full rounded border border-[var(--border)]" />
    </div>
  );
}

export interface FilePreviewRendererProps {
  name: string;
  mimeType?: string;
  contentText?: string;
  binaryUrl?: string;
  className?: string;
}

/**
 * 统一多格式文件预览器：
 * - Markdown (Streamdown) / JSON (结构化树) / CSV & Excel (SheetJS + Table) / PDF (PDF.js 分页) / 图片缩放 / 源码切换
 */
export function FilePreviewRenderer({
  name,
  mimeType = 'text/plain',
  contentText = '',
  binaryUrl,
  className,
}: FilePreviewRendererProps) {
  const format = useMemo(() => detectPreviewFormat(name, mimeType), [name, mimeType]);
  const [mode, setMode] = useState<'preview' | 'source'>('preview');
  const [zoom, setZoom] = useState(1);

  const parsedJson = useMemo(() => {
    if (format !== 'json') return null;
    try {
      return JSON.parse(contentText) as unknown;
    } catch {
      return null;
    }
  }, [contentText, format]);

  const [tableRows, setTableRows] = useState<string[][] | null>(null);

  useEffect(() => {
    if (format !== 'table' || !contentText) {
      setTableRows(null);
      return;
    }
    let cancelled = false;
    async function parseSpreadsheet() {
      try {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(contentText, { type: 'string' });
        const firstSheet = wb.SheetNames[0];
        if (!firstSheet) {
          if (!cancelled) setTableRows(null);
          return;
        }
        const sheet = wb.Sheets[firstSheet];
        if (!sheet) {
          if (!cancelled) setTableRows(null);
          return;
        }
        const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
        if (!cancelled) setTableRows(rows);
      } catch {
        if (!cancelled) setTableRows(null);
      }
    }
    void parseSpreadsheet();
    return () => {
      cancelled = true;
    };
  }, [contentText, format]);

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden', className)}>
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-3 py-1.5">
        <span className="truncate text-[11px] font-medium text-[var(--muted-foreground)]">
          {format.toUpperCase()} · {name}
        </span>
        <div className="flex items-center gap-1">
          {format === 'image' && mode === 'preview' && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                aria-label="缩小图片"
                className="h-6 w-6"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
                aria-label="放大图片"
                className="h-6 w-6"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          <Button
            type="button"
            variant={mode === 'preview' ? 'outline' : 'ghost'}
            size="sm"
            data-testid="file-preview-mode-btn"
            onClick={() => setMode('preview')}
            className="h-6 gap-1 px-2 text-[11px]"
          >
            <Eye className="h-3 w-3" />
            预览
          </Button>
          <Button
            type="button"
            variant={mode === 'source' ? 'outline' : 'ghost'}
            size="sm"
            data-testid="file-source-mode-btn"
            onClick={() => setMode('source')}
            className="h-6 gap-1 px-2 text-[11px]"
          >
            <Code2 className="h-3 w-3" />
            源码
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {mode === 'source' ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">
            {contentText || '（暂无文本源码）'}
          </pre>
        ) : format === 'markdown' ? (
          <MarkdownContent content={contentText} />
        ) : format === 'json' && parsedJson !== null ? (
          <div data-testid="json-tree-viewer" className="rounded-md border border-[var(--border)] bg-[var(--card)] p-3">
            <JsonNode value={parsedJson} />
          </div>
        ) : format === 'table' && tableRows && tableRows.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                {(tableRows[0] ?? []).map((cell, i) => (
                  <TableHead key={i} className="text-xs">
                    {String(cell ?? '')}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {tableRows.slice(1).map((row, rIdx) => (
                <TableRow key={rIdx}>
                  {(tableRows[0] ?? []).map((_, cIdx) => (
                    <TableCell key={cIdx} className="text-xs">
                      {String(row[cIdx] ?? '')}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : format === 'pdf' ? (
          <PdfCanvasPreview contentText={contentText} url={binaryUrl} />
        ) : format === 'image' && (binaryUrl || contentText) ? (
          <div className="flex justify-center overflow-auto">
            <img
              src={binaryUrl || contentText}
              alt={name}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
              className="max-w-full rounded border border-[var(--border)] transition-transform"
            />
          </div>
        ) : (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">
            {contentText || '（暂无可预览内容）'}
          </pre>
        )}
      </div>
    </div>
  );
}
