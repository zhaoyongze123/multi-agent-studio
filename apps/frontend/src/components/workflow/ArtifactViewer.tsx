import { Check, Copy, Download, FileText } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ArtifactRefDto } from '@studio/contracts';
import { EmptyState } from '../composite/EmptyState.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';

export interface ArtifactViewerProps {
  artifacts: ArtifactRefDto[];
}

/**
 * L3 ArtifactViewer: 统一产物预览、复制与受控下载组件。
 */
export function ArtifactViewer({ artifacts }: ArtifactViewerProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (artifacts.length === 0) {
    return (
      <EmptyState
        title="暂无文件产物"
        description="当 Agent 节点生成结构化报告或附件产物时将在此显示。"
      />
    );
  }

  const handleCopy = async (art: ArtifactRefDto) => {
    if (!art.previewText) return;
    try {
      await navigator.clipboard.writeText(art.previewText);
      setCopiedId(art.artifactId);
      toast.success('已复制产物内容');
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error('复制失败');
    }
  };

  const handleDownload = (art: ArtifactRefDto) => {
    const content = art.previewText ?? '';
    const blob = new Blob([content], { type: art.mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = art.name || `${art.artifactId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2.5">
      {artifacts.map((art) => (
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
                {art.mimeType}
              </Badge>
              {art.previewText && (
                <>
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
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDownload(art)}
                    aria-label="下载产物"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          </div>

          {art.previewText && (
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded border border-[var(--border)] bg-[var(--card)] p-2 font-mono text-[11px] text-[var(--foreground)]">
              {art.previewText}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}
