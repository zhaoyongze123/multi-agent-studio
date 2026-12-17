import { Check, Copy, Download, FileText } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ArtifactRefDto } from '@studio/contracts';
import { EmptyState } from '../composite/EmptyState.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { FilePreviewRenderer } from './FilePreviewRenderer.tsx';

export interface ArtifactViewerProps {
  artifacts: ArtifactRefDto[];
}

function formatPreview(art: ArtifactRefDto): string | undefined {
  if (!art.previewText) return undefined;
  if (art.mimeType.includes('json')) {
    try {
      return JSON.stringify(JSON.parse(art.previewText), null, 2);
    } catch {
      return art.previewText;
    }
  }
  return art.previewText;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * L3 ArtifactViewer: 统一产物预览、复制与真实服务端下载组件。
 */
export function ArtifactViewer({ artifacts }: ArtifactViewerProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  if (artifacts.length === 0) {
    return (
      <EmptyState
        title="暂无文件产物"
        description="当 Agent 节点生成结构化报告或附件产物时将在此显示。"
      />
    );
  }

  const handleCopy = async (art: ArtifactRefDto) => {
    const text = formatPreview(art);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(art.artifactId);
      toast.success('已复制产物预览内容');
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error('复制失败');
    }
  };

  const handleDownload = async (art: ArtifactRefDto) => {
    if (downloadingId) return;
    setDownloadingId(art.artifactId);
    try {
      const res = await fetch(
        `/api/runs/${encodeURIComponent(art.runId)}/artifacts/${encodeURIComponent(art.artifactId)}/download`,
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: 无法下载产物`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = art.name || `${art.artifactId}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`已下载 ${art.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '下载产物失败');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-2.5">
      {artifacts.map((art) => {
        const preview = formatPreview(art);
        return (
          <div
            key={art.artifactId}
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 font-medium">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                <span className="truncate text-xs">
                  {art.name} (v{art.version})
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Badge variant="default" className="font-mono text-[10px]">
                  {art.mimeType} · {formatSize(art.sizeBytes)}
                </Badge>
                {preview && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => void handleCopy(art)}
                    aria-label="复制产物内容"
                  >
                    {copiedId === art.artifactId ? (
                      <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={downloadingId === art.artifactId}
                  onClick={() => void handleDownload(art)}
                  aria-label="下载原始产物"
                  data-testid={`artifact-download-${art.artifactId}`}
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {(preview ||
              art.mimeType.includes('pdf') ||
              art.mimeType.startsWith('image/') ||
              art.mimeType.includes('spreadsheet') ||
              art.mimeType.includes('excel')) && (
              <div className="mt-2.5 flex min-h-0 flex-1 flex-col">
                <FilePreviewRenderer
                  name={art.name}
                  mimeType={art.mimeType}
                  contentText={preview}
                  binaryUrl={`/api/runs/${encodeURIComponent(art.runId)}/artifacts/${encodeURIComponent(art.artifactId)}/download`}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
