import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  MapPin,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ContextReferenceLocator } from '@studio/contracts';
import { formatCitationLocator } from '@/components/blocks/ai-elements/chat-utils';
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
import { buildAuthHeaders } from '@/lib/api';
import { cn } from '@/lib/utils';

export type PreviewFormat = 'markdown' | 'json' | 'table' | 'pdf' | 'image' | 'text';

const TABLE_PAGE_SIZE = 50;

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

function formatJsonChildPath(basePath: string, key: string, isArray: boolean): string {
  if (isArray) return `${basePath}[${key}]`;
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
    ? `${basePath}.${key}`
    : `${basePath}["${key.replace(/"/g, '\\"')}"]`;
}

function JsonNode({
  label,
  value,
  depth = 0,
  path = '$',
  focusPath,
}: {
  label?: string;
  value: unknown;
  depth?: number;
  path?: string;
  focusPath?: string;
}) {
  const isFocused = Boolean(focusPath && focusPath === path);
  const onFocusAncestor = Boolean(focusPath && focusPath.startsWith(path));
  const [open, setOpen] = useState(depth < 2 || onFocusAncestor);
  const isObj = value !== null && typeof value === 'object';

  const handleCopyPath = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(path);
      toast.success(`已复制路径 ${path}`);
    } catch {
      toast.error('复制路径失败');
    }
  };

  if (!isObj) {
    return (
      <div
        data-json-path={path}
        className={cn(
          'group flex items-baseline gap-1.5 py-0.5 font-mono text-xs',
          isFocused && 'rounded bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/40',
        )}
      >
        {label !== undefined && (
          <span className="text-[var(--muted-foreground)]">{label}:</span>
        )}
        <span className="break-all text-[var(--foreground)]">
          {typeof value === 'string' ? `"${value}"` : String(value)}
        </span>
        <button
          type="button"
          onClick={(e) => void handleCopyPath(e)}
          title={`复制路径 ${path}`}
          className="ml-1 hidden rounded px-1 py-0.5 text-[10px] text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] group-hover:inline-flex"
        >
          <Copy className="h-2.5 w-2.5" />
        </button>
      </div>
    );
  }

  const isArr = Array.isArray(value);
  const entries = isArr
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-xs" data-json-path={path}>
      <div
        className={cn(
          'group flex items-center gap-1',
          isFocused && 'rounded bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/40',
        )}
      >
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
            {isArr ? `[${entries.length}]` : `{${entries.length}}`}
          </span>
        </button>
        <button
          type="button"
          onClick={(e) => void handleCopyPath(e)}
          title={`复制路径 ${path}`}
          className="hidden rounded px-1 py-0.5 text-[10px] text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] group-hover:inline-flex"
        >
          <Copy className="h-2.5 w-2.5" />
        </button>
      </div>
      {open && (
        <div className="ml-3 border-l border-[var(--border)] pl-2.5">
          {entries.map(([k, v]) => (
            <JsonNode
              key={k}
              label={k}
              value={v}
              depth={depth + 1}
              path={formatJsonChildPath(path, k, isArr)}
              focusPath={focusPath}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PdfCanvasPreview({
  contentText,
  url,
  initialPage,
}: {
  contentText?: string;
  url?: string;
  initialPage?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pageNum, setPageNum] = useState(Math.max(1, initialPage ?? 1));
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.2);
  const [retrySeq, setRetrySeq] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof initialPage === 'number' && initialPage > 0) {
      setPageNum(initialPage);
    }
  }, [initialPage]);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    async function renderPdf() {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString();
        if (!url) {
          if (!cancelled) {
            setLoadError(
              '当前 PDF 仅保存了文本摘要，需通过服务端二进制文件接口提供原始 PDF 才能渲染页面。',
            );
          }
          return;
        }
        const pdf = await pdfjs.getDocument({
          url,
          httpHeaders: buildAuthHeaders(),
        }).promise;
        if (cancelled) return;
        setNumPages(pdf.numPages);
        const page = await pdf.getPage(Math.min(pageNum, pdf.numPages));
        const viewport = page.getViewport({ scale });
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
  }, [contentText, pageNum, scale, retrySeq, url]);

  if (loadError) {
    return (
      <div className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-3 text-xs text-[var(--muted-foreground)]">
        <div>PDF 预览暂不可用（{loadError}），请切换源码或下载原文件查看。</div>
        {url && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRetrySeq((s) => s + 1)}
            className="h-7 gap-1 px-2 text-xs"
          >
            <RotateCcw className="h-3 w-3" />
            重试加载
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[var(--muted-foreground)]">
          {numPages > 0 ? `第 ${pageNum} / ${numPages} 页` : '正在加载 PDF...'}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.25).toFixed(2))))}
            aria-label="缩小 PDF"
            className="h-7 w-7"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="min-w-[44px] text-center font-mono text-[11px] text-[var(--muted-foreground)]">
            {Math.round(scale * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setScale((s) => Math.min(2.25, Number((s + 0.25).toFixed(2))))}
            aria-label="放大 PDF"
            className="h-7 w-7"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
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
            disabled={numPages === 0 || pageNum >= numPages}
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            className="h-7 px-2 text-xs"
          >
            下一页
          </Button>
        </div>
      </div>
      <div className="overflow-auto">
        <canvas ref={canvasRef} className="max-w-full rounded border border-[var(--border)]" />
      </div>
    </div>
  );
}

interface ParsedSheet {
  name: string;
  rows: string[][];
}

export interface FilePreviewRendererProps {
  name: string;
  mimeType?: string;
  contentText?: string;
  binaryUrl?: string;
  /** 来源引用的文件定位信息（PDF 页码 / Excel Sheet+范围 / Markdown 标题+行 / JSON Path / 代码行号） */
  locator?: ContextReferenceLocator;
  /** 隐藏顶部格式/文件名栏（嵌入已有标题栏的预览容器时使用） */
  hideHeader?: boolean;
  /** 排版阅读模式（侧边文档 / 全屏文档） */
  typographyVariant?: 'side-doc' | 'fullscreen-doc';
  className?: string;
}

/**
 * 统一多格式文件预览器：
 * - Markdown (Streamdown) / JSON (结构化树 + 路径复制) / CSV & Excel (多 Sheet + 分页) / PDF (缩放 + 重试 + 分页) / 图片缩放适应 / 源码切换
 */
export function FilePreviewRenderer({
  name,
  mimeType = 'text/plain',
  contentText = '',
  binaryUrl,
  locator,
  hideHeader = false,
  typographyVariant = 'side-doc',
  className,
}: FilePreviewRendererProps) {
  const format = useMemo(() => detectPreviewFormat(name, mimeType), [name, mimeType]);
  const locatorLabel = formatCitationLocator(locator);
  const [mode, setMode] = useState<'preview' | 'source'>('preview');
  const [zoom, setZoom] = useState(1);
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [tablePage, setTablePage] = useState(0);

  const parsedJson = useMemo(() => {
    if (format !== 'json') return null;
    try {
      return JSON.parse(contentText) as unknown;
    } catch {
      return null;
    }
  }, [contentText, format]);

  useEffect(() => {
    if (format !== 'table') {
      setSheets([]);
      return;
    }
    let cancelled = false;
    async function parseSpreadsheet() {
      try {
        const XLSX = await import('xlsx');
        const isBinaryExcel =
          /\.(xlsx|xls)$/i.test(name) ||
          mimeType.toLowerCase().includes('spreadsheet') ||
          mimeType.toLowerCase().includes('excel');

        let wb: import('xlsx').WorkBook | null = null;
        if (binaryUrl && isBinaryExcel) {
          const res = await fetch(binaryUrl, { headers: buildAuthHeaders() });
          if (res.ok) {
            const buf = await res.arrayBuffer();
            wb = XLSX.read(buf, { type: 'array' });
          }
        }
        if (!wb && contentText) {
          wb = XLSX.read(contentText, { type: 'string' });
        }
        if (!wb) {
          if (!cancelled) setSheets([]);
          return;
        }
        const parsed: ParsedSheet[] = wb.SheetNames.map((sheetName) => {
          const sheet = wb!.Sheets[sheetName];
          const rows = sheet ? XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 }) : [];
          return { name: sheetName, rows };
        }).filter((s) => s.rows.length > 0);
        if (!cancelled) {
          setSheets(parsed);
          const preferredIdx = locator?.sheet
            ? parsed.findIndex((s) => s.name === locator.sheet)
            : -1;
          setActiveSheetIdx(preferredIdx >= 0 ? preferredIdx : 0);
          setTablePage(0);
        }
      } catch {
        if (!cancelled) setSheets([]);
      }
    }
    void parseSpreadsheet();
    return () => {
      cancelled = true;
    };
  }, [binaryUrl, contentText, format, locator?.sheet, mimeType, name]);

  useEffect(() => {
    if (!locator?.sheet || sheets.length === 0) return;
    const idx = sheets.findIndex((s) => s.name === locator.sheet);
    if (idx >= 0) {
      setActiveSheetIdx(idx);
      setTablePage(0);
    }
  }, [locator?.sheet, sheets]);

  const activeSheet = sheets[activeSheetIdx] ?? sheets[0];
  const headerRow = activeSheet?.rows[0] ?? [];
  const dataRows = activeSheet ? activeSheet.rows.slice(1) : [];
  const totalPages = Math.max(1, Math.ceil(dataRows.length / TABLE_PAGE_SIZE));
  const clampedPage = Math.min(tablePage, totalPages - 1);
  const pagedRows = dataRows.slice(
    clampedPage * TABLE_PAGE_SIZE,
    (clampedPage + 1) * TABLE_PAGE_SIZE,
  );

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden', className)}>
      <div
        className={cn(
          'flex shrink-0 items-center border-b border-[var(--border)] px-3 py-1.5',
          hideHeader ? 'justify-end' : 'justify-between',
        )}
      >
        {!hideHeader && (
          <span className="truncate text-[11px] font-medium text-[var(--muted-foreground)]">
            {format.toUpperCase()} · {name}
          </span>
        )}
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
                onClick={() => setZoom(1)}
                aria-label="适应窗口"
                title="适应窗口"
                className="h-6 w-6"
              >
                <Maximize2 className="h-3 w-3" />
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

      {locatorLabel && (
        <div
          data-testid="file-locator-bar"
          className="flex shrink-0 items-center gap-1.5 border-b border-[var(--border)] bg-[var(--primary)]/[0.04] px-3 py-1.5 text-[11px] text-[var(--foreground)]"
        >
          <MapPin className="h-3 w-3 shrink-0 text-[var(--primary)]" />
          <span className="min-w-0 break-words">定位：{locatorLabel}</span>
        </div>
      )}

      <div className={cn('min-h-0 flex-1 overflow-auto', hideHeader ? 'p-3' : 'p-4')}>
        {mode === 'source' ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">
            {contentText || '（暂无文本源码）'}
          </pre>
        ) : format === 'markdown' ? (
          <MarkdownContent content={contentText} variant={typographyVariant} />
        ) : format === 'json' && parsedJson !== null ? (
          <div
            data-testid="json-tree-viewer"
            className="rounded-md border border-[var(--border)] bg-[var(--card)] p-3"
          >
            <JsonNode value={parsedJson} focusPath={locator?.jsonPath} />
          </div>
        ) : format === 'table' && activeSheet ? (
          <div className="space-y-3">
            {sheets.length > 1 && (
              <div
                data-testid="excel-sheet-tabs"
                className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] pb-2"
              >
                {sheets.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => {
                      setActiveSheetIdx(idx);
                      setTablePage(0);
                    }}
                    className={cn(
                      'rounded px-2 py-1 text-xs font-medium transition-colors',
                      idx === activeSheetIdx
                        ? 'bg-[var(--accent)] text-[var(--foreground)]'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                    )}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}

            <div className="overflow-x-auto rounded border border-[var(--border)]">
              <Table>
                <TableHeader>
                  <TableRow>
                    {headerRow.map((cell, i) => (
                      <TableHead key={i} className="whitespace-nowrap text-xs">
                        {String(cell ?? '')}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedRows.map((row, rIdx) => (
                    <TableRow key={rIdx}>
                      {headerRow.map((_, cIdx) => (
                        <TableCell key={cIdx} className="text-xs">
                          {String(row[cIdx] ?? '')}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {dataRows.length > TABLE_PAGE_SIZE && (
              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>
                  共 {dataRows.length} 行 · 第 {clampedPage + 1} / {totalPages} 页
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={clampedPage <= 0}
                    onClick={() => setTablePage((p) => Math.max(0, p - 1))}
                    className="h-7 px-2 text-xs"
                  >
                    上一页
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={clampedPage >= totalPages - 1}
                    onClick={() => setTablePage((p) => Math.min(totalPages - 1, p + 1))}
                    className="h-7 px-2 text-xs"
                  >
                    下一页
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : format === 'pdf' ? (
          <PdfCanvasPreview
            contentText={contentText}
            url={binaryUrl}
            initialPage={locator?.page}
          />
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
