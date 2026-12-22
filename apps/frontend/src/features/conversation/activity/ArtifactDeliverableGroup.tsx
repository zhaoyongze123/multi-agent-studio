import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ArtifactRefDto, ConversationMessagePartDto } from '@studio/contracts';
import { AttachmentItem } from '@/components/composite/AttachmentItem';

type ArtifactPart = Extract<ConversationMessagePartDto, { kind: 'artifact' }>;

/**
 * 产物附件统一呈现：主产物优先展示，其余过程产物折叠收纳，避免同一消息内重复渲染多个散落附件。
 * 正式 Chat 与后续复用方通过回调定位/下载对应 Run 的真实产物。
 */
export function ArtifactDeliverableGroup({
  artifacts,
  fallbackRunId,
  compact = false,
  onSelectArtifact,
  onDownloadArtifact,
}: {
  artifacts: ArtifactPart[];
  fallbackRunId?: string;
  compact?: boolean;
  onSelectArtifact?: (artifact: ArtifactRefDto, runId: string) => void;
  onDownloadArtifact?: (artifact: ArtifactRefDto, runId: string) => void;
}) {
  const [showOthers, setShowOthers] = useState(false);
  if (artifacts.length === 0) return null;

  const primary = artifacts[artifacts.length - 1]!;
  const others = artifacts.slice(0, -1);
  const toRef = (part: ArtifactPart, runId: string): ArtifactRefDto => ({
    artifactId: part.artifactId,
    runId,
    nodeId: '',
    attempt: 1,
    name: part.name,
    mimeType: part.mimeType,
    sizeBytes: part.sizeBytes,
    version: part.version,
  });
  const resolveRunId = (part: ArtifactPart) => part.runId ?? fallbackRunId ?? '';

  return (
    <div onClick={(e) => e.stopPropagation()} className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <AttachmentItem
          compact={compact}
          name={primary.name}
          mimeType={primary.mimeType}
          sizeBytes={primary.sizeBytes}
          version={primary.version}
          data-testid={`result-artifact-${primary.artifactId}`}
          onPreview={() => {
            const runId = resolveRunId(primary);
            onSelectArtifact?.(toRef(primary, runId), runId);
          }}
          onDownload={
            onDownloadArtifact
              ? () => {
                  const runId = resolveRunId(primary);
                  onDownloadArtifact(toRef(primary, runId), runId);
                }
              : undefined
          }
        />
      </div>
      {others.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowOthers((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            {showOthers ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            查看其余 {others.length} 个过程产物
          </button>
          {showOthers && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {others.map((part) => (
                <AttachmentItem
                  key={part.artifactId}
                  compact
                  name={part.name}
                  mimeType={part.mimeType}
                  sizeBytes={part.sizeBytes}
                  version={part.version}
                  data-testid={`result-artifact-${part.artifactId}`}
                  onPreview={() => {
                    const runId = resolveRunId(part);
                    onSelectArtifact?.(toRef(part, runId), runId);
                  }}
                  onDownload={
                    onDownloadArtifact
                      ? () => {
                          const runId = resolveRunId(part);
                          onDownloadArtifact(toRef(part, runId), runId);
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
