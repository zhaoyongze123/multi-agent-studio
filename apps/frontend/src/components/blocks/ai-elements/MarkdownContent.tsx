import { useMemo, type ComponentPropsWithoutRef } from 'react';
import { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';
import {
  bindInlineCitationLinks,
  CITE_HASH_PREFIX,
  type SourceCitationItem,
} from './chat-utils';
import { InlineCitationBadge } from './ResourceReferenceChip';

/**
 * 业务容器仅负责基础字号、行高、内联引用绑定与前景色适配；
 * 表格、代码块、操作栏等布局与交互全部交给 Streamdown 原生实现（样式由 @source 扫描生成）。
 */
export function MarkdownContent({
  content,
  isAnimating = false,
  citations,
  hoveredCitationIndex = null,
  onHoverCitation,
  leadConclusion = false,
  onSelectCitation,
  onDownloadArtifact,
  onOpenTopology,
  className,
}: {
  content: string;
  isAnimating?: boolean;
  citations?: SourceCitationItem[];
  hoveredCitationIndex?: number | null;
  onHoverCitation?: (index: number | null) => void;
  leadConclusion?: boolean;
  onSelectCitation?: (citation: SourceCitationItem) => void;
  onDownloadArtifact?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  className?: string;
}) {
  const citationMap = useMemo(() => {
    const map = new Map<number, SourceCitationItem>();
    for (const c of citations ?? []) {
      map.set(c.index, c);
    }
    return map;
  }, [citations]);

  const renderedContent = useMemo(() => {
    const normalized =
      leadConclusion && /^\*\*([^*\n]{2,48})\*\*\s*(?:\r?\n|$)/.test(content.trimStart())
        ? content.trimStart().replace(/^\*\*([^*\n]{2,48})\*\*/, '## $1')
        : content;
    return citations && citations.length > 0
      ? bindInlineCitationLinks(normalized, citations)
      : normalized;
  }, [content, citations, leadConclusion]);

  const components = useMemo(() => {
    const headingComponents = {
      h2: ({ children, ...rest }: ComponentPropsWithoutRef<'h2'>) => (
        <h2
          {...rest}
          className="mb-1.5 mt-1 text-[17px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0"
        >
          {children}
        </h2>
      ),
      h3: ({ children, ...rest }: ComponentPropsWithoutRef<'h3'>) => (
        <h3
          {...rest}
          className="mb-1 mt-1.5 text-[15px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0"
        >
          {children}
        </h3>
      ),
    };
    if (citationMap.size === 0) return headingComponents;
    return {
      ...headingComponents,
      a: ({ href, children, ...rest }: ComponentPropsWithoutRef<'a'>) => {
        if (typeof href === 'string' && href.startsWith(CITE_HASH_PREFIX)) {
          const idx = Number(href.slice(CITE_HASH_PREFIX.length));
          const citation = citationMap.get(idx);
          if (citation) {
            return (
              <InlineCitationBadge
                citation={citation}
                highlighted={hoveredCitationIndex === citation.index}
                onHoverChange={(h) => onHoverCitation?.(h ? citation.index : null)}
                onSelect={onSelectCitation}
                onDownloadArtifact={onDownloadArtifact}
                onOpenTopology={onOpenTopology}
              />
            );
          }
        }
        return (
          <a href={href} {...rest}>
            {children}
          </a>
        );
      },
    };
  }, [
    citationMap,
    hoveredCitationIndex,
    onHoverCitation,
    onSelectCitation,
    onDownloadArtifact,
    onOpenTopology,
  ]);

  return (
    <div
      className={cn(
        'min-w-0 break-words text-sm leading-[1.65] text-[var(--foreground)] [overflow-wrap:anywhere]',
        className,
      )}
    >
      <Streamdown isAnimating={isAnimating} components={components}>
        {renderedContent}
      </Streamdown>
    </div>
  );
}
