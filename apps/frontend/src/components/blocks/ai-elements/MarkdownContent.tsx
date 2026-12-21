import {
  isValidElement,
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import { Streamdown } from 'streamdown';
import { Table } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import {
  bindInlineCitationLinks,
  CITE_HASH_PREFIX,
  type SourceCitationItem,
} from './chat-utils';
import { InlineCitationBadge } from './ResourceReferenceChip';

const COLLAPSE_LINE_THRESHOLD = 18;

function extractCodeTextAndLang(children: ReactNode): { text: string; lang: string } {
  if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    const className = children.props?.className ?? '';
    const langMatch = className.match(/language-([a-zA-Z0-9_-]+)/);
    const raw = children.props?.children;
    const text = Array.isArray(raw) ? raw.join('') : typeof raw === 'string' ? raw : '';
    return { text, lang: langMatch?.[1] ?? 'text' };
  }
  return { text: typeof children === 'string' ? children : '', lang: 'text' };
}

function CodeBlockWrapper({
  children,
  className,
  ...rest
}: ComponentPropsWithoutRef<'pre'>) {
  const { text, lang } = extractCodeTextAndLang(children);
  const [copied, setCopied] = useState(false);
  const lineCount = text ? text.split('\n').length : 0;
  const isLong = lineCount > COLLAPSE_LINE_THRESHOLD;
  const [collapsed, setCollapsed] = useState(isLong);

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--muted)]/40 px-3 py-1 text-[11px] text-[var(--muted-foreground)]">
        <span className="font-mono uppercase">{lang}</span>
        <div className="flex items-center gap-2">
          {isLong && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 hover:text-[var(--foreground)]"
            >
              {collapsed ? (
                <>
                  <ChevronDown className="h-3 w-3" />
                  展开 ({lineCount} 行)
                </>
              ) : (
                <>
                  <ChevronUp className="h-3 w-3" />
                  收起
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 hover:text-[var(--foreground)]"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" />
                已复制
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                复制
              </>
            )}
          </button>
        </div>
      </div>
      <pre
        {...rest}
        className={cn(
          'overflow-x-auto p-3 text-xs leading-relaxed',
          collapsed && 'max-h-[260px] overflow-y-hidden',
          className,
        )}
      >
        {children}
      </pre>
    </div>
  );
}

/**
 * 业务容器仅负责基础字号、行高、内联引用绑定、代码块交互增强与宽表格横向滚动。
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
    const baseComponents = {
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
      pre: CodeBlockWrapper,
      table: ({ children, className: tableClass, ...rest }: ComponentPropsWithoutRef<'table'>) => (
        <div className="my-2 w-full overflow-x-auto rounded-md border border-[var(--border)]">
          <Table {...rest} className={cn('w-full border-collapse text-xs', tableClass)}>
            {children}
          </Table>
        </div>
      ),
    };
    if (citationMap.size === 0) return baseComponents;
    return {
      ...baseComponents,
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
