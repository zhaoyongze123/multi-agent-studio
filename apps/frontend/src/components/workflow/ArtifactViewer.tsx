import { Check, Copy, Download, Edit3, Eye, FileText, Save, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ArtifactRefDto, ContextReferenceLocator } from '@studio/contracts';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { CodeArtifactEditor } from '@/components/editor/CodeArtifactEditor';
import { studioApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { EmptyState } from '../composite/EmptyState.tsx';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { FilePreviewRenderer } from './FilePreviewRenderer.tsx';

export interface ArtifactViewerProps {
  artifacts: ArtifactRefDto[];
  initialSelectedId?: string;
  /** 来源引用携带的文件定位信息（仅作用于 initialSelectedId 对应版本） */
  locator?: ContextReferenceLocator;
  onSaveNewVersion?: (artifact: ArtifactRefDto, contentText: string) => Promise<ArtifactRefDto | void>;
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

function isEditableTextArtifact(art: ArtifactRefDto): boolean {
  const mime = art.mimeType.toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('markdown') ||
    mime.includes('csv') ||
    mime.includes('xml') ||
    mime.includes('yaml')
  ) {
    return true;
  }
  return /\.(md|txt|json|csv|tsv|xml|yaml|yml|log)$/i.test(art.name);
}

/**
 * L3 ArtifactViewer: 统一产物预览、版本切换、工作区轻编辑、复制与真实服务端下载组件。
 */
export function ArtifactViewer({
  artifacts,
  initialSelectedId,
  locator,
  typographyVariant = 'side-doc',
  onSaveNewVersion,
}: ArtifactViewerProps & { typographyVariant?: 'side-doc' | 'fullscreen-doc' }) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [selectedByName, setSelectedByName] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [previewingMarkdown, setPreviewingMarkdown] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<string, ArtifactRefDto[]>();
    for (const art of artifacts) {
      const key = art.name || art.artifactId;
      const list = map.get(key) ?? [];
      list.push(art);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([name, versions]) => ({
      name,
      versions: [...versions].sort((a, b) => a.version - b.version),
    }));
  }, [artifacts]);

  if (grouped.length === 0) {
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
      const blob = await studioApi.downloadRunArtifactBlob(art.runId, art.artifactId);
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

  const handleStartEdit = async (art: ArtifactRefDto) => {
    if (loadingEdit) return;
    setLoadingEdit(true);
    try {
      const fullText = await studioApi.fetchRunArtifactText(art.runId, art.artifactId);
      setEditDraft(fullText);
      setPreviewingMarkdown(false);
      setEditingId(art.artifactId);
    } catch {
      setEditDraft(formatPreview(art) ?? '');
      setPreviewingMarkdown(false);
      setEditingId(art.artifactId);
    } finally {
      setLoadingEdit(false);
    }
  };

  const handleSaveEdit = async (groupName: string, art: ArtifactRefDto) => {
    if (!onSaveNewVersion || savingEdit) return;
    setSavingEdit(true);
    try {
      const created = await onSaveNewVersion(art, editDraft);
      setEditingId(null);
      if (created?.artifactId) {
        setSelectedByName((prev) => ({ ...prev, [groupName]: created.artifactId }));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存新版本失败');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-3">
      {grouped.map((group) => {
        const defaultVersion =
          group.versions.find((v) => v.artifactId === initialSelectedId) ??
          group.versions[group.versions.length - 1]!;
        const selectedId = selectedByName[group.name] ?? defaultVersion.artifactId;
        const art =
          group.versions.find((v) => v.artifactId === selectedId) ?? defaultVersion;
        const preview = formatPreview(art);
        const isEditing = editingId === art.artifactId;
        const canEdit = Boolean(onSaveNewVersion && isEditableTextArtifact(art));

        return (
          <div
            key={group.name}
            data-testid={`artifact-card-${art.artifactId}`}
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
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
                {canEdit && !isEditing && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={loadingEdit}
                    onClick={() => void handleStartEdit(art)}
                    data-testid="artifact-edit-btn"
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <Edit3 className="h-3 w-3" />
                    编辑
                  </Button>
                )}
                {preview && !isEditing && (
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

            {group.versions.length > 1 && (
              <div
                data-testid="artifact-version-switcher"
                className="mt-2 flex flex-wrap items-center gap-1 border-t border-[var(--border)] pt-2"
              >
                <span className="mr-1 text-[11px] text-[var(--muted-foreground)]">版本</span>
                {group.versions.map((ver) => {
                  const active = ver.artifactId === art.artifactId;
                  return (
                    <button
                      key={ver.artifactId}
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setSelectedByName((prev) => ({
                          ...prev,
                          [group.name]: ver.artifactId,
                        }));
                      }}
                      data-testid={`artifact-version-v${ver.version}`}
                      aria-pressed={active}
                      className={cn(
                        'rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors',
                        active
                          ? 'border-[var(--primary)] bg-[var(--accent)] font-semibold text-[var(--foreground)]'
                          : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                      )}
                    >
                      v{ver.version}
                    </button>
                  );
                })}
              </div>
            )}

            {isEditing ? (
              <div className="mt-2.5 space-y-2">
                {(() => {
                  const isJsonArt =
                    art.mimeType.toLowerCase().includes('json') ||
                    art.name.toLowerCase().endsWith('.json');
                  const isMdArt =
                    art.mimeType.toLowerCase().includes('markdown') ||
                    art.name.toLowerCase().endsWith('.md');
                  let jsonError: string | null = null;
                  if (isJsonArt) {
                    try {
                      JSON.parse(editDraft);
                    } catch (err) {
                      jsonError = err instanceof Error ? err.message : 'JSON 语法错误';
                    }
                  }
                  return (
                    <>
                      <div className="flex items-center justify-between text-[11px]">
                        {isJsonArt ? (
                          <span
                            className={
                              jsonError ? 'text-[var(--destructive)]' : 'text-[var(--success)]'
                            }
                          >
                            {jsonError ? `JSON 语法错误: ${jsonError}` : 'JSON 格式有效'}
                          </span>
                        ) : (
                          <span className="text-[var(--muted-foreground)]">
                            {art.name} · CodeMirror 编辑
                          </span>
                        )}
                        {isMdArt && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewingMarkdown((v) => !v)}
                            className="h-6 gap-1 px-2 text-[11px]"
                          >
                            <Eye className="h-3 w-3" />
                            {previewingMarkdown ? '返回编辑' : '实时预览'}
                          </Button>
                        )}
                      </div>
                      {previewingMarkdown && isMdArt ? (
                        <div className="max-h-[340px] overflow-auto rounded-md border border-[var(--border)] bg-[var(--background)] p-3">
                          <MarkdownContent content={editDraft} variant={typographyVariant} />
                        </div>
                      ) : (
                        <CodeArtifactEditor value={editDraft} onChange={setEditDraft} />
                      )}
                    </>
                  );
                })()}
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={savingEdit}
                    onClick={() => setEditingId(null)}
                    className="h-7 gap-1 text-xs"
                  >
                    <X className="h-3 w-3" />
                    取消
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingEdit}
                    onClick={() => void handleSaveEdit(group.name, art)}
                    data-testid="artifact-save-version-btn"
                    className="h-7 gap-1 text-xs"
                  >
                    <Save className="h-3 w-3" />
                    {savingEdit ? '保存中...' : `保存为 v${group.versions[group.versions.length - 1]!.version + 1}`}
                  </Button>
                </div>
              </div>
            ) : (
              (preview ||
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
                    locator={art.artifactId === initialSelectedId ? locator : undefined}
                    hideHeader
                    typographyVariant={typographyVariant}
                  />
                </div>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}
